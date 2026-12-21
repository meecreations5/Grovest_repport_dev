import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { requireSecurityOwner, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { normalizeRestrictedGrants, RESTRICTED_ROLES } from "@/lib/crmAccessPolicy";
export const runtime = "nodejs";
const denyCache={"Cache-Control":"private, no-store"};
export async function GET(request) {
  try { await requireSecurityOwner(request);
    const snap=await adminDb.collection("crmAccessProfiles").get();
    return Response.json({profiles:snap.docs.map(d=>({id:d.id,...d.data()}))},{headers:denyCache});
  } catch(e) {return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}
export async function POST(request) {
  try { const actor=await requireSecurityOwner(request), b=await request.json();
    const name=String(b.name||"").trim(), description=String(b.description||"").trim();
    if(name.length<3||name.length>64||description.length>500||!RESTRICTED_ROLES.includes(b.baseRole)) throw new AppRequestError("Invalid restricted access profile.",400);
    const reason=String(b.reason||"").trim();if(reason.length<8||reason.length>500) throw new AppRequestError("A meaningful approval reason is required.",400);
    let grants;try{grants=normalizeRestrictedGrants(b.baseRole,b.grants||{});}catch(e){throw new AppRequestError(e.message,400);}
    const ref=adminDb.collection("crmAccessProfiles").doc();const batch=adminDb.batch();
    batch.set(ref,{name,description,baseRole:b.baseRole,active:false,grants,version:1,createdByUid:actor.uid,
      approvedByUid:actor.uid,approvalReason:reason,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
    await auditCrmAccess(actor,{action:"crm_role_profile_created",recordId:ref.id,description:reason,metadata:{baseRole:b.baseRole,version:1}},batch);
    await batch.commit();return Response.json({success:true,id:ref.id,version:1},{status:201,headers:denyCache});
  }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { requireSecurityOwner, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { normalizeRestrictedGrants } from "@/lib/crmAccessPolicy";
export const runtime = "nodejs";
export async function PATCH(request,{params}) {
  try {const actor=await requireSecurityOwner(request),{profileId}=await params,b=await request.json();
    const reason=String(b.reason||"").trim();if(reason.length<8||reason.length>500) throw new AppRequestError("Approval reason must contain at least 8 characters.",400);
    const ref=adminDb.collection("crmAccessProfiles").doc(profileId);
    let version=0;
    await adminDb.runTransaction(async txn=>{
      const snap=await txn.get(ref);if(!snap.exists) throw new AppRequestError("Profile not found.",404);
      const previous=snap.data();if(previous.version!==Number(b.expectedVersion)) throw new AppRequestError("Profile has changed. Refresh before saving.",409);
      const name=b.name===undefined?previous.name:String(b.name).trim();
      const description=b.description===undefined?previous.description:String(b.description).trim();
      if(name.length<3||name.length>64||description.length>500||typeof b.active!=="boolean") throw new AppRequestError("Invalid role profile update.",400);
      let grants;try{grants=normalizeRestrictedGrants(previous.baseRole,b.grants??previous.grants);}catch(e){throw new AppRequestError(e.message,400);}
      version=previous.version+1;
      txn.update(ref,{name,description,grants,active:b.active,version,approvalReason:reason,approvedByUid:actor.uid,
        updatedAt:FieldValue.serverTimestamp()});
      await auditCrmAccess(actor,{action:"crm_role_profile_updated",recordId:ref.id,description:reason,
        metadata:{baseRole:previous.baseRole,previousVersion:previous.version,version,previousActive:previous.active,active:b.active,
          beforeGrants:previous.grants||{},afterGrants:grants}},txn);
    });
    return Response.json({success:true,version},{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

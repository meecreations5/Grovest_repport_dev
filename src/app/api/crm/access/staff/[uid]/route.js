import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { requireSecurityOwner, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { RESTRICTED_ROLES } from "@/lib/crmAccessPolicy";
export const runtime = "nodejs";
export async function PATCH(request,{params}) {
 try{const actor=await requireSecurityOwner(request),{uid}=await params,b=await request.json();
  const reason=String(b.reason||"").trim();if(reason.length<8) throw new AppRequestError("A reason is required.",400);
  if(!["active","inactive"].includes(b.status)) throw new AppRequestError("Only status changes are supported here.",400);
  await adminDb.runTransaction(async txn=>{
    const ref=adminDb.collection("users").doc(uid),snap=await txn.get(ref);
    if(!snap.exists||!RESTRICTED_ROLES.includes(snap.data().role)) throw new AppRequestError("Restricted staff record not found.",404);
    const previous=snap.data();
    txn.update(ref,{status:b.status,accessRevision:Number(previous.accessRevision||0)+1,
      updatedAt:FieldValue.serverTimestamp(),updatedByUid:actor.uid});
    await auditCrmAccess(actor,{action:"restricted_staff_status_changed",recordId:uid,description:reason,
      metadata:{previousStatus:previous.status,status:b.status,role:previous.role}},txn);
  });return Response.json({success:true});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

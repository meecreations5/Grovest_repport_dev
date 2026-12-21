import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { maySeeLead } from "@/lib/crmAccessPolicy";
import { readSalesOwner } from "@/lib/server/crmWorkspaceServer";
import { LEAD_STATUSES, LEAD_CLOSURE_STATUSES } from "@/lib/constants/lead";
export const runtime="nodejs";
export async function PATCH(request,{params}){
 try{const {actor,accessProfile}=await verifyCrmAction(request,"leads.update"),{leadId}=await params,b=await request.json();
  const ref=adminDb.collection("leads").doc(leadId),snap=await ref.get();if(!snap.exists) throw new AppRequestError("Lead not found.",404);
  const current=snap.data(),owner=await readSalesOwner(current.salesOwnerUid||"");
  if(!maySeeLead(actor,current,owner,accessProfile)) throw new AppRequestError("Lead is outside your assigned scope.",403);
  const status=b.status===undefined?current.status:String(b.status);
  if(!LEAD_STATUSES.includes(status)||status==="CONVERTED") throw new AppRequestError("Final business conversion requires verified fulfilment.",409);
  const notes=String(b.notes??current.notes??"").trim(),nextAction=String(b.nextAction??current.nextAction??"").trim(),followUpDue=String(b.followUpDue??current.followUpDue??"").trim();
  if(notes.length>3000||nextAction.length>500||(followUpDue&&!/^\d{4}-\d{2}-\d{2}$/.test(followUpDue))) throw new AppRequestError("Invalid follow-up information.",400);
  if(LEAD_CLOSURE_STATUSES.includes(status)&&String(b.closureReason||current.closureReason||"").trim().length<5) throw new AppRequestError("A closure reason is required.",400);
  await adminDb.runTransaction(async txn=>{
    const fresh=await txn.get(ref);
    if(!fresh.exists) throw new AppRequestError("Lead no longer exists.",404);
    const l=fresh.data();
    if(l.salesOwnerUid!==current.salesOwnerUid||l.isDeleted===true) throw new AppRequestError("Assignment changed. Refresh and retry.",409);
    if(l.status==="CONVERTED"||l.fulfilmentStatus==="verified") throw new AppRequestError("Verified business is immutable here.",409);
    const updates={status,notes,nextAction,followUpDue,updatedAt:FieldValue.serverTimestamp(),updatedByUid:actor.uid};
    if(LEAD_CLOSURE_STATUSES.includes(status)) updates.closureReason=String(b.closureReason||current.closureReason||"").trim();
    if(status!==l.status){updates.statusChangedAt=FieldValue.serverTimestamp();updates.stageEnteredAt=FieldValue.serverTimestamp();}
    txn.update(ref,updates);
    await auditCrmAccess(actor,{action:"scoped_lead_updated",recordId:leadId,description:`Lead activity updated by ${actor.fullName||"sales"}.`,
      metadata:{previousStatus:l.status,status,ownerUid:l.salesOwnerUid}},txn);
  });
  return Response.json({success:true},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

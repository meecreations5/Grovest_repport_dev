import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { authorisedOwnerForTeam,readSalesOwner } from "@/lib/server/crmWorkspaceServer";
import { maySeeTeamLead } from "@/lib/crmAccessPolicy";
export const runtime="nodejs";
export async function POST(request,{params}){
 try{const {actor}=await verifyCrmAction(request,"leads.assign"),{leadId}=await params,b=await request.json();
  const nextUid=String(b.salesOwnerUid||"").trim(),reason=String(b.reason||"").trim();
  if(reason.length<8) throw new AppRequestError("A reason is required for assignment.",400);
  const next=await authorisedOwnerForTeam(actor,nextUid);
  const ref=adminDb.collection("leads").doc(leadId);
  const before=await ref.get();if(!before.exists) throw new AppRequestError("Lead not found.",404);
  const oldOwner=await readSalesOwner(before.data().salesOwnerUid||"");
  if(!["super_admin","admin"].includes(actor.role)&&before.data().salesOwnerUid!==actor.uid&&!maySeeTeamLead(actor,oldOwner))
    throw new AppRequestError("Lead is outside your team.",403);
  await adminDb.runTransaction(async txn=>{
    const snap=await txn.get(ref);if(!snap.exists) throw new AppRequestError("Lead not found.",404);
    const lead=snap.data();if(lead.isDeleted||lead.status==="CONVERTED"||lead.fulfilmentStatus==="verified") throw new AppRequestError("Completed/deleted business cannot be reassigned.",409);
    if(lead.salesOwnerUid!==before.data().salesOwnerUid) throw new AppRequestError("Ownership changed. Refresh and retry.",409);
    if(lead.salesOwnerUid===nextUid)return;
    txn.update(ref,{salesOwnerUid:nextUid,salesOwnerName:next.fullName||"Sales Owner",updatedAt:FieldValue.serverTimestamp(),updatedByUid:actor.uid});
    await auditCrmAccess(actor,{action:"scoped_sales_owner_reassigned",recordId:leadId,description:reason,
      metadata:{previousOwnerUid:lead.salesOwnerUid,salesOwnerUid:nextUid,relationshipAdvisorUid:lead.relationshipAdvisorUid||lead.assignedAdvisorUid||""}},txn);
  });return Response.json({success:true});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

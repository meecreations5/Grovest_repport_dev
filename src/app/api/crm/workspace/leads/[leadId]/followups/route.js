import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { requireScopedLead, safeCrmDate } from "@/lib/server/crmLeadScopeServer";
import { CONTACT_CHANNELS } from "@/lib/constants/lead";
import { queueCrmOpsNotification } from "@/lib/server/crmStage2bdActivity";
export const runtime="nodejs";
export async function POST(request,{params}) {
  try{
    const {actor,accessProfile}=await verifyCrmAction(request,"leads.update"),{leadId}=await params;
    const {ref,lead}=await requireScopedLead(actor,accessProfile,leadId,{action:"write"});
    const b=await request.json(),nonce=String(b.nonce||"").trim(),summary=String(b.summary||"").trim(),nextAction=String(b.nextAction||"").trim();
    const channel=String(b.channel||""),contactDate=safeCrmDate(b.contactDate),followUpDue=b.followUpDue?safeCrmDate(b.followUpDue):"";
    if(!/^[a-zA-Z0-9-]{12,80}$/.test(nonce)||summary.length<5||summary.length>1200||nextAction.length<3||nextAction.length>500||
      !CONTACT_CHANNELS.includes(channel)||!contactDate||(b.followUpDue&&!followUpDue)) throw new AppRequestError("Provide a valid contact, summary, next action, date and request ID.",400);
    const date=new Date(`${contactDate}T12:00:00+05:30`),followRef=adminDb.collection("leadFollowUps").doc(`crm_${actor.uid}_${nonce}`);
    const result=await adminDb.runTransaction(async txn=>{
      const [ls,prior]=await Promise.all([txn.get(ref),txn.get(followRef)]);
      if(!ls.exists||ls.data().isDeleted===true||ls.data().salesOwnerUid!==lead.salesOwnerUid) throw new AppRequestError("Lead ownership changed. Refresh and retry.",409);
      if(ls.data().fulfilmentStatus==="verified") throw new AppRequestError("Verified business is immutable.",409);
      if(prior.exists){if(prior.data().leadId!==leadId||prior.data().summary!==summary)throw new AppRequestError("The request ID was reused for a different follow-up.",409);return {id:followRef.id,duplicate:true};}
      txn.create(followRef,{leadId,leadCode:lead.leadCode||"",leadName:lead.fullName||"",advisorUid:lead.relationshipAdvisorUid||lead.assignedAdvisorUid||"",
        assignedAdvisorUid:lead.assignedAdvisorUid||"",salesOwnerUid:lead.salesOwnerUid||"",contactAt:Timestamp.fromDate(date),contactDate,contactTime:"12:00",
        channel,summary,nextAction,followUpDue,statusBefore:ls.data().status,statusAfter:ls.data().status,
        createdByUid:actor.uid,createdByName:actor.fullName||"GrowVest",createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
      txn.update(ref,{nextAction,followUpDue,lastContactAt:Timestamp.fromDate(date),lastContactDate:contactDate,
        lastContactChannel:channel,lastContactSummary:summary,updatedAt:FieldValue.serverTimestamp(),updatedByUid:actor.uid});
      await auditCrmAccess(actor,{action:"crm_lead_follow_up",recordId:leadId,description:"Sales follow-up recorded.",metadata:{followUpId:followRef.id,channel,followUpDue}},txn);
      queueCrmOpsNotification(txn,{key:followRef.id,type:"crm.lead.followup_recorded",leadId,investorId:lead.linkedInvestorId||"",recipientRole:"sales_owner",recipientUid:lead.salesOwnerUid||"",effectiveDate:followUpDue});
      return {id:followRef.id,duplicate:false};
    });return Response.json({success:true,...result},{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

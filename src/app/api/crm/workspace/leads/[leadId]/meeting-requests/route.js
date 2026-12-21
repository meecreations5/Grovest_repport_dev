import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { requireScopedLead, safeCrmDate } from "@/lib/server/crmLeadScopeServer";
import { queueCrmOpsNotification } from "@/lib/server/crmStage2bdActivity";
export const runtime="nodejs";
export async function POST(request,{params}) {
  try{
    const {actor,accessProfile}=await verifyCrmAction(request,"leads.update"),{leadId}=await params;
    const {ref,lead}=await requireScopedLead(actor,accessProfile,leadId,{action:"write"});
    const b=await request.json();
    const nonce=String(b.nonce||""),reason=String(b.reason||"").trim(),preferredDate=safeCrmDate(b.preferredDate);
    if(!/^[a-zA-Z0-9-]{12,80}$/.test(nonce)||reason.length<8||reason.length>500||!preferredDate)throw new AppRequestError("Valid meeting request, reason and preferred date required.",400);
    const requestRef=adminDb.collection("crmMeetingRequests").doc(`${actor.uid}_${nonce}`);
    const advisorUid=String(lead.relationshipAdvisorUid||lead.assignedAdvisorUid||"");
    const out=await adminDb.runTransaction(async txn=>{
      const [ls,prev]=await Promise.all([txn.get(ref),txn.get(requestRef)]);
      if(!ls.exists||ls.data().isDeleted===true||ls.data().salesOwnerUid!==lead.salesOwnerUid)throw new AppRequestError("Lead assignment changed. Refresh and retry.",409);
      if(prev.exists){if(prev.data().leadId!==leadId||prev.data().reason!==reason)throw new AppRequestError("Request ID conflict.",409);return {id:requestRef.id,duplicate:true};}
      txn.create(requestRef,{leadId,investorId:lead.linkedInvestorId||"",salesOwnerUid:lead.salesOwnerUid||"",relationshipAdvisorUid:advisorUid,
        requestedByUid:actor.uid,reason,preferredDate,status:"requested",meetingId:"",createdAt:FieldValue.serverTimestamp()});
      if(advisorUid&&advisorUid!==actor.uid) txn.create(adminDb.collection("notifications").doc(),{
        recipientUid:advisorUid,recipientType:"advisor",title:"Business meeting coordination requested",message:"A linked lead needs meeting coordination. Review it in GrowVest.",
        eventType:"general_update",link:`/leads/${leadId}`,leadId,investorId:null,meetingId:null,status:"unread",createdByUid:actor.uid,
        createdAt:FieldValue.serverTimestamp(),readAt:null});
      await auditCrmAccess(actor,{action:"crm_meeting_requested",recordId:leadId,description:"A meeting was requested for authorised Advisor scheduling.",metadata:{requestId:requestRef.id,preferredDate}},txn);
      queueCrmOpsNotification(txn,{key:requestRef.id,type:"crm.meeting.requested",leadId,investorId:lead.linkedInvestorId||"",recipientRole:"relationship_advisor",recipientUid:advisorUid,effectiveDate:preferredDate});
      return {id:requestRef.id,duplicate:false};
    });return Response.json({success:true,...out,message:"Meeting coordination requested. An authorised Advisor must schedule the actual meeting."});
  }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

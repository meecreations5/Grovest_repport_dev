import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
export const runtime="nodejs";
export async function POST(request){
 try{
  const actor=await verifyLegacyCrmRequest(request,"meetings","write");
  if(!["admin","super_admin","advisor"].includes(actor.role))throw new AppRequestError("Only an authorised Advisor or Admin may confirm meeting scheduling.",403);
  const b=await request.json();const leadId=String(b.leadId||""),meetingId=String(b.meetingId||""),requestId=String(b.requestId||"");
  if(![leadId,meetingId].every(x=>/^[a-zA-Z0-9_-]{4,160}$/.test(x))||(requestId&&!/^[a-zA-Z0-9_-]{4,170}$/.test(requestId)))throw new AppRequestError("Valid lead and meeting required.",400);
  const meetingRef=adminDb.collection("meetings").doc(meetingId),leadRef=adminDb.collection("leads").doc(leadId);
  const [ms,ls]=await Promise.all([meetingRef.get(),leadRef.get()]);
  if(!ms.exists||!ls.exists)throw new AppRequestError("Lead or scheduled meeting was not found.",404);
  const meeting=ms.data(),lead=ls.data();
  if(meeting.linkedType!=="lead"||meeting.leadId!==leadId||meeting.status==="cancelled")throw new AppRequestError("The meeting does not belong to the selected lead.",409);
  if(!["admin","super_admin"].includes(actor.role)&&meeting.advisorUid!==actor.uid)throw new AppRequestError("Only the responsible Advisor may confirm the meeting.",403);
  if(lead.leadType==="existing_investor"&&meeting.investorId!==lead.linkedInvestorId)throw new AppRequestError("Existing investor linkage mismatch.",409);
  let selected=null;
  if(requestId){selected=adminDb.collection("crmMeetingRequests").doc(requestId);}
  else{
   const rows=await adminDb.collection("crmMeetingRequests").where("leadId","==",leadId).limit(75).get();
   const open=rows.docs.filter(d=>d.data().status==="requested"&&(!d.data().relationshipAdvisorUid||d.data().relationshipAdvisorUid===meeting.advisorUid));
   if(open.length>1)throw new AppRequestError("Multiple meeting requests exist; select the exact request to close.",409);
   if(!open.length)return Response.json({success:true,matched:false,notice:"Meeting saved; no matching open coordination request exists."});
   selected=open[0].ref;
  }
  const out=await adminDb.runTransaction(async txn=>{
   const [r,m]=await Promise.all([txn.get(selected),txn.get(meetingRef)]);
   if(!r.exists)throw new AppRequestError("Request no longer exists.",404);
   const existing=r.data(),latest=m.data();
   if(existing.leadId!==leadId||latest.leadId!==leadId||latest.investorId!==meeting.investorId)throw new AppRequestError("Meeting reference changed.",409);
   if(existing.status==="scheduled"&&existing.meetingId===meetingId)return {duplicate:true};
   if(existing.status!=="requested")throw new AppRequestError("This request was already resolved.",409);
   txn.update(selected,{status:"scheduled",meetingId,scheduledByUid:actor.uid,scheduledAt:FieldValue.serverTimestamp()});
   txn.create(adminDb.collection("activityLogs").doc(),{recordType:"lead",recordId:leadId,leadId,meetingId,
      action:"crm_meeting_request_scheduled",title:"Requested meeting scheduled",description:"An authorised Advisor confirmed a linked meeting.",
      createdByUid:actor.uid,createdAt:FieldValue.serverTimestamp()});
   return {duplicate:false};
  });
  return Response.json({success:true,matched:true,...out});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

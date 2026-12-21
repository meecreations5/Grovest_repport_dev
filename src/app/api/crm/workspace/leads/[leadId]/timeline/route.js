import { adminDb, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction } from "@/lib/server/crmAccessServer";
import { requireScopedLead, isoTimestamp } from "@/lib/server/crmLeadScopeServer";
export const runtime="nodejs";
export async function GET(request,{params}){
 try{const {actor,accessProfile}=await verifyCrmAction(request,"leads.read"),{leadId}=await params;
  const {lead}=await requireScopedLead(actor,accessProfile,leadId);
  // Explicitly select safe fields; MOM notes, personal data, confidential client
  // financial values and document attachments are never exposed to Sales-only.
  const [ms,fs,rs,es]=await Promise.all([
   adminDb.collection("meetings").where("leadId","==",leadId).limit(75).get(),
   adminDb.collection("leadFollowUps").where("leadId","==",leadId).limit(100).get(),
   adminDb.collection("crmMeetingRequests").where("leadId","==",leadId).limit(75).get(),
   adminDb.collection("crmFulfilmentRequests").where("leadId","==",leadId).limit(75).get()
  ]);
  const meetings=ms.docs.map(d=>({id:d.id,date:d.data().meetingDate||"",title:d.data().title||"Meeting",status:d.data().status||"scheduled",
    hasMom:Boolean(d.data().momId),momId:d.data().momId||""})).sort((a,b)=>b.date.localeCompare(a.date));
  const followUps=fs.docs.map(d=>({id:d.id,date:d.data().contactDate||"",channel:d.data().channel||"",statusAfter:d.data().statusAfter||"",
    nextAction:d.data().nextAction||"",followUpDue:d.data().followUpDue||""})).sort((a,b)=>b.date.localeCompare(a.date));
  const meetingRequests=rs.docs.map(d=>({id:d.id,preferredDate:d.data().preferredDate||"",status:d.data().status||"requested",meetingId:d.data().meetingId||""}));
  const fulfilmentRequests=es.docs.map(d=>({id:d.id,evidenceType:d.data().evidenceType||"",status:d.data().status||"pending_review",
    createdAt:isoTimestamp(d.data().createdAt)}));
  return Response.json({leadId,investorLinked:!!lead.linkedInvestorId,meetings,followUps,meetingRequests,fulfilmentRequests,
    limits:{meetings:75,followUps:100,meetingRequests:75,fulfilmentRequests:75},
    truncated:ms.size===75||fs.size===100||rs.size===75||es.size===75},
    {headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminDb, appRequestErrorStatus, AppRequestError } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction } from "@/lib/server/crmAccessServer";
export const runtime="nodejs";
export async function GET(request){
 try{
  const {actor}=await verifyCrmAction(request,"leads.read");
  if(!["admin","super_admin"].includes(actor.role))throw new AppRequestError("The verification queue is Admin-only.",403);
  const u=new URL(request.url),cursor=String(u.searchParams.get("cursor")||"");
  if(cursor&&!/^[a-zA-Z0-9_-]{4,170}$/.test(cursor))throw new AppRequestError("Invalid cursor.",400);
  let q=adminDb.collection("crmFulfilmentRequests").where("status","==","pending_review").orderBy(FieldPath.documentId()).limit(76);
  if(cursor)q=q.startAfter(cursor);
  const snap=await q.get(),docs=snap.docs.slice(0,75);
  const leadRefs=docs.map(d=>adminDb.collection("leads").doc(d.data().leadId));
  const leadSnaps=leadRefs.length?await adminDb.getAll(...leadRefs):[];
  const items=docs.map((d,index)=>{
    const req=d.data(),lead=leadSnaps[index]?.exists?leadSnaps[index].data():{};
    return {id:d.id,leadId:req.leadId,leadCode:lead.leadCode||"",leadStatus:lead.status||"",leadType:lead.leadType||"new_prospect",
      businessNature:lead.businessNature||"",serviceType:lead.serviceType||"",salesOwnerUid:lead.salesOwnerUid||"",
      evidenceType:req.evidenceType,sourceReference:req.sourceReference||"",status:req.status,
      lead:{id:req.leadId,leadCode:lead.leadCode||req.leadId,leadType:lead.leadType||"new_prospect",serviceType:lead.serviceType||"",
        status:lead.status||"",businessNature:lead.businessNature||"",salesOwnerUid:lead.salesOwnerUid||"",nextAction:lead.nextAction||""}};
  });
  return Response.json({items,nextCursor:snap.docs.length>75?docs.at(-1).id:null},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

export async function POST(request){
 try{
  const {actor}=await verifyCrmAction(request,"leads.read");
  if(!["admin","super_admin"].includes(actor.role))throw new AppRequestError("Only Admin may resolve evidence reviews.",403);
  const b=await request.json(),requestId=String(b.requestId||""),reason=String(b.reason||"").trim();
  if(!/^[a-zA-Z0-9_-]{4,170}$/.test(requestId)||reason.length<15||reason.length>800||b.action!=="reject")throw new AppRequestError("Provide a valid request and rejection reason.",400);
  const ref=adminDb.collection("crmFulfilmentRequests").doc(requestId);
  const out=await adminDb.runTransaction(async txn=>{
   const snap=await txn.get(ref);
   if(!snap.exists)throw new AppRequestError("Review request not found.",404);
   const data=snap.data();
   if(data.status==="rejected")return {alreadyResolved:true};
   if(data.status!=="pending_review")throw new AppRequestError("Review was already processed.",409);
   txn.update(ref,{status:"rejected",reason,reviewedByUid:actor.uid,reviewedAt:FieldValue.serverTimestamp()});
   txn.create(adminDb.collection("activityLogs").doc(),{recordType:"lead",recordId:data.leadId,leadId:data.leadId,action:"crm_fulfilment_rejected",
    title:"CRM business evidence needs correction",description:"An authorised reviewer rejected incomplete source evidence.",
    metadata:{requestId,reason},createdByUid:actor.uid,createdAt:FieldValue.serverTimestamp()});
   if(data.requestedByUid)txn.create(adminDb.collection("notifications").doc(),{recipientUid:data.requestedByUid,recipientType:"advisor",
    eventType:"general_update",title:"Business evidence requires correction",message:"A submitted verification request needs new supporting evidence. Review the lead.",
    link:`/leads/${data.leadId}`,leadId:data.leadId,investorId:null,status:"unread",createdAt:FieldValue.serverTimestamp(),readAt:null});
   return {alreadyResolved:false};
  });
  return Response.json({success:true,...out});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { requireScopedLead } from "@/lib/server/crmLeadScopeServer";
import { queueCrmOpsNotification } from "@/lib/server/crmStage2bdActivity";
export const runtime="nodejs";
const types=["insurance_policy","insurance_upgrade","investment_transaction","sip_registration","other_service"];
export async function POST(request,{params}){
 try{const {actor,accessProfile}=await verifyCrmAction(request,"leads.update"),{leadId}=await params;
 const {ref,lead}=await requireScopedLead(actor,accessProfile,leadId,{action:"write"});
 const b=await request.json(),nonce=String(b.nonce||""),evidenceType=String(b.evidenceType||""),sourceReference=String(b.sourceReference||"").trim(),note=String(b.note||"").trim();
 if(!/^[a-zA-Z0-9-]{12,80}$/.test(nonce)||!types.includes(evidenceType)||sourceReference.length>160||note.length<8||note.length>1000)throw new AppRequestError("Provide a valid evidence category, note and unique request ID.",400);
 const r=adminDb.collection("crmFulfilmentRequests").doc(`${actor.uid}_${nonce}`);
 const out=await adminDb.runTransaction(async txn=>{const [ls,old]=await Promise.all([txn.get(ref),txn.get(r)]);
 if(!ls.exists||ls.data().isDeleted||ls.data().salesOwnerUid!==lead.salesOwnerUid)throw new AppRequestError("Lead ownership changed.",409);
 if(ls.data().status!=="COMMITTED — PENDING")throw new AppRequestError("Move the lead to COMMITTED — PENDING before requesting fulfilment verification.",409);
 if(old.exists){if(old.data().leadId!==leadId||old.data().evidenceType!==evidenceType||old.data().sourceReference!==sourceReference)throw new AppRequestError("Request ID already used for other evidence.",409);return {id:r.id,duplicate:true};}
 txn.create(r,{leadId,investorId:lead.linkedInvestorId||"",evidenceType,sourceReference,note,status:"pending_review",requestedByUid:actor.uid,
 salesOwnerUid:lead.salesOwnerUid||"",relationshipAdvisorUid:lead.relationshipAdvisorUid||lead.assignedAdvisorUid||"",createdAt:FieldValue.serverTimestamp()});
 await auditCrmAccess(actor,{action:"crm_fulfilment_review_requested",recordId:leadId,description:"Business evidence review requested; no financial records changed.",metadata:{requestId:r.id,evidenceType}},txn);
 queueCrmOpsNotification(txn,{key:r.id,type:"crm.fulfilment.review_requested",leadId,investorId:lead.linkedInvestorId||"",recipientRole:"operations"});
 return {id:r.id,duplicate:false};});return Response.json({success:true,...out});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

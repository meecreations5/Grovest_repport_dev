import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
import { queueCrmOpsNotification } from "@/lib/server/crmStage2bdActivity";
export const runtime="nodejs";
export async function POST(request){
 try{
  const actor=await verifyLegacyCrmRequest(request,"insurance","write");
  if(!["admin","super_admin"].includes(actor.role))throw new AppRequestError("Admin approval is required to propose an insurance endorsement.",403);
  const b=await request.json(),policyId=String(b.policyId||"").trim(),documentId=String(b.documentId||"").trim(),nonce=String(b.nonce||"").trim();
  const endorsementNumber=String(b.endorsementNumber||"").trim(),effectiveDate=String(b.effectiveDate||"").trim();
  const nextPremium=Number(b.newPremiumAmount),nextCover=Number(b.newCoverAmount);
  if(![policyId,documentId].every(v=>/^[a-zA-Z0-9_-]{4,160}$/.test(v))||!/^[a-zA-Z0-9-]{12,80}$/.test(nonce)
    ||endorsementNumber.length<4||endorsementNumber.length>100||!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)
    ||Number.isNaN(Date.parse(`${effectiveDate}T00:00:00Z`))||!Number.isFinite(nextPremium)||!Number.isFinite(nextCover))throw new AppRequestError("Provide valid endorsement details and supporting document.",400);
  const pRef=adminDb.collection("insurancePolicies").doc(policyId),dRef=adminDb.collection("investorDocuments").doc(documentId),r=adminDb.collection("crmInsuranceEndorsements").doc(`${actor.uid}_${nonce}`);
  const out=await adminDb.runTransaction(async txn=>{
    const [p,d,previous]=await Promise.all([txn.get(pRef),txn.get(dRef),txn.get(r)]);
    if(previous.exists){if(previous.data().policyId===policyId&&previous.data().documentId===documentId&&previous.data().endorsementNumber===endorsementNumber)return {id:r.id,duplicate:true};throw new AppRequestError("This request ID was used for another endorsement.",409);}
    if(!p.exists||!d.exists)throw new AppRequestError("Policy or supporting document not found.",404);
    const policy=p.data(),doc=d.data();const current=Number(policy.premiumAmount||0);
    if(!Number.isFinite(current)||current<0||nextPremium<=current||nextCover<Number(policy.coverAmount||0)||policy.policyStatus!=='Active')throw new AppRequestError("Only a documented increase to an active policy can be recorded as an upgrade.",409);
    if(doc.investorId!==policy.investorId||doc.insurancePolicyId!==policyId||doc.status!=="verified"||!doc.storagePath)throw new AppRequestError("The supporting endorsement document must be uploaded, verified and linked to this policy.",409);
    txn.create(r,{policyId,investorId:policy.investorId,documentId,endorsementNumber,effectiveDate,
      expectedPremium:current,newPremiumAmount:nextPremium,expectedCover:Number(policy.coverAmount||0),newCoverAmount:nextCover,
      premiumFrequency:policy.premiumFrequency||"",status:"pending_second_approval",recordedByUid:actor.uid,
      createdAt:FieldValue.serverTimestamp()});
    queueCrmOpsNotification(txn,{key:r.id,type:"crm.insurance.endorsement_submitted",investorId:policy.investorId,recipientRole:"admin_verifier"});
    return {id:r.id,duplicate:false};
  });return Response.json({success:true,...out,notice:"Endorsement prepared. Another Admin must verify the linked business lead; the policy has not been changed."});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

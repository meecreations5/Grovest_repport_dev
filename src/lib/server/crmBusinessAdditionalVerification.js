import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError } from "@/lib/server/firebaseAdmin";
import { leadTypeOf } from "@/lib/constants/lead";
import { insuranceEventPayload } from "@/lib/server/insuranceServer";
import { recordReferralBusinessResult, queueCrmOpsNotification } from "@/lib/server/crmStage2bdActivity";
import { markFulfilmentReview } from "@/lib/server/crmFulfilmentReview";

const id=(s)=>{const v=String(s||"").trim();if(!/^[a-zA-Z0-9_-]{4,160}$/.test(v))throw new AppRequestError("Invalid source ID.",400);return v;};
export async function verifyInsuranceUpgrade({leadId,actor,payload}){
 if(!["admin","super_admin"].includes(actor.role))throw new AppRequestError("Admin verification required.",403);
 const endorsementId=id(payload.endorsementId),leadRef=adminDb.collection("leads").doc(leadId),eRef=adminDb.collection("crmInsuranceEndorsements").doc(endorsementId);
 const claimRef=adminDb.collection("crmBusinessEvidenceClaims").doc(`endorsement_${endorsementId}`);
 return adminDb.runTransaction(async txn=>{
  const [ls,es,cs]=await Promise.all([txn.get(leadRef),txn.get(eRef),txn.get(claimRef)]);
  if(!ls.exists||ls.data().isDeleted||!es.exists)throw new AppRequestError("Lead or endorsement not found.",404);
  const lead=ls.data(),e=es.data();
  if(lead.fulfilmentStatus==="verified"){
    if(lead.fulfilmentReferenceId===endorsementId&&lead.status==="CONVERTED")return {success:true,alreadyVerified:true};
    throw new AppRequestError("Business already verified.",409);
  }
  if(leadTypeOf(lead)!=="existing_investor"||lead.serviceType!=="Insurance Planning"||lead.businessNature!=="upsell"||lead.status!=="COMMITTED — PENDING"||lead.relatedProductId!==e.policyId||lead.linkedInvestorId!==e.investorId)
    throw new AppRequestError("An accepted insurance upsell linked to the correct existing policy is required.",409);
  if(cs.exists||e.status!=="pending_second_approval"||actor.uid===e.recordedByUid)throw new AppRequestError("The endorsement has already been used or requires independent Admin approval.",409);
  const policyRef=adminDb.collection("insurancePolicies").doc(e.policyId),docRef=adminDb.collection("investorDocuments").doc(e.documentId);
  const [ps,ds]=await Promise.all([txn.get(policyRef),txn.get(docRef)]);
  if(!ps.exists||!ds.exists)throw new AppRequestError("Policy or document not found.",404);
  const policy=ps.data(),doc=ds.data();
  if(policy.investorId!==lead.linkedInvestorId||policy.policyStatus!=="Active"||Number(policy.premiumAmount)!==Number(e.expectedPremium)
    ||Number(policy.coverAmount||0)!==Number(e.expectedCover)||doc.investorId!==e.investorId||doc.insurancePolicyId!==e.policyId
    ||doc.status!=="verified"||!doc.storagePath||!e.endorsementNumber||!e.effectiveDate||!(e.newPremiumAmount>e.expectedPremium))throw new AppRequestError("The insurer evidence or current policy no longer matches. Reconcile before approval.",409);
  const ownerRef=lead.salesOwnerUid?adminDb.collection("users").doc(lead.salesOwnerUid):null;
  const ownerSnap=ownerRef?await txn.get(ownerRef):null;
  const referralUpdate=await recordReferralBusinessResult(txn,lead,leadId);
  const reviewUpdate=await markFulfilmentReview(txn,{requestId:payload.requestId||"",leadId,evidenceType:"insurance_upgrade",evidenceId:endorsementId,actorUid:actor.uid});
  if(referralUpdate)txn.update(referralUpdate.ref,referralUpdate.updates);
  if(reviewUpdate)txn.update(reviewUpdate.ref,reviewUpdate.updates);
  const delta=Number((Number(e.newPremiumAmount)-Number(e.expectedPremium)).toFixed(2));
  const eventRef=adminDb.collection("insurancePolicyEvents").doc(`crm_endorsement_${endorsementId}`);
  txn.update(policyRef,{premiumAmount:Number(e.newPremiumAmount),coverAmount:Number(e.newCoverAmount),updatedAt:FieldValue.serverTimestamp(),updatedByUid:actor.uid,updatedByName:actor.fullName||"GrowVest"});
  txn.create(eventRef,{...insuranceEventPayload({policyId:e.policyId,policy,actor,eventType:"endorsement_verified",note:"Insurance endorsement independently verified for additional business.",
    metadata:{endorsementNumber:e.endorsementNumber,effectiveDate:e.effectiveDate,fromPremium:e.expectedPremium,toPremium:e.newPremiumAmount,incrementalPremium:delta,documentId:e.documentId}}),investorVisible:false});
  txn.update(eRef,{status:"verified",verifiedByUid:actor.uid,verifiedAt:FieldValue.serverTimestamp(),relatedLeadId:leadId});
  txn.create(claimRef,{leadId,investorId:lead.linkedInvestorId,evidenceType:"insurance_upgrade",endorsementId,amount:delta,metric:"insurance_premium",recordedByUid:actor.uid,recordedAt:FieldValue.serverTimestamp()});
  txn.update(leadRef,{status:"CONVERTED",fulfilmentStatus:"verified",fulfilmentReferenceId:endorsementId,fulfilmentProductType:"insuranceEndorsement",fulfilmentEvidenceKind:"insurance_upgrade",
    verifiedAt:FieldValue.serverTimestamp(),verifiedByUid:actor.uid,actualBusinessAmount:delta,actualBusinessMetric:"insurance_premium",actualBusinessFrequency:e.premiumFrequency,actualCurrency:"INR",
    closedByUid:lead.salesOwnerUid||lead.assignedAdvisorUid||"",managerUidAtClose:ownerSnap?.exists?ownerSnap.data().reportsToUid||"":"",closedAt:FieldValue.serverTimestamp(),convertedAt:FieldValue.serverTimestamp(),
    statusChangedAt:FieldValue.serverTimestamp(),stageEnteredAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
  txn.create(adminDb.collection("activityLogs").doc(),{recordType:"lead",recordId:leadId,leadId,action:"insurance_upgrade_business_verified",title:"Insurance upgrade verified",
    description:"An insurer-endorsed premium increase was verified and linked without counting the original policy premium again.",metadata:{endorsementId,policyId:e.policyId,delta,metric:"insurance_premium"},
    advisorUid:lead.relationshipAdvisorUid||lead.assignedAdvisorUid||"",salesOwnerUid:lead.salesOwnerUid||"",createdByUid:actor.uid,createdAt:FieldValue.serverTimestamp()});
  queueCrmOpsNotification(txn,{key:`${leadId}_${endorsementId}`,type:"crm.business.verified",leadId,investorId:lead.linkedInvestorId,recipientRole:"sales_owner",recipientUid:lead.salesOwnerUid||""});
  return {success:true,alreadyVerified:false,actualBusinessMetric:"insurance_premium",actualBusinessAmount:delta};
 });
}
export async function verifyOtherService({leadId,actor,payload}){
 if(!["admin","super_admin"].includes(actor.role))throw new AppRequestError("Admin verification required.",403);
 const actionId=id(payload.actionId),leadRef=adminDb.collection("leads").doc(leadId),actionRef=adminDb.collection("investorActions").doc(actionId);
 const claimRef=adminDb.collection("crmBusinessEvidenceClaims").doc(`service_action_${actionId}`);
 return adminDb.runTransaction(async txn=>{
  const [ls,as,cs]=await Promise.all([txn.get(leadRef),txn.get(actionRef),txn.get(claimRef)]);
  if(!ls.exists||ls.data().isDeleted||!as.exists)throw new AppRequestError("Lead or completed service record not found.",404);
  const lead=ls.data(),a=as.data();
  if(lead.fulfilmentStatus==="verified"){
    if(lead.fulfilmentReferenceId===actionId&&lead.status==="CONVERTED")return {success:true,alreadyVerified:true};
    throw new AppRequestError("Business already verified.",409);
  }
  if(leadTypeOf(lead)!=="existing_investor"||lead.status!=="COMMITTED — PENDING"||!lead.linkedInvestorId||a.investorId!==lead.linkedInvestorId
   ||!["Financial Planning","Tax Planning","Estate Planning","Retirement Planning","Other"].includes(lead.serviceType))throw new AppRequestError("This lead is not an eligible additional-service opportunity.",409);
  if(cs.exists||a.status!=="Completed"||!a.completionDate||a.requestType!=="Other / Custom"||(a.financialImpactType&&a.financialImpactType!=="none"))
   throw new AppRequestError("Only a completed non-financial custom service can be verified here. Paid service revenue requires separate receipt evidence.",409);
  const ownerRef=lead.salesOwnerUid?adminDb.collection("users").doc(lead.salesOwnerUid):null;const os=ownerRef?await txn.get(ownerRef):null;
  const referralUpdate=await recordReferralBusinessResult(txn,lead,leadId);
  const reviewUpdate=await markFulfilmentReview(txn,{requestId:payload.requestId||"",leadId,evidenceType:"other_service",evidenceId:actionId,actorUid:actor.uid});
  if(referralUpdate)txn.update(referralUpdate.ref,referralUpdate.updates);
  if(reviewUpdate)txn.update(reviewUpdate.ref,reviewUpdate.updates);
  txn.create(claimRef,{leadId,investorId:lead.linkedInvestorId,evidenceType:"completed_service",actionId,metric:"none",recordedByUid:actor.uid,recordedAt:FieldValue.serverTimestamp()});
  txn.update(leadRef,{status:"CONVERTED",fulfilmentStatus:"verified",fulfilmentReferenceId:actionId,fulfilmentProductType:"investorAction",fulfilmentEvidenceKind:"completed_service",
   verifiedAt:FieldValue.serverTimestamp(),verifiedByUid:actor.uid,actualBusinessAmount:null,actualBusinessMetric:"none",actualCurrency:"INR",
   closedAt:FieldValue.serverTimestamp(),convertedAt:FieldValue.serverTimestamp(),closedByUid:lead.salesOwnerUid||lead.assignedAdvisorUid||"",managerUidAtClose:os?.exists?os.data().reportsToUid||"":"",updatedAt:FieldValue.serverTimestamp(),statusChangedAt:FieldValue.serverTimestamp()});
  txn.create(adminDb.collection("activityLogs").doc(),{recordType:"lead",recordId:leadId,leadId,action:"crm_service_verified",title:"Additional service completed",
   description:"Completed non-financial service verified. No investment inflow or revenue recorded.",metadata:{actionId,metric:"none"},
   advisorUid:lead.relationshipAdvisorUid||lead.assignedAdvisorUid||"",createdByUid:actor.uid,createdAt:FieldValue.serverTimestamp()});
  queueCrmOpsNotification(txn,{key:`${leadId}_${actionId}`,type:"crm.business.verified",leadId,investorId:lead.linkedInvestorId,recipientRole:"sales_owner",recipientUid:lead.salesOwnerUid||""});
  return {success:true,alreadyVerified:false,actualBusinessMetric:"none"};
 });
}

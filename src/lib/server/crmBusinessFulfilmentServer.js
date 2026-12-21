import { FieldValue } from "firebase-admin/firestore";
import { createHash } from "node:crypto";
import { adminDb, AppRequestError } from "@/lib/server/firebaseAdmin";
import { validateInvestmentBusinessEvidence, INVESTMENT_EVIDENCE_TYPES, externalPurchaseIdentity } from "@/lib/crmBusinessEvidence";
import { leadTypeOf } from "@/lib/constants/lead";
import { recordReferralBusinessResult, queueCrmOpsNotification } from "@/lib/server/crmStage2bdActivity";
import { markFulfilmentReview } from "@/lib/server/crmFulfilmentReview";

const referenceId = (value) => {
  const id=String(value||"").trim();
  if(!/^[A-Za-z0-9_-]{4,160}$/.test(id)) throw new AppRequestError("Select a valid source reference.",400,"invalid_source_id");
  return id;
};
export async function verifyExistingInvestorInvestment({leadId,actor,payload}) {
  if(!["super_admin","admin"].includes(actor.role)) throw new AppRequestError("Admin verification is required.",403,"verification_denied");
  const evidenceType=String(payload.evidenceType||"");
  if(!INVESTMENT_EVIDENCE_TYPES.includes(evidenceType)) throw new AppRequestError("Unsupported investment evidence.",400,"unsupported_evidence");
  const transactionId=referenceId(payload.transactionId),scheduleId=evidenceType==="sip_registration"?referenceId(payload.scheduleId):"";
  const leadRef=adminDb.collection("leads").doc(leadId);
  const txnRef=adminDb.collection("investmentTransactions").doc(transactionId);
  const sipRef=scheduleId?adminDb.collection("sipFundingSchedules").doc(scheduleId):null;
  const claimRef=adminDb.collection("crmBusinessEvidenceClaims").doc(`investment_${transactionId}`);
  const activityRef=adminDb.collection("activityLogs").doc();
  return adminDb.runTransaction(async txn=>{
    const [ls,ts,ss,cs]=await Promise.all([txn.get(leadRef),txn.get(txnRef),sipRef?txn.get(sipRef):null,txn.get(claimRef)]);
    if(!ls.exists||ls.data().isDeleted===true) throw new AppRequestError("Lead was not found.",404,"lead_missing");
    const lead=ls.data();
    if(lead.fulfilmentStatus==="verified") {
      if(lead.fulfilmentReferenceId===transactionId && lead.fulfilmentEvidenceKind===evidenceType && lead.status==="CONVERTED") return {success:true,alreadyVerified:true};
      throw new AppRequestError("This opportunity has already been verified against other evidence.",409,"already_verified");
    }
    if(leadTypeOf(lead)!=="existing_investor"||lead.status!=="COMMITTED — PENDING") throw new AppRequestError("The existing-investor lead must first reach COMMITTED — PENDING.",409,"pending_acceptance");
    if(!ts.exists) throw new AppRequestError("Confirmed investment transaction not found.",404,"transaction_not_found");
    if(sipRef&&!ss?.exists) throw new AppRequestError("SIP schedule not found.",404,"schedule_not_found");
    let facts;
    const historicalException=payload.allowHistorical===true;
    const exceptionReason=String(payload.historicalReason||"").trim();
    if(historicalException&&exceptionReason.length<30) throw new AppRequestError("Provide a detailed reason and supporting record for a late-created lead.",400,"missing_late_lead_justification");
    try{facts=validateInvestmentBusinessEvidence({lead,transaction:ts.data(),schedule:ss?.data()||null,evidenceType,allowHistorical:historicalException});}
    catch(e){throw new AppRequestError(e.message,409,"evidence_not_eligible");}
    const identity=createHash("sha256").update(externalPurchaseIdentity(ts.data())).digest("hex");
    const fingerprintRef=adminDb.collection("crmBusinessEvidenceFingerprints").doc(identity);
    const fingerprintSnap=await txn.get(fingerprintRef);
    if(fingerprintSnap.exists){
      throw new AppRequestError("An equivalent investor purchase has already been credited, possibly through a separate import. Reconcile the source transactions.",409,"duplicate_purchase_across_sources");
    }
    if(cs.exists){
      if(cs.data().leadId!==leadId) throw new AppRequestError("This evidence was already credited to another lead.",409,"evidence_already_claimed");
      throw new AppRequestError("Evidence claim exists without a matching verified lead. Reconcile before retrying.",409,"claim_inconsistent");
    }
    const salesOwnerRef=lead.salesOwnerUid?adminDb.collection("users").doc(lead.salesOwnerUid):null;
    const salesOwnerSnap=salesOwnerRef?await txn.get(salesOwnerRef):null;
    const owner=salesOwnerSnap?.exists?salesOwnerSnap.data():{};
    const referralUpdate=await recordReferralBusinessResult(txn,lead,leadId);
    const reviewUpdate=await markFulfilmentReview(txn,{requestId:payload.requestId||"",leadId,evidenceType,evidenceId:transactionId,actorUid:actor.uid});
    if(referralUpdate)txn.update(referralUpdate.ref,referralUpdate.updates);
    if(reviewUpdate)txn.update(reviewUpdate.ref,reviewUpdate.updates);
    txn.create(fingerprintRef,{leadId,investorId:lead.linkedInvestorId,transactionId,identity,createdAt:FieldValue.serverTimestamp()});
    txn.create(claimRef,{leadId,investorId:lead.linkedInvestorId,transactionId,scheduleId,evidenceType,
      amount:facts.amount,metric:facts.metric,historicalException,historicalReason:historicalException?exceptionReason:"",recordedByUid:actor.uid,recordedAt:FieldValue.serverTimestamp()});
    txn.update(leadRef,{status:"CONVERTED",fulfilmentStatus:"verified",fulfilmentReferenceId:transactionId,
      fulfilmentEvidenceKind:evidenceType,fulfilmentScheduleId:scheduleId,fulfilmentProductType:"investmentTransaction",
      verifiedAt:FieldValue.serverTimestamp(),verifiedByUid:actor.uid,
      actualBusinessAmount:facts.amount,actualBusinessMetric:facts.metric,actualCurrency:facts.currency,
      actualEffectiveDate:facts.sourceDate,closedAt:FieldValue.serverTimestamp(),convertedAt:FieldValue.serverTimestamp(),
      closedByUid:lead.salesOwnerUid||lead.assignedAdvisorUid||"",managerUidAtClose:owner.reportsToUid||"",
      statusChangedAt:FieldValue.serverTimestamp(),stageEnteredAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
    txn.create(activityRef,{recordType:"lead",recordId:leadId,leadId,leadCode:lead.leadCode||"",
      advisorUid:lead.relationshipAdvisorUid||lead.assignedAdvisorUid||"",salesOwnerUid:lead.salesOwnerUid||"",
      action:"existing_investor_investment_verified",title:"Investment business verified",
      description:`A confirmed ${facts.metric.replaceAll("_"," ")} was linked using source evidence.`,
      metadata:{evidenceType,transactionId,scheduleId,metric:facts.metric,amount:facts.amount,currency:facts.currency,historicalException,historicalReason:historicalException?exceptionReason:""},
      createdByUid:actor.uid,createdByName:actor.fullName||"GrowVest",createdAt:FieldValue.serverTimestamp()});
    queueCrmOpsNotification(txn,{key:`${leadId}_${transactionId}`,type:"crm.business.verified",leadId,investorId:lead.linkedInvestorId,recipientRole:"sales_owner",recipientUid:lead.salesOwnerUid||""});
    return {success:true,alreadyVerified:false,actualBusinessMetric:facts.metric,actualBusinessAmount:facts.amount};
  });
}

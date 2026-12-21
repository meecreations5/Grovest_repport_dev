import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/server/firebaseAdmin";

// This is an internal, disabled-by-default V2 hand-off contract, not a delivery
// engine. A separate consent-aware Ops Tool bridge must be explicitly approved.
export function queueCrmOpsNotification(txn,{key,type,leadId="",investorId="",recipientRole="",recipientUid="",effectiveDate=""}) {
  const validTypes=["crm.lead.followup_recorded","crm.meeting.requested","crm.fulfilment.review_requested","crm.business.verified","crm.insurance.endorsement_submitted"];
  if(!validTypes.includes(type) || !String(key).trim() || !String(leadId).trim() && type!=="crm.insurance.endorsement_submitted")throw new Error("Invalid CRM notification contract.");
  const eventId=createHash("sha256").update(`${type}:${key}`).digest("hex");
  txn.create(adminDb.collection("crmNotificationOutbox").doc(eventId),{
    eventId,eventType:type,contractVersion:1,leadId:String(leadId),investorId:String(investorId),
    recipientRole:String(recipientRole),recipientUid:String(recipientUid),effectiveDate:String(effectiveDate),
    channelPolicy:"internal_only",deliveryStatus:"awaiting_ops_v2_mapping",clientDeliveryAllowed:false,
    containsClientContact:false,createdAt:FieldValue.serverTimestamp()
  });
  return eventId;
}
export async function recordReferralBusinessResult(txn,lead,leadId){
  if(!lead.referralId)return;
  const ref=adminDb.collection("consultantReferrals").doc(lead.referralId);
  const snap=await txn.get(ref);
  if(snap.exists && snap.data().linkedLeadId===leadId && snap.data().status==="accepted") {
    return {ref,updates:{businessOutcome:"verified",businessVerifiedAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()}};
  }
  return null;
}

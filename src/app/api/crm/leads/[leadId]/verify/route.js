import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb, appRequestErrorStatus, AppRequestError } from "@/lib/server/firebaseAdmin";
import { leadTypeOf } from "@/lib/constants/lead";
import { isAdminStaff } from "@/lib/leadOwnership";
import { verifyExistingInvestorInvestment } from "@/lib/server/crmBusinessFulfilmentServer";
import { verifyInsuranceUpgrade, verifyOtherService } from "@/lib/server/crmBusinessAdditionalVerification";
import { recordReferralBusinessResult, queueCrmOpsNotification } from "@/lib/server/crmStage2bdActivity";
import { markFulfilmentReview } from "@/lib/server/crmFulfilmentReview";

export const runtime = "nodejs";

// Each product type follows an independently confirmed source-of-truth path.
// A CRM stage alone never writes portfolio holdings, investments or revenue.
export async function POST(request, { params }) {
  try {
    const actor = await verifyLegacyCrmRequest(request, "leads", "write");
    if (!isAdminStaff(actor)) throw new AppRequestError("Business verification requires Admin approval.", 403, "verification_denied");
    const { leadId } = await params;
    const payload = await request.json();
    if (["investment_transaction", "sip_registration"].includes(payload?.evidenceType)) {
      const result = await verifyExistingInvestorInvestment({leadId,actor,payload});
      return Response.json(result, {headers:{"Cache-Control":"private, no-store"}});
    }
    if (payload?.evidenceType === "insurance_upgrade") return Response.json(await verifyInsuranceUpgrade({leadId,actor,payload}));
    if (payload?.evidenceType === "completed_service") return Response.json(await verifyOtherService({leadId,actor,payload}));
    const { policyId = "" } = payload;
    const reference = String(policyId).trim();
    if (!reference) throw new AppRequestError("Select the issued insurance policy.", 400, "policy_required");
    const leadRef = adminDb.collection("leads").doc(leadId);
    const policyRef = adminDb.collection("insurancePolicies").doc(reference);
    const businessClaimRef = adminDb.collection("crmInsuranceBusinessClaims").doc(reference);
    const activityRef = adminDb.collection("activityLogs").doc();
    const outcome = await adminDb.runTransaction(async (txn) => {
      const [leadSnap, policySnap, claimSnap] = await Promise.all([txn.get(leadRef), txn.get(policyRef), txn.get(businessClaimRef)]);
      if (!leadSnap.exists) throw new AppRequestError("Lead not found.", 404, "lead_missing");
      const lead = leadSnap.data();
      if (leadTypeOf(lead) !== "existing_investor" || lead.serviceType !== "Insurance Planning") {
        throw new AppRequestError("Use first-time conversion or the corresponding product fulfilment workflow.", 409, "wrong_conversion_path");
      }
      if (lead.fulfilmentStatus === "verified") {
        if (lead.fulfilmentReferenceId === reference && lead.status === "CONVERTED") return { alreadyVerified: true };
        throw new AppRequestError("This business was already verified against a different record.", 409, "already_verified");
      }
      if (lead.status !== "COMMITTED — PENDING") {
        throw new AppRequestError("Move the lead to COMMITTED — PENDING after customer acceptance.", 409, "acceptance_pending");
      }
      if (!policySnap.exists) throw new AppRequestError("Issued policy not found in GrowVest Protection.", 404, "policy_missing");
      if (claimSnap.exists && claimSnap.data()?.leadId !== leadId) {
        throw new AppRequestError("This insurance policy is already credited to another business lead. An upgrade requires separate verified incremental evidence.", 409, "policy_already_credited");
      }
      if (lead.relatedProductId && lead.relatedProductId === reference) {
        throw new AppRequestError("An upgrade of an existing policy requires verified endorsement and incremental premium evidence.", 409, "upgrade_evidence_required");
      }
      const policy = policySnap.data();
      const invalidStatuses = new Set(["Cancelled", "Lapsed", "Expired", "Renewed", "Claimed / Closed"]);
      if (policy.investorId !== lead.linkedInvestorId || !String(policy.policyNumber || "").trim()
        || !String(policy.policyStartDate || "").trim()
        || invalidStatuses.has(policy.policyStatus || policy.status)) {
        throw new AppRequestError("This policy does not match the investor or is not an eligible issued policy.", 409, "policy_not_eligible");
      }
      const premium = Number(policy.premiumAmount);
      if (!Number.isFinite(premium) || premium < 0) throw new AppRequestError("Policy premium is not valid.", 409, "premium_invalid");
      const ownerSnap = lead.salesOwnerUid ? await txn.get(adminDb.collection("users").doc(lead.salesOwnerUid)) : null;
      const owner = ownerSnap?.exists ? ownerSnap.data() : null;
      const referralUpdate=await recordReferralBusinessResult(txn,lead,leadId);
      const reviewUpdate=await markFulfilmentReview(txn,{requestId:payload.requestId||"",leadId,evidenceType:"insurance_policy",evidenceId:reference,actorUid:actor.uid});
      if(referralUpdate)txn.update(referralUpdate.ref,referralUpdate.updates);
      if(reviewUpdate)txn.update(reviewUpdate.ref,reviewUpdate.updates);
      txn.set(businessClaimRef, {
        policyId: reference,
        leadId,
        investorId: lead.linkedInvestorId,
        creditedPremium: premium,
        recordedAt: FieldValue.serverTimestamp(),
        recordedByUid: actor.uid
      });
      txn.update(leadRef, {
        status: "CONVERTED",
        fulfilmentStatus: "verified",
        fulfilmentReferenceId: reference,
        fulfilmentProductType: "insurancePolicy",
        verifiedAt: FieldValue.serverTimestamp(),
        verifiedByUid: actor.uid,
        actualBusinessAmount: premium,
        actualBusinessMetric: "insurance_premium",
        actualBusinessFrequency: policy.premiumFrequency || "",
        actualCurrency: "INR",
        closedAt: FieldValue.serverTimestamp(),
        closedByUid: lead.salesOwnerUid || lead.assignedAdvisorUid,
        managerUidAtClose: owner?.reportsToUid || "",
        convertedAt: FieldValue.serverTimestamp(),
        statusChangedAt: FieldValue.serverTimestamp(),
        stageEnteredAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      txn.set(activityRef, {
        recordType: "lead", recordId: leadId, leadId,
        leadCode: lead.leadCode || "", leadName: lead.fullName || "",
        advisorUid: lead.assignedAdvisorUid || "", assignedAdvisorUid: lead.assignedAdvisorUid || "",
        salesOwnerUid: lead.salesOwnerUid || lead.assignedAdvisorUid || "",
        action: "existing_investor_business_verified",
        title: "Existing investor insurance business verified",
        description: `Policy ${policy.policyNumber} was verified and linked to this lead.`,
        metadata: { policyId: reference, investorId: lead.linkedInvestorId, insurancePremium: premium, premiumFrequency: policy.premiumFrequency || "" },
        createdByUid: actor.uid,
        createdByName: actor.fullName || actor.email || "GrowVest",
        createdAt: FieldValue.serverTimestamp()
      });
      queueCrmOpsNotification(txn,{key:`${leadId}_${reference}`,type:"crm.business.verified",leadId,investorId:lead.linkedInvestorId,recipientRole:"sales_owner",recipientUid:lead.salesOwnerUid||""});
      return { alreadyVerified: false };
    });
    return Response.json({ success: true, ...outcome });
  } catch (error) {
    return Response.json({ error: error.message }, { status: appRequestErrorStatus(error, 500) });
  }
}

import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb, verifyAppRequest,
  appRequestErrorStatus
} from "@/lib/server/firebaseAdmin";
import { ACTION_FINANCIAL_IMPACT_STATUSES, ACTION_PRIORITIES, ACTION_STATUSES, INVESTOR_DECISIONS, isStructuredWithdrawalAction, actionFinancialImpactStatus, actionFinancialImpactType } from "@/lib/constants/actions";
import { actionActorName, actionEventPayload, actionNotification, cleanActionText, validateStructuredWithdrawalPayload, getAccessibleActionInvestor } from "@/lib/server/actionServer";

import { investorResponseTransition, withdrawalApprovalReady, withdrawalCanStart, validateAdminWithdrawalApproval } from "@/lib/actionConsent";

export const runtime = "nodejs";

function canStaffManage(actor, action = {}) {
  if (["super_admin", "admin"].includes(actor.role)) return true;
  return actor.role === "advisor" && [action.advisorUid, action.assignedAdvisorUid].includes(actor.uid);
}

function decisionStatus(decision, currentStatus) {
  if (["Completed", "Cancelled"].includes(currentStatus)) return currentStatus;
  if (decision === "Approved") return "Approved";
  if (decision === "Rejected") return "Rejected";
  if (decision === "Deferred") return "Deferred";
  return currentStatus;
}


function serialiseActionValue(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(serialiseActionValue);
  if (typeof value?.toDate === "function") return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, serialiseActionValue(child)]));
  return value;
}

function actionEventTime(value) {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

export async function GET(request, { params }) {
  try {
    const actor = await verifyAppRequest(request);
    const { actionId } = await params;
    const snapshot = await adminDb.collection("investorActions").doc(actionId).get();
    if (!snapshot.exists) return Response.json({ error: "Action request was not found." }, { status: 404 });
    const action = { id: snapshot.id, ...snapshot.data() };
    const investorOwns = actor.role === "investor" && actor.investorId && actor.investorId === action.investorId && action.investorVisible !== false;
    const staffCanManage = canStaffManage(actor, action);
    if (!investorOwns && !staffCanManage) return Response.json({ error: "You are not authorised to view this action." }, { status: 403 });

    const eventSnapshot = await adminDb.collection("investorActionEvents").where("actionId", "==", actionId).get();
    const events = eventSnapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .filter((item) => !investorOwns || item.investorVisible !== false)
      .sort((a, b) => actionEventTime(b.createdAt) - actionEventTime(a.createdAt))
      .slice(0, 100);

    return Response.json(serialiseActionValue({ action, events }), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Investor action read failed", error);
    return Response.json({ error: error?.message || "Unable to load this action." }, { status: appRequestErrorStatus(error, 500) });
  }
}

export async function PATCH(request, { params }) {
  try {
    const actor = await verifyAppRequest(request);
    const { actionId } = await params;
    const payload = await request.json().catch(() => ({}));
    const ref = adminDb.collection("investorActions").doc(actionId);
    const snapshot = await ref.get();
    if (!snapshot.exists) return Response.json({ error: "Action request was not found." }, { status: 404 });
    const current = { id: snapshot.id, ...snapshot.data() };
    const investorOwns = actor.role === "investor" && actor.investorId && actor.investorId === current.investorId && current.investorVisible !== false;
    const staffCanManage = canStaffManage(actor, current);
    if (!investorOwns && !staffCanManage) return Response.json({ error: "You are not authorised to update this action." }, { status: 403 });

    const updates = {
      updatedByUid: actor.uid,
      updatedByName: actionActorName(actor),
      updatedAt: FieldValue.serverTimestamp()
    };
    let note = cleanActionText(payload.note || payload.comment || payload.advisorResponse || payload.investorComment, 3000);

    const adminApproval = payload.recordAdminWithdrawalApproval === true;
    if (adminApproval) {
      if (!["super_admin", "admin"].includes(actor.role)) return Response.json({ error: "Only an authorised admin may record external investor consent." }, { status: 403 });
      await verifyLegacyCrmRequest(request, "actions", "write");
      const consent = validateAdminWithdrawalApproval(actor, current, payload);
      Object.assign(updates, {
        status: "Approved", investorDecision: "Approved", discussionRequested: false,
        withdrawalPlanVersion: consent.version, approvedWithdrawalPlanVersion: consent.version,
        investorApprovedAt: FieldValue.serverTimestamp(),
        investorApprovedByUid: actor.uid,
        withdrawalApprovalSource: "admin_recorded",
        withdrawalApprovalMethod: consent.method,
        withdrawalApprovalRecordedByName: actionActorName(actor)
      });
      note = `Investor consent recorded by admin via ${consent.method}.`;
    } else if (investorOwns) {
      if (isStructuredWithdrawalAction(current) && !payload.requestDiscussion && payload.investorDecision === "Approved" && current.withdrawalPlanVersion) {
        if (current.withdrawalReviewRequired === true || Number(payload.withdrawalPlanVersion) !== current.withdrawalPlanVersion) throw new Error("The withdrawal plan requires advisor review or has changed. Refresh and review the final plan before approving.");
      }
      if (isStructuredWithdrawalAction(current) && payload.withdrawConsent === true) {
        if (current.withdrawalPortfolioApplied || ["Completed", "Rejected", "Cancelled", "In Progress"].includes(current.status)) throw new Error("Contact your advisor immediately if a withdrawal is already processing. Recorded executions cannot be reversed here.");
        updates.status = "Cancelled";
        updates.investorConsentWithdrawnAt = FieldValue.serverTimestamp();
        updates.investorConsentWithdrawnByUid = actor.uid;
        note = note || "Investor cancelled the unexecuted withdrawal request.";
      } else Object.assign(updates, investorResponseTransition(current, payload));
      if (updates.investorDecision === "Approved") {
        updates.investorApprovedAt = FieldValue.serverTimestamp();
        updates.investorApprovedByUid = actor.uid;
        if (isStructuredWithdrawalAction(current)) {
          updates.withdrawalApprovalSource = "investor_portal";
          updates.withdrawalApprovalMethod = FieldValue.delete();
          updates.withdrawalApprovalRemarks = FieldValue.delete();
          updates.withdrawalApprovalRecordedByName = FieldValue.delete();
          if (current.withdrawalPlanVersion) updates.approvedWithdrawalPlanVersion = current.withdrawalPlanVersion;
        }
      }
      if (note) updates.investorComment = note;
      updates.lastInvestorResponseAt = FieldValue.serverTimestamp();
      updates.lastInvestorResponseByUid = actor.uid;
    } else {
      if (payload.status === "Completed" && isStructuredWithdrawalAction(current) && current.withdrawalPortfolioApplied !== true) {
        throw new Error("Use Complete Withdrawal & Update Portfolio so the fund holdings and SIP instructions are applied together.");
      }
      if (isStructuredWithdrawalAction(current)) {
        if (current.investorDecision === "Approved" && ["Approved", "In Progress"].includes(current.status) && payload.status && ["Requested", "Recommended", "Under Review", "Discussion Required", "Deferred"].includes(payload.status) && payload.reviseWithdrawalPlan !== true) throw new Error("An approved withdrawal cannot return to discussion or review without an explicit revision and fresh consent.");
        if (["Completed", "Rejected", "Cancelled"].includes(current.status) && payload.status && payload.status !== current.status) throw new Error("A closed withdrawal cannot be reopened.");
        if (current.withdrawalPortfolioApplied && payload.status && payload.status !== current.status) throw new Error("Financial execution has already been recorded.");
        if (payload.reviseWithdrawalPlan === true) {
          if (current.withdrawalPortfolioApplied || ["Completed", "Rejected", "Cancelled", "In Progress"].includes(current.status)) throw new Error("This withdrawal cannot be revised after processing has started or the request has closed.");
          if (Number(payload.withdrawalPlanVersion || 0) !== Number(current.withdrawalPlanVersion || 0)) throw new Error("The plan has changed. Refresh before revising it.");
          const investor = await getAccessibleActionInvestor(actor, current.investorId);
          const revised = await validateStructuredWithdrawalPayload({ ...payload, requestType: current.requestType }, investor);
          for (const key of ["withdrawalItems", "withdrawalBucketId", "withdrawalBucketName", "relatedGoalId", "relatedGoalName", "relatedInvestmentId", "relatedInvestmentName", "requestedAmount"]) updates[key] = revised[key];
          updates.withdrawalPurpose = cleanActionText(revised.withdrawalPurpose, 1000);
          updates.requestedEffectiveDate = cleanActionText(revised.requestedEffectiveDate, 20);
          updates.withdrawalPlanVersion = Number(current.withdrawalPlanVersion || 0) + 1;
          updates.approvedWithdrawalPlanVersion = null;
          updates.investorDecision = "Pending Discussion";
          updates.investorApprovedAt = FieldValue.delete();
          updates.investorApprovedByUid = FieldValue.delete();
          updates.withdrawalApprovalSource = FieldValue.delete();
          updates.withdrawalApprovalMethod = FieldValue.delete();
          updates.withdrawalApprovalRemarks = FieldValue.delete();
          updates.withdrawalApprovalRecordedByName = FieldValue.delete();
          updates.withdrawalPlanningMethod = "investment";
          updates.withdrawalReviewRequired = false;
          updates.withdrawalReviewedAt = FieldValue.serverTimestamp();
          updates.withdrawalReviewedByUid = actor.uid;
          updates.status = "Recommended";
          updates.discussionRequested = false;
          note = note || "Advisor revised the withdrawal plan. Fresh investor approval is required.";
        }
        if (current.withdrawalReviewRequired === true && payload.status === "Recommended" && payload.reviseWithdrawalPlan !== true) {
          if (!(current.withdrawalItems || []).length) throw new Error("Select investments and submit a revised withdrawal plan before requesting approval.");
          updates.withdrawalReviewRequired = false;
          updates.withdrawalReviewedAt = FieldValue.serverTimestamp();
          updates.withdrawalReviewedByUid = actor.uid;
        }
      }
      if (payload.reviseWithdrawalPlan !== true && payload.status && ACTION_STATUSES.includes(payload.status)) updates.status = payload.status;
      if (payload.priority && ACTION_PRIORITIES.includes(payload.priority)) updates.priority = payload.priority;
      if (payload.reviseWithdrawalPlan !== true && payload.investorDecision && INVESTOR_DECISIONS.includes(payload.investorDecision)) {
        if (isStructuredWithdrawalAction(current) && payload.investorDecision !== current.investorDecision) throw new Error("Investor consent must be recorded by the investor.");
        updates.investorDecision = payload.investorDecision;
      }
      if (isStructuredWithdrawalAction(current) && ["Approved", "In Progress"].includes(updates.status)) {
        const starting = updates.status === "In Progress" && current.status !== "In Progress";
        if (starting ? !withdrawalCanStart(current) : !withdrawalApprovalReady(current)) throw new Error("Verified investor approval of the current withdrawal plan is required before processing.");
        if (starting && Number(payload.withdrawalPlanVersion || 0) !== Number(current.withdrawalPlanVersion || 0)) throw new Error("The plan changed. Refresh before starting processing.");
        if (starting) { updates.withdrawalProcessingStartedAt = FieldValue.serverTimestamp(); updates.withdrawalProcessingStartedByUid = actor.uid; }
      }
      if (payload.owner && ["Advisor", "Investor", "GrowVest", "Joint"].includes(payload.owner)) updates.owner = payload.owner;
      if (payload.title !== undefined) updates.title = cleanActionText(payload.title, 240) || current.title;
      if (payload.description !== undefined) updates.description = cleanActionText(payload.description, 3000);
      if (payload.dueDate !== undefined) updates.dueDate = cleanActionText(payload.dueDate, 20);
      if (payload.completionDate !== undefined) updates.completionDate = cleanActionText(payload.completionDate, 20);
      if (payload.advisorResponse !== undefined) updates.advisorResponse = cleanActionText(payload.advisorResponse, 3000);
      if (payload.investorVisible !== undefined) updates.investorVisible = Boolean(payload.investorVisible);
      if ((updates.status || current.status) === "Completed" && !updates.completionDate && !current.completionDate) {
        updates.completionDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      }
    }

    const nextStatus = updates.status || current.status || "Requested";
    const financialImpactType = current.financialImpactType || actionFinancialImpactType(current.requestType || current.recommendationType);
    updates.financialImpactType = financialImpactType;
    updates.financialImpactStatus = actionFinancialImpactStatus(nextStatus, financialImpactType, current.financialImpactStatus || "");

    // Financial actions are operationally complete only after staff confirm that
    // the provider/Portfolio Master has reflected the actual change. Report cash
    // flows still come from confirmed Portfolio Master transactions, never from
    // this workflow flag.
    if (!adminApproval && !investorOwns && payload.confirmPortfolioImpact === true) {
      if (nextStatus !== "Completed") throw new Error("Mark the action Completed before confirming it in Portfolio Master.");
      if (!financialImpactType || financialImpactType === "none") throw new Error("This action does not require portfolio financial confirmation.");
      const investorSnapshot = await adminDb.collection("investors").doc(current.investorId).get();
      const investor = investorSnapshot.exists ? investorSnapshot.data() : {};
      const latestPortfolioSnapshotId = cleanActionText(investor?.latestPortfolioSnapshotId, 180);
      if (!latestPortfolioSnapshotId) throw new Error("No verified Portfolio Master snapshot is available for this investor yet.");
      const latestPortfolioSnapshot = await adminDb.collection("portfolioSnapshots").doc(latestPortfolioSnapshotId).get();
      const latestSnapshotDate = latestPortfolioSnapshot.exists ? cleanActionText(latestPortfolioSnapshot.data()?.snapshotDate, 20) : "";
      const externalImpact = ["external_inflow", "external_outflow"].includes(financialImpactType);
      const confirmationMode = externalImpact
        ? (payload.financialConfirmationMode === "manual_cash_movement" ? "manual_cash_movement" : "provider_transaction")
        : "provider_state";
      updates.financialConfirmationMode = confirmationMode;

      if (confirmationMode === "manual_cash_movement") {
        const actualFinancialAmount = Math.abs(Number(payload.actualFinancialAmount || current.requestedAmount || 0));
        const actualFinancialDate = cleanActionText(payload.actualFinancialDate || current.completionDate, 20);
        if (!(actualFinancialAmount > 0)) throw new Error("Enter the actual external cash movement amount before confirming it.");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(actualFinancialDate)) throw new Error("Enter the actual external cash movement date before confirming it.");
        if (latestSnapshotDate && actualFinancialDate > latestSnapshotDate) {
          throw new Error(`The latest verified Portfolio Master is dated ${latestSnapshotDate}. Refresh the portfolio after the ${actualFinancialDate} cash movement before confirming it.`);
        }
        updates.actualFinancialAmount = Number(actualFinancialAmount.toFixed(2));
        updates.actualFinancialDate = actualFinancialDate;
        updates.actualFinancialReference = cleanActionText(payload.actualFinancialReference, 240);
      } else {
        updates.actualFinancialAmount = 0;
        updates.actualFinancialDate = "";
        updates.actualFinancialReference = "";
      }

      updates.financialImpactStatus = ACTION_FINANCIAL_IMPACT_STATUSES.CONFIRMED;
      updates.portfolioConfirmedAt = FieldValue.serverTimestamp();
      updates.portfolioConfirmedSnapshotId = latestPortfolioSnapshotId;
      updates.portfolioConfirmationNote = cleanActionText(payload.portfolioConfirmationNote, 1000);
      note = updates.portfolioConfirmationNote || note || "Confirmed as reflected in Portfolio Master.";
    }
    const nextInvestorVisible = updates.investorVisible !== undefined
      ? Boolean(updates.investorVisible)
      : current.investorVisible !== false;
    const visibilityEvents = updates.investorVisible !== undefined
      ? await adminDb.collection("investorActionEvents").where("actionId", "==", actionId).get()
      : null;
    const batch = adminDb.batch();
    batch.update(ref, updates, { lastUpdateTime: snapshot.updateTime });
    visibilityEvents?.docs.forEach((item) => {
      batch.set(item.ref, { investorVisible: nextInvestorVisible }, { merge: true });
    });
    if (updates.withdrawalPlanVersion && payload.reviseWithdrawalPlan === true && staffCanManage) {
      batch.set(ref.collection("withdrawalPlanVersions").doc(String(current.withdrawalPlanVersion || 0)), {
        version: current.withdrawalPlanVersion || 0,
        items: current.withdrawalItems || [], requestedAmount: Number(current.requestedAmount || 0),
        bucketId: current.withdrawalBucketId || "", purpose: current.withdrawalPurpose || "",
        effectiveDate: current.requestedEffectiveDate || "", investorDecision: current.investorDecision || "Pending Discussion",
        approvedAt: current.investorApprovedAt || null, approvedByUid: current.investorApprovedByUid || null,
        approvalSource: current.withdrawalApprovalSource || "", approvalMethod: current.withdrawalApprovalMethod || "",
        replacedAt: FieldValue.serverTimestamp(), replacedByUid: actor.uid
      });
    }
    if (adminApproval) {
      batch.set(ref.collection("withdrawalApprovalRecords").doc(), {
        planVersion: updates.withdrawalPlanVersion, method: updates.withdrawalApprovalMethod,
        remarks: payload.approvalRemarks.trim(), recordedByUid: actor.uid, recordedByName: actionActorName(actor),
        recordedAt: FieldValue.serverTimestamp(), items: current.withdrawalItems,
        requestedAmount: current.requestedAmount || 0, previousStatus: current.status || "",
        previousDecision: current.investorDecision || "", previousApprovalAt: current.investorApprovedAt || null,
        previousApprovalByUid: current.investorApprovedByUid || null,
        previousApprovedVersion: current.approvedWithdrawalPlanVersion || null
      });
    }
    batch.set(adminDb.collection("investorActionEvents").doc(), actionEventPayload({
      actionId,
      action: { ...current, ...updates },
      actor,
      eventType: adminApproval ? "admin_recorded_withdrawal_approval" : investorOwns ? "investor_response" : payload.confirmPortfolioImpact === true ? "portfolio_confirmation" : "advisor_update",
      note,
      fromStatus: current.status || "",
      toStatus: nextStatus,
      // Never expose a workflow event when the parent action is internal.
      investorVisible: nextInvestorVisible
    }));

    const statusChanged = nextStatus !== current.status;
    const decisionChanged = updates.investorDecision && updates.investorDecision !== current.investorDecision;
    if (investorOwns && (current.advisorUid || current.assignedAdvisorUid) && (statusChanged || decisionChanged || note || updates.discussionRequested)) {
      const notification = actionNotification({
        recipientUid: current.advisorUid || current.assignedAdvisorUid,
        recipientType: "advisor",
        title: updates.investorDecision === "Approved" ? "Investor approved an action" : "Investor updated an action",
        message: `${current.investorName || "Investor"}: ${current.title}`,
        actionId,
        action: current,
        actor
      });
      if (notification) batch.set(adminDb.collection("notifications").doc(), notification);
    } else if (staffCanManage && current.investorPortalUid && nextInvestorVisible && (statusChanged || decisionChanged || note || updates.advisorResponse)) {
      const notification = actionNotification({
        recipientUid: current.investorPortalUid,
        recipientType: "investor",
        title: statusChanged ? `Action ${nextStatus}` : "Advisor updated your action",
        message: current.title,
        actionId,
        action: current,
        actor
      });
      if (notification) batch.set(adminDb.collection("notifications").doc(), notification);
    }

    batch.set(adminDb.collection("activityLogs").doc(), {
      recordType: "investor_action",
      recordId: actionId,
      investorId: current.investorId,
      advisorUid: current.advisorUid || "",
      action: adminApproval ? "admin_recorded_withdrawal_approval" : investorOwns ? "investor_action_response" : "investor_action_updated",
      title: current.title || "Investor action updated",
      description: `${actionActorName(actor)} updated the action${statusChanged ? ` to ${nextStatus}` : ""}.`,
      metadata: { fromStatus: current.status || "", toStatus: nextStatus, investorDecision: updates.investorDecision || current.investorDecision || "" },
      createdByUid: actor.uid,
      createdByName: actionActorName(actor),
      createdAt: FieldValue.serverTimestamp()
    });

    await batch.commit();
    return Response.json({ success: true, actionId, status: nextStatus });
  } catch (error) {
    console.error("Investor action update failed", error);
    return Response.json({ error: error?.message || "Unable to update the action." }, { status: appRequestErrorStatus(error, 500) });
  }
}

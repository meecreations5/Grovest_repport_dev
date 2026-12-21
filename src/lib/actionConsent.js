export function investorCanDecide(action = {}) {
  if (action.withdrawalReviewRequired === true || action.investorConsentWithdrawnAt || ["Completed", "Rejected", "Cancelled"].includes(action.status)) return false;
  if (action.requestType === "Portfolio Withdrawal / Redemption" && ["Discussion Required", "Approved"].includes(action.status) && action.investorDecision === "Approved" && !withdrawalApprovalReady(action) && !action.withdrawalPortfolioApplied) return true;
  return ["Requested", "Recommended", "Under Review", "Discussion Required"].includes(action.status) && (action.investorDecision || "Pending Discussion") === "Pending Discussion";
}
export function investorResponseTransition(action = {}, payload = {}) {
  const status = action.status || "Requested";
  const decision = action.investorDecision || "Pending Discussion";
  if (["Completed", "Rejected", "Cancelled"].includes(status)) return {};
  if (payload.requestDiscussion === true) return { discussionRequested: true, ...(decision === "Approved" || ["Approved", "In Progress"].includes(status) ? {} : { status: "Discussion Required" }) };
  if (!investorCanDecide(action)) return {};
  if (!["Approved", "Rejected", "Deferred"].includes(payload.investorDecision)) return {};
  return { investorDecision: payload.investorDecision, status: payload.investorDecision, discussionRequested: false };
}

// Only new structured withdrawals use the explicit review/version gate.
export function withdrawalApprovalReady(action = {}) {
  return action.investorDecision === "Approved" && action.withdrawalReviewRequired !== true && !action.investorConsentWithdrawnAt &&
    (!action.withdrawalPlanVersion || action.approvedWithdrawalPlanVersion === action.withdrawalPlanVersion) &&
    ["Approved", "In Progress"].includes(action.status);
}

// A legacy discussion state can only be recovered by staff when the exact
// approved version and investor-authored consent evidence are present.
export function withdrawalCanStart(action = {}) {
  if (action.withdrawalPortfolioApplied || action.investorConsentWithdrawnAt || action.withdrawalReviewRequired === true || action.investorDecision !== "Approved") return false;
  if (action.status === "Approved") return withdrawalApprovalReady(action);
  return action.status === "Discussion Required" && Number.isInteger(action.withdrawalPlanVersion) && action.withdrawalPlanVersion > 0 && action.approvedWithdrawalPlanVersion === action.withdrawalPlanVersion && Boolean(action.investorApprovedAt && action.investorApprovedByUid);
}
export function withdrawalApprovalBlocker(action = {}) {
  if (action.investorConsentWithdrawnAt || ["Cancelled", "Rejected", "Completed"].includes(action.status)) return "This request is closed or consent was withdrawn.";
  if (action.withdrawalReviewRequired) return "Advisor review and a final investment plan are required before investor approval.";
  if (withdrawalCanStart(action)) return "Investor approval is recorded. Select Start Processing Withdrawal before recording execution.";
  if (action.investorDecision === "Approved") return "An earlier approval is recorded, but the current plan or workflow cannot be verified. Ask the investor to reopen this request and select Reconfirm Approval.";
  return "Awaiting investor approval of the final withdrawal plan.";
}


export const ADMIN_WITHDRAWAL_APPROVAL_METHODS = ["WhatsApp", "Email", "Phone", "Meeting", "Other"];

export function canRecordAdminWithdrawalApproval(actor = {}, action = {}) {
  return ["super_admin", "admin"].includes(actor.role) &&
    (action.requestType || action.recommendationType) === "Portfolio Withdrawal / Redemption" &&
    ["Requested", "Recommended", "Under Review", "Discussion Required", "Deferred", "Approved"].includes(action.status) &&
    !action.withdrawalPortfolioApplied && !action.investorConsentWithdrawnAt &&
    action.withdrawalReviewRequired !== true && Array.isArray(action.withdrawalItems) && action.withdrawalItems.length > 0 &&
    !withdrawalCanStart(action);
}

export function validateAdminWithdrawalApproval(actor, action, payload = {}) {
  if (!canRecordAdminWithdrawalApproval(actor, action)) throw new Error("Admin approval is unavailable for this request. Check permissions, final plan and consent status.");
  const version = Number(action.withdrawalPlanVersion || 0);
  if (!Number.isInteger(version) || version < 0 || payload.withdrawalPlanVersion !== version) throw new Error("The withdrawal plan changed. Refresh and review it before recording consent.");
  const method = payload.approvalMethod;
  const remarks = typeof payload.approvalRemarks === "string" ? payload.approvalRemarks.trim() : "";
  if (!ADMIN_WITHDRAWAL_APPROVAL_METHODS.includes(method) || !remarks || remarks.length > 1000 || payload.consentConfirmed !== true) throw new Error("Select the confirmation method, enter consent evidence and confirm investor authorisation.");
  return { version: version || 1, method, remarks };
}

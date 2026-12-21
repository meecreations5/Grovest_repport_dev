// Pure, fail-closed policy. A role-profile can REMOVE actions, never add actions
// beyond the base identity ceiling. It does not grant access to portfolio data.
export const CRM_ACTIONS = Object.freeze([
  "referrals.create", "referrals.read", "referrals.accept", "referrals.reject",
  "leads.read", "leads.create", "leads.update", "leads.assign",
  "leads.comment", "team.read", "proposals.create", "proposals.read", "proposals.transition", "roles.manage", "roles.preview", "staff.assignProfile"
]);
export const RESTRICTED_ROLES = Object.freeze(["sales", "business_consultant"]);
const SALES_CEILING = ["referrals.create", "referrals.read", "referrals.accept", "referrals.reject", "leads.read", "leads.create", "leads.update", "leads.assign", "leads.comment", "team.read", "proposals.create", "proposals.read", "proposals.transition"];
const CONSULTANT_CEILING = ["referrals.create", "referrals.read", "leads.comment", "proposals.create", "proposals.read", "proposals.transition"];
const BASE = Object.freeze({
  sales: SALES_CEILING,
  business_consultant: CONSULTANT_CEILING,
  advisor: SALES_CEILING,
  admin: CRM_ACTIONS.filter((action) => !["roles.manage", "staff.assignProfile"].includes(action)),
  super_admin: CRM_ACTIONS
});
export const SENSITIVE_DATA_DENIALS = Object.freeze([
  "investor_directory", "bank_details", "pan_aadhaar", "kyc", "portfolio",
  "aum", "insurance_policy_documents", "monthly_reports", "financial_export",
  "bulk_import", "portfolio_reset", "user_admin", "company_revenue"
]);
export function isRestrictedCrmRole(role) { return RESTRICTED_ROLES.includes(role); }
export function crmRoleCeiling(actor = {}) {
  if (!actor || actor.status !== "active") return [];
  const role = actor.role;
  if (!BASE[role]) return [];
  if (role === "advisor" && actor.salesEnabled !== true) return [];
  if (role === "sales" && actor.salesEnabled !== true) return [];
  if (role === "business_consultant") return BASE[role];
  if (["sales", "advisor"].includes(role) && !(actor.salesDesignation === "head")) {
    return BASE[role].filter((action) => !["referrals.accept", "referrals.reject", "leads.assign", "team.read"].includes(action));
  }
  return BASE[role];
}
export function normalizeRestrictedGrants(baseRole, grants = {}) {
  if (!RESTRICTED_ROLES.includes(baseRole) || !grants || typeof grants !== "object" || Array.isArray(grants)) throw new Error("Only restricted identity access profiles are editable.");
  const unknown = Object.keys(grants).filter((action) => !CRM_ACTIONS.includes(action));
  if (unknown.length) throw new Error("Unrecognised CRM capability: " + unknown[0]);
  const ceiling = BASE[baseRole];
  for (const [key,value] of Object.entries(grants)) {
    if (typeof value !== "boolean" || (value && !ceiling.includes(key))) throw new Error("Role profile exceeds the identity's permitted ceiling.");
  }
  return Object.fromEntries(ceiling.map((action) => [action, action.startsWith("proposals.") ? grants[action] === true : grants[action] !== false]));
}
export function effectiveCrmGrants(actor = {}, profile = null) {
  const allowed = crmRoleCeiling(actor);
  if (isRestrictedCrmRole(actor.role) && actor.crmAccessProfileId) {
    if (!profile || profile.active !== true || profile.baseRole !== actor.role || profile.id !== actor.crmAccessProfileId) return [];
    return allowed.filter((action) => action.startsWith("proposals.")
      ? profile.grants?.[action] === true : profile.grants?.[action] !== false);
  }
  return allowed;
}
export function canCrmAction(actor, action, profile = null) {
  return CRM_ACTIONS.includes(action) && effectiveCrmGrants(actor, profile).includes(action);
}
export function maySeeTeamLead(actor = {}, owner = {}) {
  return actor.status === "active" && actor.salesEnabled === true && actor.salesDesignation === "head"
    && owner?.status === "active" && owner?.reportsToUid === actor.uid
    && owner?.uid !== actor.uid && ["sales", "advisor", "admin", "super_admin"].includes(owner?.role);
}
export function maySeeLead(actor = {}, lead = {}, owner = {}, profile = null) {
  if (!canCrmAction(actor,"leads.read", profile)) return false;
  if (["admin", "super_admin"].includes(actor.role)) return true;
  if (lead.salesOwnerUid === actor.uid) return true;
  return lead.salesOwnerUid === owner?.uid && maySeeTeamLead(actor,owner);
}
export function mayCommentOnLead(actor = {}, lead = {}, profile = null, owner = {}) {
  if (!canCrmAction(actor,"leads.comment",profile)) return false;
  if (actor.role === "business_consultant") {
    return Array.isArray(lead.consultantAssignedUids) && lead.consultantAssignedUids.includes(actor.uid);
  }
  return ["super_admin","admin"].includes(actor.role) || lead.salesOwnerUid === actor.uid
    || (lead.salesOwnerUid === owner?.uid && maySeeTeamLead(actor,owner));
}
export function referralReviewDTO(referral = {}) {
  return {
    ...referralStatusDTO(referral),
    fullName: referral.fullName || "", contactNo: referral.contactNo || "",
    email: referral.email || "", notes: referral.notes || "",
    communicationConsent: referral.communicationConsent === true,
    introducedByName: referral.introducedByName || ""
  };
}
export function referralStatusDTO(referral = {}) {
  return {
    id: referral.id, reference: referral.reference || referral.id,
    businessNature: referral.businessNature || "new_requirement", serviceType: referral.serviceType || "other",
    leadType: referral.leadType || "new_prospect", status: referral.status || "pending",
    createdAt: referral.createdAt?.toDate?.().toISOString?.() || referral.createdAt || null,
    updatedAt: referral.updatedAt?.toDate?.().toISOString?.() || referral.updatedAt || null,
    linkedLeadId: referral.linkedLeadId || "",
    businessOutcome: referral.businessOutcome === "verified" ? "verified" : "pending", 
    assignedHeadName: referral.assignedHeadName || "",
    outcome: referral.outcome || ""
  };
}
export function limitedLeadDTO(lead = {}, {includeContact = false} = {}) {
  return {
    id: lead.id, leadCode: lead.leadCode || "", status: lead.status || "NEW",
    leadType: lead.leadType || "new_prospect", businessNature: lead.businessNature || "",
    serviceType: lead.serviceType || "", salesOwnerName: lead.salesOwnerName || "",
    salesOwnerUid: lead.salesOwnerUid || "", followUpDue: lead.followUpDue || "",
    fulfilmentStatus: lead.fulfilmentStatus || "not_started",
    ...(includeContact ? {fullName: lead.fullName || "", contactNo: lead.contactNo || "",email: lead.email || "",nextAction: lead.nextAction || ""} : {})
  };
}

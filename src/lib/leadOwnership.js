// Pure helpers used by the UI and server. Do not infer a relationship-advisor
// transfer from an assignment of an additional business lead.
export function isAdminStaff(actor = {}) {
  return ["admin", "super_admin"].includes(actor?.role);
}

export function isAdvisorOfInvestor(actor = {}, investor = {}) {
  return Boolean(actor?.uid && [investor?.assignedAdvisorUid, investor?.advisorUid].includes(actor.uid));
}

export function canLinkExistingInvestor(actor = {}, investor = {}) {
  return investor?.isDeleted !== true
    && investor?.status !== "inactive"
    && !["disabled", "deleted"].includes(investor?.lifecycleStatus)
    && (isAdminStaff(actor) || ((actor.role === "advisor" || actor.advisorProfileEnabled === true) && isAdvisorOfInvestor(actor, investor)));
}

export function salesMemberEligible(user = {}) {
  return user?.status === "active"
    && ["super_admin", "admin", "advisor", "sales"].includes(user?.role)
    && (user.salesEnabled === true || user.advisorProfileEnabled === true || user.role === "advisor");
}

export function canAssignSalesOwner(actor = {}, owner = {}) {
  if (!salesMemberEligible(owner)) return false;
  if (isAdminStaff(actor)) return true;
  if (actor?.uid === owner?.uid) return true;
  return actor?.salesEnabled === true
    && actor?.salesDesignation === "head"
    && owner?.reportsToUid === actor?.uid;
}

export function canViewLead(actor = {}, lead = {}) {
  if (isAdminStaff(actor)) return true;
  if (lead?.assignedAdvisorUid === actor?.uid) return true;
  if (actor?.salesEnabled === true && lead?.salesOwnerUid === actor?.uid) return true;
  return false;
}

export function canViewSalesTeamLead(actor = {}, lead = {}, owner = {}) {
  return canViewLead(actor, lead) || Boolean(
    actor?.salesEnabled === true
    && actor?.salesDesignation === "head"
    && owner?.uid === lead?.salesOwnerUid
    && owner?.reportsToUid === actor.uid
  );
}

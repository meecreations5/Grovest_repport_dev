import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canAssignSalesOwner,
  canLinkExistingInvestor,
  canViewLead,
  canViewSalesTeamLead,
  isAdvisorOfInvestor,
  salesMemberEligible
} from "../../src/lib/leadOwnership.js";
import { isLeadBusinessVerified, isLeadConvertedSafely, leadTypeOf } from "../../src/lib/constants/lead.js";

const head = { uid: "head", role: "advisor", status: "active", salesEnabled: true, salesDesignation: "head" };
const exec = { uid: "exec", role: "advisor", status: "active", salesEnabled: true, salesDesignation: "executive", reportsToUid: "head" };
const outsider = { uid: "other", role: "advisor", status: "active", salesEnabled: true, reportsToUid: "different" };
const investor = { id: "investor-A", fullName: "Test Investor", assignedAdvisorUid: "head", status: "active" };
const lead = { leadType: "existing_investor", linkedInvestorId: "investor-A", assignedAdvisorUid: "head", salesOwnerUid: "exec" };

let cases = 0;
function verify(label, condition) { assert.ok(condition, label); cases++; }
verify("Historic leads default to new prospects", leadTypeOf({ leadSource: "Existing Client" }) === "new_prospect");
verify("Existing Investor lead is classified separately", leadTypeOf(lead) === "existing_investor");
verify("Unverified lead cannot convert", !isLeadConvertedSafely(lead));
verify("Pending lead cannot convert", !isLeadConvertedSafely({ ...lead, fulfilmentStatus: "pending", fulfilmentReferenceId: "p1" }));
verify("Verified but no timestamp cannot convert", !isLeadConvertedSafely({ ...lead, fulfilmentStatus: "verified", fulfilmentReferenceId: "p1" }));
verify("Verified but no policy cannot convert", !isLeadBusinessVerified({ ...lead, fulfilmentStatus: "verified", verifiedAt: "now" }));
verify("Verified existing investor can convert", isLeadConvertedSafely({ ...lead, fulfilmentStatus: "verified", fulfilmentReferenceId: "p1", verifiedAt: "now" }));
verify("Legacy converted prospect remains converted", isLeadConvertedSafely({ convertedInvestorId: "i1" }));
verify("Investor advisor lookup", isAdvisorOfInvestor(head, investor));
verify("Head can link own active investor", canLinkExistingInvestor(head, investor));
verify("Executive cannot link head-only investor", !canLinkExistingInvestor(exec, investor));
verify("Inactive investor not linkable", !canLinkExistingInvestor(head, { ...investor, status: "inactive" }));
verify("Deleted investor not linkable", !canLinkExistingInvestor(head, { ...investor, isDeleted: true }));
verify("Disabled investor not linkable", !canLinkExistingInvestor(head, { ...investor, lifecycleStatus: "deleted" }));
verify("Admin can link active investor", canLinkExistingInvestor({ role: "admin", uid: "admin" }, investor));
verify("Head may assign self", canAssignSalesOwner(head, head));
verify("Head may assign direct report", canAssignSalesOwner(head, exec));
verify("Head cannot assign unrelated employee", !canAssignSalesOwner(head, outsider));
verify("Executive cannot assign Head", !canAssignSalesOwner(exec, head));
verify("Inactive employee cannot be assigned", !salesMemberEligible({ ...exec, status: "inactive" }));
verify("Sales Owner can view own lead", canViewLead(exec, lead));
verify("Relationship Advisor can view linked lead", canViewLead(head, lead));
verify("Outside advisor cannot view linked lead", !canViewLead(outsider, lead));
verify("Head can view direct report lead", canViewSalesTeamLead(head, lead, exec));
verify("Unrelated employee cannot view team lead", !canViewSalesTeamLead(outsider, lead, exec));
verify("Manager cannot view another head's report", !canViewSalesTeamLead({ ...head, uid: "head2" }, lead, exec));

const source = (file) => readFileSync(file, "utf8");
const assessment = source("src/services/assessmentService.js");
verify("Existing investor cannot invoke first-time conversion", assessment.includes('if (latestLead.leadType === "existing_investor" || latestLead.linkedInvestorId)'));
const verifyRoute = source("src/app/api/crm/leads/[leadId]/verify/route.js");
verify("Insurance claim idempotency stored in transaction", verifyRoute.includes('collection("crmInsuranceBusinessClaims")') && verifyRoute.includes("txn.get(businessClaimRef)") && verifyRoute.includes("txn.set(businessClaimRef"));
verify("Verification checks policy investor identity", verifyRoute.includes("policy.investorId !== lead.linkedInvestorId"));
verify("Verification disallows unsupported business types", verifyRoute.includes('lead.serviceType !== "Insurance Planning"'));
const assignRoute = source("src/app/api/crm/leads/[leadId]/assign/route.js");
verify("Reassignment changes only Sales Owner", assignRoute.includes("salesOwnerUid: ownerUid") && !/transaction\.update\(leadRef,[\s\S]{0,200}assignedAdvisorUid:/.test(assignRoute));
const rules = source("firestore.rules");
verify("Staff cannot rewrite business confirmation fields", rules.includes("preservesSalesBusinessControls()") && rules.includes("'fulfilmentStatus', 'fulfilmentReferenceId'"));
verify("Staff cannot assign existing-investor identity from client", rules.includes("request.resource.data.get('leadType', 'new_prospect') == 'new_prospect'"));
verify("Staff invitation sales permission cannot be self-escalated", rules.includes("request.resource.data.get('salesEnabled', false) == invitationForCurrentEmail().data.get('salesEnabled', false)"));
verify("Manager scope checked against reporter UID", rules.includes("get('reportsToUid', '') == request.auth.uid"));
verify("Admin client writes cannot bypass existing-investor verification", rules.includes("resource.data.get('leadType', 'new_prospect') == 'new_prospect'")
  && rules.includes("|| (preservesSalesBusinessControls()")
  && rules.includes("&& protectsVerifiedBusiness()")
  && rules.includes("&& validLeadStatusTransition(leadId)"));
const monthlyPaths = ["src/services/reportService.js", "src/lib/portfolioPeriodCoverage.js", "src/services/portfolioService.js"];
verify("Report and portfolio services remain present", monthlyPaths.every((file) => source(file).length > 200));
console.log(`GrowVest CRM existing-investor safeguards: ${cases}/${cases} offline assertions passed`);

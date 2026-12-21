import { isConfirmedInvestmentActivity } from "../portfolioPeriodCoverage.js";
import {
  DEFAULT_REPORT_TEMPLATE_ID,
  LOCKED_REPORT_VISUAL_VERSION,
  createReportTemplateSnapshot,
  getSystemReportTemplate
} from "@/lib/constants/reportTemplates";
import { businessDateKey, businessDateParts } from "@/lib/utils/date";
import { previousCompletedMonthPeriod } from "@/lib/reportPeriodRules";
import {
  resolveHoldingChangeVerification,
  resolveReconciliationVerification
} from "@/lib/reportVerification";
import {
  GENERAL_WEALTH_BUCKET_ID,
  GENERAL_WEALTH_BUCKET_NAME,
  defaultWealthPercentage,
  derivePortfolioGoalProgress,
  findPortfolioGoalMatch,
  normalisePortfolioGoalAllocations,
  portfolioBucketLabel,
  specificGoalAllocations
} from "@/lib/portfolioGoalAllocation";

export const REPORT_TYPE = {
  OPENING: "opening",
  MONTHLY: "monthly"
};

export const REPORT_TYPE_OPTIONS = [
  { value: REPORT_TYPE.OPENING, label: "Opening Wealth Review" },
  { value: REPORT_TYPE.MONTHLY, label: "Monthly Wealth Review" }
];

export const REPORT_STATUS = {
  DRAFT: "draft",
  COMPLETED: "completed",
  LOCKED: "locked"
};

export const REPORT_STATUS_OPTIONS = [
  { value: REPORT_STATUS.DRAFT, label: "Draft" },
  { value: REPORT_STATUS.COMPLETED, label: "Completed" },
  { value: REPORT_STATUS.LOCKED, label: "Locked" }
];

export const MONTH_OPTIONS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
].map((label, index) => ({ value: index + 1, label }));

export const ASSET_CLASS_OPTIONS = [
  "Equity",
  "Debt",
  "Liquid",
  "Cash",
  "Insurance",
  "Trading",
  "Gold",
  "Real Estate",
  "Other"
];

export const ASSET_CLASS_COLORS = {
  Equity: "#2557D6",
  Debt: "#737D8C",
  Liquid: "#20B8CD",
  Cash: "#F5B700",
  Insurance: "#D5DAE4",
  Trading: "#EF4444",
  Gold: "#D99A00",
  "Real Estate": "#7C3AED",
  Other: "#64748B"
};

export const GOAL_STATUS_OPTIONS = [
  "Not Started",
  "Planning",
  "SIP Running",
  "On Track",
  "Review Needed",
  "Paused",
  "Completed"
];

export const ACTION_STATUS_OPTIONS = ["Requested", "Recommended", "Under Review", "Discussion Required", "Approved", "In Progress", "Completed", "Deferred", "Rejected", "Pending", "Cancelled"];
export const INVESTOR_DECISION_OPTIONS = ["Pending Discussion", "Approved", "Rejected", "Deferred", "Not Required"];
export const RECOMMENDATION_TYPE_OPTIONS = ["Portfolio Review", "SIP", "Lump Sum", "Top-up", "Rebalance", "Switch", "Redemption", "Stock Delivery", "Goal Allocation", "Loan Repayment", "Loan Prepayment", "Emergency Fund", "Insurance", "Surplus Allocation", "Trading Profit Allocation", "Tax Planning", "Discuss Investment", "Increase SIP", "Start Lump Sum Investment", "Redemption Discussion", "Switch Fund Discussion", "Goal / Bucket List Change", "Loan Prepayment Discussion", "Insurance Review", "Portfolio Rebalancing", "Document Required", "Schedule Review Meeting", "Monthly Report Discussion", "Other / Custom", "Other"];
export const ACTION_OWNER_OPTIONS = ["Investor", "Advisor", "GrowVest", "Joint"];
export const ACTION_PRIORITY_OPTIONS = ["High", "Medium", "Planned", "Future", "Low"];
export const HIGHLIGHT_TYPE_OPTIONS = [
  { value: "success", label: "Positive progress" },
  { value: "info", label: "Goal milestone" },
  { value: "warning", label: "Opportunity / review" },
  { value: "danger", label: "Priority attention" }
];

export const DEFAULT_REPORT_DISCLAIMER =
  "This report is prepared exclusively for the named investor and is confidential. It is intended as a portfolio communication and should not be treated as a solicitation or guarantee of future performance. Past performance is not indicative of future results.";

export function getMonthLabel(month) {
  return MONTH_OPTIONS.find((item) => item.value === Number(month))?.label || "";
}

export function getReportMonthKey(year, month) {
  return `${Number(year)}-${String(Number(month)).padStart(2, "0")}`;
}

export function getCanonicalReportId(investorId, reportType, reportMonthKey, statementDate = "") {
  const safeInvestorId = String(investorId || "").trim();
  // One canonical opening document per investor. The dated baseline remains in
  // statementDate/reportCode/storage metadata rather than the Firestore key.
  if (reportType === REPORT_TYPE.OPENING) return `${safeInvestorId}_opening`;
  return `${safeInvestorId}_${reportMonthKey}`;
}

export function getDefaultReportPeriod(referenceDate = new Date()) {
  const reference = businessDateParts(referenceDate);
  return previousCompletedMonthPeriod(reference.year, reference.month);
}

export function getCurrentReportPeriod(referenceDate = new Date()) {
  const reference = businessDateParts(referenceDate);
  return { month: reference.month, year: reference.year, statementDate: businessDateKey(referenceDate) };
}

export function getReportTypeLabel(reportType = REPORT_TYPE.MONTHLY) {
  return reportType === REPORT_TYPE.OPENING ? "Opening Wealth Review" : "Monthly Wealth Review";
}

export function getReportDisplayTitle(reportType, month, year) {
  if (reportType === REPORT_TYPE.OPENING) return "GrowVest Opening Wealth Review";
  return `GrowVest Monthly Wealth Review - ${getMonthLabel(month)} ${year}`;
}

export function getReportCode({ reportType = REPORT_TYPE.MONTHLY, statementDate = "", reportYear = 0, reportMonth = 0, clientCode = "", fallbackToken = "INVESTOR" } = {}) {
  const token = String(clientCode || fallbackToken || "INVESTOR")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "INVESTOR";
  if (reportType === REPORT_TYPE.OPENING) {
    const dateToken = String(statementDate || "").replace(/[^0-9]/g, "").slice(0, 8);
    return `GV-OWR-${dateToken || "OPENING"}-${token}`;
  }
  return `GV-MWR-${Number(reportYear || 0)}-${String(Number(reportMonth || 0)).padStart(2, "0")}-${token}`;
}

export function getReportVersionId(reportId, version = 1) {
  return `${String(reportId || "report")}_v${String(Math.max(1, Number(version || 1))).padStart(3, "0")}`;
}

export function getReportVersionLabel(version = 1) {
  return `Version ${Math.max(1, Number(version || 1))}`;
}

export function getReportPeriodEndDate(year, month) {
  const end = new Date(Date.UTC(Number(year), Number(month), 0));
  return `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, "0")}-${String(end.getUTCDate()).padStart(2, "0")}`;
}

export function getReportPeriodCutoffDate(year, month, referenceDate = new Date()) {
  const periodEnd = getReportPeriodEndDate(year, month);
  const today = businessDateKey(referenceDate);
  return periodEnd > today ? today : periodEnd;
}

export function calculatePercentage(value, total) {
  const numerator = Number(value || 0);
  const denominator = Number(total || 0);
  if (denominator <= 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}


export const PORTFOLIO_REPORT_FRESH_DAYS = 7;
export const PORTFOLIO_REPORT_BLOCK_DAYS = 31;

function dateAgeDays(referenceDate, value) {
  if (!referenceDate || !value) return null;
  const reference = Date.parse(`${String(referenceDate).slice(0, 10)}T00:00:00Z`);
  const source = Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(reference) || Number.isNaN(source)) return null;
  return Math.max(0, Math.floor((reference - source) / 86400000));
}

function verificationCheck(id, label, status, detail, extra = {}) {
  return { id, label, status, detail, ...extra };
}

export function buildPortfolioReportVerification(portfolioSource, asOfDate, { reportType = REPORT_TYPE.MONTHLY } = {}) {
  const snapshot = portfolioSource?.snapshot || null;
  const positions = Array.isArray(portfolioSource?.positions) ? portfolioSource.positions : [];
  const openingSnapshot = portfolioSource?.openingSnapshot || null;
  const openingPositions = Array.isArray(portfolioSource?.openingPositions) ? portfolioSource.openingPositions : [];
  const transactions = Array.isArray(portfolioSource?.transactions) ? portfolioSource.transactions : [];
  const referenceDate = asOfDate || portfolioSource?.asOfDate || snapshot?.snapshotDate || "";

  if (!snapshot) {
    return {
      required: true,
      status: "blocked",
      asOfDate: referenceDate,
      snapshotId: "",
      snapshotDate: "",
      openingSnapshotId: "",
      openingSnapshotDate: "",
      checks: [verificationCheck("verified_snapshot", "Verified portfolio snapshot", "block", "No verified Portfolio Master snapshot exists on or before the report date.")],
      sourceFreshness: [],
      counts: { holdings: 0, transactions: 0, newHoldings: 0, exitedHoldings: 0, assignedHoldings: 0, generalWealthHoldings: 0 },
      holdingChangeComparisonApplicable: false,
      acknowledged: false,
      acknowledgedAt: null,
      acknowledgedByUid: "",
      acknowledgedByName: ""
    };
  }

  if (portfolioSource?.simplePortfolioReport && reportType === REPORT_TYPE.MONTHLY) {
    return { required: true, status: "ready", asOfDate: referenceDate, snapshotId: snapshot.id,
      snapshotDate: snapshot.snapshotDate, openingSnapshotId: openingSnapshot?.id || "", openingSnapshotDate: openingSnapshot?.snapshotDate || "",
      checks: [verificationCheck("portfolio_data", "Portfolio data", "pass", `Saved portfolio dated ${snapshot.snapshotDate}; underlying NAV dates remain as recorded.`)],
      sourceFreshness: snapshot.sourceFreshness || [], counts: { holdings: positions.length, transactions: transactions.length }, acknowledged: false };
  }
  const checks = [];
  const snapshotAgeDays = dateAgeDays(referenceDate, snapshot.snapshotDate);
  const snapshotCapturedDate = snapshot.capturedSnapshotDate || snapshot.snapshotDate || "";
  const postCutoffCapture = Boolean(snapshot.capturedSnapshotDate && snapshot.capturedSnapshotDate !== snapshot.snapshotDate);
  let snapshotStatus = "pass";
  if (snapshotAgeDays === null) snapshotStatus = "warn";
  else if (snapshotAgeDays > PORTFOLIO_REPORT_BLOCK_DAYS) snapshotStatus = "block";
  else if (snapshotAgeDays > PORTFOLIO_REPORT_FRESH_DAYS) snapshotStatus = "warn";
  checks.push(verificationCheck(
    "verified_snapshot",
    "Verified portfolio snapshot",
    snapshotStatus,
    snapshot.reportSnapshotMode === "manual_period_closing"
      ? `Reporting-period closing confirmed from the frozen capture on ${snapshotCapturedDate}; this is not an inferred NAV date.`
      : postCutoffCapture
      ? `Verified source values effective ${snapshot.snapshotDate || referenceDate} were captured on ${snapshotCapturedDate} within the month-end reporting grace window.`
      : snapshotAgeDays === null
        ? `Snapshot ${snapshot.snapshotDate || "date unavailable"} is verified; freshness could not be calculated.`
        : `Verified snapshot dated ${snapshot.snapshotDate}${snapshotAgeDays ? ` (${snapshotAgeDays} day${snapshotAgeDays === 1 ? "" : "s"} before report date)` : " (report-date snapshot)"}.`
  ));

  const sourceFreshness = (snapshot.sourceFreshness || []).map((item) => {
    const valuationDate = item.valuationDate || "";
    const ageDays = dateAgeDays(referenceDate, valuationDate);
    const status = snapshot.reportSnapshotMode === "manual_period_closing" && snapshot.monthEndApprovalStatus === "approved" && (snapshot.manualReportingEvidence?.policyScope === "global" || item.source === "manual") ? "pass" : ageDays === null
      ? "warn"
      : ageDays > PORTFOLIO_REPORT_BLOCK_DAYS
        ? "block"
        : ageDays > PORTFOLIO_REPORT_FRESH_DAYS
          ? "warn"
          : "pass";
    return { ...item, valuationDate, ageDays, status };
  });
  const sourceHasBlock = sourceFreshness.some((item) => item.status === "block");
  const sourceHasWarning = sourceFreshness.some((item) => item.status === "warn");
  checks.push(verificationCheck(
    "source_freshness",
    "Portfolio source freshness",
    sourceHasBlock ? "block" : sourceHasWarning || !sourceFreshness.length ? "warn" : "pass",
    sourceFreshness.length
      ? `${sourceFreshness.length} portfolio source${sourceFreshness.length === 1 ? "" : "s"} checked against the report date.`
      : "No source freshness metadata is available for this snapshot."
  ));

  const reconciliation = snapshot.intelligence || null;
  const reconciliationVerification = resolveReconciliationVerification(reconciliation, snapshot.reconciliationStatus || "verified");
  const reviewName = reportType === REPORT_TYPE.OPENING ? "Opening Wealth Review" : "Monthly Wealth Review";
  checks.push(verificationCheck(
    "portfolio_reconciliation",
    "Portfolio reconciliation",
    reconciliationVerification.status,
    reconciliationVerification.status === "pass"
      ? "Latest verified snapshot reconciles without operational exceptions."
      : `${reconciliationVerification.issues.length} reconciliation issue${reconciliationVerification.issues.length === 1 ? "" : "s"} detected. ${reconciliationVerification.blockingIssueCount ? `${reconciliationVerification.blockingIssueCount} must be corrected` : "Review the items below"} before completing the ${reviewName}.`,
    {
      issues: reconciliationVerification.issues,
      blockingIssueCount: reconciliationVerification.blockingIssueCount,
      warningIssueCount: reconciliationVerification.warningIssueCount
    }
  ));

  checks.push(verificationCheck(
    "opening_snapshot",
    reportType === REPORT_TYPE.OPENING ? "Opening baseline" : "Opening portfolio snapshot",
    reportType === REPORT_TYPE.OPENING || openingSnapshot || portfolioSource?.firstMonthlyReview === true || snapshot.manualReportingEvidence?.policyScope === "global" ? "pass" : "block",
    reportType === REPORT_TYPE.OPENING
      ? `This verified snapshot establishes the investor's opening GrowVest baseline as of ${snapshot.snapshotDate || referenceDate}. No prior-period performance is inferred.`
      : openingSnapshot
        ? `Opening reference ${openingSnapshot.snapshotDate} is available for monthly movement calculations.`
        : portfolioSource?.firstMonthlyReview === true || snapshot.manualReportingEvidence?.policyScope === "global" ? "Verified opening balance and monthly comparative performance are unavailable; no historical report is required." : "Monthly investment gain cannot be verified without an opening baseline. A verified opening financial snapshot is needed to calculate monthly performance; an earlier published report is not required."
  ));

  const holdingChangeVerification = resolveHoldingChangeVerification({
    isOpening: reportType === REPORT_TYPE.OPENING,
    positions,
    openingSnapshot,
    openingPositions
  });
  const { newHoldings, exitedHoldings } = holdingChangeVerification;
  const holdingChangeComparisonApplicable = holdingChangeVerification.comparisonApplicable;
  checks.push(verificationCheck(
    "holding_changes",
    holdingChangeVerification.label,
    holdingChangeVerification.status,
    holdingChangeVerification.detail
  ));

  let assignedHoldings = 0;
  let generalWealthHoldings = 0;
  let invalidGoalAllocationCount = 0;
  positions.forEach((position) => {
    const rawAllocations = Array.isArray(position.goalAllocations) ? position.goalAllocations : [];
    const rawPercentage = rawAllocations.reduce((sum, item) => sum + Math.max(0, Number(item?.percentage || 0)), 0);
    if (rawPercentage > 100.01) invalidGoalAllocationCount += 1;
    if (specificGoalAllocations(rawAllocations).length) assignedHoldings += 1;
    if (defaultWealthPercentage(rawAllocations) > 0.0001) generalWealthHoldings += 1;
  });
  checks.push(verificationCheck(
    "goal_mapping",
    "Goal / General Wealth allocation",
    invalidGoalAllocationCount ? "block" : "pass",
    invalidGoalAllocationCount
      ? `${invalidGoalAllocationCount} holding${invalidGoalAllocationCount === 1 ? " has" : "s have"} goal allocation above 100%.`
      : `${assignedHoldings} holding${assignedHoldings === 1 ? " has" : "s have"} a specific Bucket List link; ${generalWealthHoldings} holding${generalWealthHoldings === 1 ? " has" : "s have"} some or all value in General Wealth (Default).`
  ));

  // Never silently equate unexplained Manual PMS cash with investment gain.
  // Only positively identified investor contributions and withdrawals feed
  // monthly net flows; ambiguous ledger rows require focused staff review.
  const unknownPmsMovements = transactions.filter((item) => (
    item.manualPortfolioCashFlow === true || item.manualPortfolioTrade === true
  ) && ["review", "internal_or_withdrawal_review"].includes(String(item.cashFlowType || "").toLowerCase())
    && Math.abs(Number(item.amount || item.netAmount || 0)) > 0);
  checks.push(verificationCheck(
    "manual_pms_cash_classification",
    "Manual PMS cash-movement classification",
    unknownPmsMovements.length ? "block" : "pass",
    unknownPmsMovements.length
      ? `${unknownPmsMovements.length} dated Manual PMS movement${unknownPmsMovements.length === 1 ? " has" : "s have"} an unknown external/internal cash-flow type. Confirm the underlying entry without inventing fresh capital, withdrawals or market performance.`
      : "Manual PMS cash movements have explicit external/internal classifications (or none occurred)."
  ));

  checks.push(verificationCheck(
    "cash_flows",
    reportType === REPORT_TYPE.OPENING ? "Opening-period investment transactions" : "Monthly investment transactions",
    "pass",
    reportType === REPORT_TYPE.OPENING
      ? `${transactions.length} transaction${transactions.length === 1 ? "" : "s"} found in the opening report period. They are retained as portfolio activity and are not used to infer a prior-period return.`
      : `${transactions.length} transaction${transactions.length === 1 ? "" : "s"} found between the month start and report date. Fresh investment and withdrawals are kept separate from investment movement.`
  ));

  const hasBlock = checks.some((item) => item.status === "block");
  const hasWarning = checks.some((item) => item.status === "warn");
  const status = hasBlock ? "blocked" : hasWarning ? "review_required" : "ready";

  return {
    required: true,
    status,
    asOfDate: referenceDate,
    snapshotId: snapshot.id || "",
    snapshotDate: snapshot.snapshotDate || "",
    snapshotCapturedDate,
    snapshotAgeDays,
    openingSnapshotId: openingSnapshot?.id || "",
    openingSnapshotDate: openingSnapshot?.snapshotDate || "",
    checks,
    sourceFreshness,
    counts: {
      holdings: positions.length,
      transactions: transactions.length,
      newHoldings: newHoldings.length,
      exitedHoldings: exitedHoldings.length,
      assignedHoldings,
      generalWealthHoldings
    },
    holdingChangeComparisonApplicable,
    acknowledged: status === "ready",
    acknowledgedAt: status === "ready" ? new Date().toISOString() : null,
    acknowledgedByUid: "",
    acknowledgedByName: ""
  };
}

export function createEmptyHolding(index = 0) {
  const assetClass = ASSET_CLASS_OPTIONS[index] || "Other";
  return {
    id: `holding-${Date.now()}-${index}`,
    assetClass,
    currentValue: 0,
    percentage: 0,
    color: ASSET_CLASS_COLORS[assetClass] || ASSET_CLASS_COLORS.Other
  };
}

export function createEmptyAllocation(index = 0) {
  const assetClass = ASSET_CLASS_OPTIONS[index] || "Other";
  return {
    id: `allocation-${Date.now()}-${index}`,
    assetClass,
    currentValue: 0,
    monthlySip: 0,
    currentPercentage: 0,
    targetPercentage: 0,
    variance: 0
  };
}

export function createEmptyFund(index = 0) {
  return {
    id: `fund-${Date.now()}-${index}`,
    instrumentName: "",
    assetClass: "Equity",
    goalId: "",
    goalName: "",
    monthlySip: 0,
    currentValue: 0,
    type: "Fixed",
    notes: ""
  };
}

export function createEmptyAction(index = 0) {
  return {
    id: `action-${Date.now()}-${index}`,
    title: "",
    description: "",
    recommendationType: "Portfolio Review",
    investorDecision: "Pending Discussion",
    relatedGoalId: "",
    relatedInvestmentId: "",
    sourceActionId: "",
    sourceReportId: "",
    sourceReportMonthKey: "",
    owner: "Advisor",
    priority: "Planned",
    dueDate: "",
    completionDate: "",
    status: "Recommended"
  };
}

export function createEmptyHighlight(index = 0) {
  return {
    id: `highlight-${Date.now()}-${index}`,
    type: index === 0 ? "success" : index === 1 ? "info" : index === 2 ? "warning" : "danger",
    title: "",
    description: ""
  };
}

export function createReportFromInvestor(investor, month = null, year = null, { reportType = REPORT_TYPE.MONTHLY, statementDate = "" } = {}) {
  const today = businessDateParts();
  month = Number(month || today.month);
  year = Number(year || today.year);
  reportType = reportType === REPORT_TYPE.OPENING ? REPORT_TYPE.OPENING : REPORT_TYPE.MONTHLY;
  const effectiveStatementDate = statementDate || (reportType === REPORT_TYPE.OPENING ? businessDateKey() : getReportPeriodCutoffDate(year, month));
  const goals = (investor?.bucketList?.length ? investor.bucketList : investor?.goals || []).map((goal, index) => ({
    goalId: goal.id || `goal-${index + 1}`,
    name: goal.name || "",
    category: goal.category || "",
    type: goal.type || "Flexible",
    targetAmount: Number(goal.targetAmount || 0),
    currentAmount: Number(goal.currentAmount || 0),
    monthlySip: Number(goal.monthlyContribution || 0),
    targetYear: goal.targetYear || null,
    status: goal.status || "Planning",
    progress: calculatePercentage(goal.currentAmount, goal.targetAmount),
    isPrimary: Boolean(goal.isPrimary)
  }));

  // Portfolio values and holdings are intentionally not seeded from legacy
  // investor profile investments. Monthly reports must use a verified
  // Portfolio Master snapshot (or an explicit import flow) as their current
  // portfolio source so a Full Portfolio Reset cannot be revived by stale
  // profile/report data.
  const funds = [];

  const totalCorpus = funds.reduce((sum, item) => sum + Number(item.currentValue || 0), 0);
  const lifetimeTarget = goals.reduce((sum, item) => sum + Number(item.targetAmount || 0), 0);
  const monthlySip = funds.reduce((sum, item) => sum + Number(item.monthlySip || 0), 0);
  const grouped = funds.reduce((map, item) => {
    const current = map.get(item.assetClass) || { currentValue: 0, monthlySip: 0 };
    current.currentValue += Number(item.currentValue || 0);
    current.monthlySip += Number(item.monthlySip || 0);
    map.set(item.assetClass, current);
    return map;
  }, new Map());
  const holdings = [...grouped.entries()].map(([assetClass, values], index) => ({
    id: `holding-${index + 1}`,
    assetClass,
    currentValue: values.currentValue,
    percentage: calculatePercentage(values.currentValue, totalCorpus),
    color: ASSET_CLASS_COLORS[assetClass] || ASSET_CLASS_COLORS.Other
  }));
  const allocation = [...grouped.entries()].map(([assetClass, values], index) => ({
    id: `allocation-${index + 1}`,
    assetClass,
    currentValue: values.currentValue,
    monthlySip: values.monthlySip,
    currentPercentage: calculatePercentage(values.currentValue, totalCorpus),
    targetPercentage: 0,
    variance: calculatePercentage(values.currentValue, totalCorpus)
  }));

  return {
    investorId: investor?.id || "",
    investorName: investor?.fullName || "",
    clientCode: investor?.clientCode || "",
    investorEmail: investor?.email || "",
    investorContactNo: investor?.contactNo || "",
    investorPortalUid: investor?.portalUid || null,
    advisorUid: investor?.assignedAdvisorUid || investor?.advisorUid || "",
    assignedAdvisorUid: investor?.assignedAdvisorUid || investor?.advisorUid || "",
    advisorName: investor?.assignedAdvisorName || investor?.advisorName || "",
    advisorEmail: investor?.assignedAdvisorEmail || investor?.advisorEmail || "",
    advisorPhone: investor?.assignedAdvisorPhone || investor?.advisorPhone || "",
    advisorDesignation: investor?.assignedAdvisorDesignation || "Relationship Manager",
    journeyDurationMonths: Number(investor?.journeyDurationMonths || 0),
    reportMonth: Number(month),
    reportYear: Number(year),
    reportMonthKey: getReportMonthKey(year, month),
    reportType,
    reportTypeLabel: getReportTypeLabel(reportType),
    statementDate: effectiveStatementDate,
    openingBaseline: reportType === REPORT_TYPE.OPENING ? { asOfDate: effectiveStatementDate, sourceSnapshotId: "" } : null,
    reportingPeriod: {
      monthKey: getReportMonthKey(year, month),
      startDate: reportType === REPORT_TYPE.OPENING ? effectiveStatementDate : `${year}-${String(month).padStart(2, "0")}-01`,
      endDate: reportType === REPORT_TYPE.OPENING ? effectiveStatementDate : getReportPeriodEndDate(year, month),
      portfolioCutoffDate: effectiveStatementDate
    },
    monthlyChanges: [],
    profileActions: [],
    title: getReportDisplayTitle(reportType, month, year),
    status: REPORT_STATUS.DRAFT,
    investorVisible: false,
    visualDesignVersion: LOCKED_REPORT_VISUAL_VERSION,
    portfolioVerification: {
      required: true,
      status: "pending",
      asOfDate: "",
      snapshotId: "",
      snapshotDate: "",
      openingSnapshotId: "",
      openingSnapshotDate: "",
      checks: [],
      sourceFreshness: [],
      counts: { holdings: 0, transactions: 0, newHoldings: 0, exitedHoldings: 0, assignedHoldings: 0, generalWealthHoldings: 0 },
      holdingChangeComparisonApplicable: false,
      acknowledged: false,
      acknowledgedAt: null,
      acknowledgedByUid: "",
      acknowledgedByName: ""
    },
    templateId: DEFAULT_REPORT_TEMPLATE_ID,
    templateVersion: Number(getSystemReportTemplate(DEFAULT_REPORT_TEMPLATE_ID)?.version || 1),
    templateSnapshot: createReportTemplateSnapshot(getSystemReportTemplate(DEFAULT_REPORT_TEMPLATE_ID)),
    summary: {
      totalCorpus,
      lifetimeTarget,
      overallProgress: calculatePercentage(totalCorpus, lifetimeTarget),
      monthlySip,
      openingValue: 0,
      newMoneyAdded: 0,
      totalWithdrawals: 0,
      investmentGain: 0
    },
    holdings,
    protectionSnapshot: {
      asOfDate: getReportPeriodCutoffDate(year, month),
      generatedAt: null,
      summary: { activePolicyCount: 0, totalPolicyCount: 0, lifeCover: 0, healthCover: 0, vehiclePolicyCount: 0, homePolicyCount: 0, policiesExpiringWithin30Days: 0, premiumsDueWithin30Days: 0, nextDue: null, upcomingDueItems: [], overdueDueItems: [] },
      policies: []
    },
    financialPlan: {
      monthlySurplus: Number(investor?.personalProfile?.monthlySurplus || 0),
      surplusMode: investor?.personalProfile?.monthlySurplusMode || "fixed",
      surplusPercentage: Number(investor?.personalProfile?.monthlySurplusPercentage || 0),
      surplusAllocations: (investor?.surplusAllocations || []).map((item, index) => ({
        id: item.id || `surplus-${index + 1}`,
        category: item.category || "",
        mode: item.mode || "fixed",
        fixedAmount: Number(item.fixedAmount || 0),
        percentage: Number(item.percentage || 0),
        calculatedAmount: Number(item.calculatedAmount || (item.mode === "percentage" ? Number(investor?.personalProfile?.monthlySurplus || 0) * Number(item.percentage || 0) / 100 : item.fixedAmount || 0)),
        notes: item.notes || ""
      })),
      loans: (investor?.liabilities || []).map((item, index) => ({
        id: item.id || `loan-${index + 1}`,
        type: item.type || "Other",
        lender: item.lender || "",
        originalLoanAmount: Number(item.originalLoanAmount || 0),
        outstandingAmount: Number(item.outstandingAmount || 0),
        emiAmount: Number(item.emiAmount || 0),
        interestRate: Number(item.interestRate || 0),
        remainingTenure: item.remainingTenure || "",
        extraRepayment: Number(item.extraRepayment || 0),
        targetClosureDate: item.targetClosureDate || "",
        notes: item.notes || ""
      }))
    },
    advisorNote: { content: "", highlight: "" },
    advisorInsights: {
      narrative: "",
      progressHighlight: { title: "", description: "" },
      priorityAttention: { title: "", description: "" },
      portfolioOpportunity: { title: "", description: "" }
    },
    commentarySources: [],
    monthlyHighlights: [],
    portfolioHealth: {
      observation: "",
      growthAssetClasses: ["Equity", "Trading", "Real Estate"],
      stableAssetClasses: ["Debt", "Liquid", "Cash", "Insurance", "Gold"]
    },
    goals,
    allocation,
    funds,
    nextSteps: [],
    nextReview: { date: "", note: "", mode: "" },
    disclaimer: DEFAULT_REPORT_DISCLAIMER
  };
}
function reportPositionKey(position = {}) {
  const direct = position.positionId || position.id;
  if (direct) return `id:${direct}`;
  const isin = String(position.isin || "").trim().toUpperCase();
  const folio = String(position.folioNo || "").trim().toUpperCase();
  if (isin) return `isin:${isin}|${folio}`;
  const symbol = String(position.symbol || "").trim().toUpperCase();
  if (symbol) return `symbol:${symbol}`;
  const name = String(position.instrumentName || position.schemeName || position.stockName || position.fundName || "Investment").trim().toLowerCase();
  return `name:${name}|${folio}`;
}

function confirmedPortfolioTransaction(item = {}) {
  return isConfirmedInvestmentActivity(item);
}

function portfolioTransactionFlow(item = {}) {
  if (!confirmedPortfolioTransaction(item)) return "planned";
  const type = String(item.transactionType || item.type || "").toLowerCase();
  const cashFlowType = String(item.cashFlowType || "").toLowerCase();
  if (cashFlowType === "withdrawal") return "withdrawal";
  if (cashFlowType === "new_money") return "new_money";
  if (["internal", "none", "non_cashflow", "non_cash_flow"].includes(cashFlowType)) return "internal";
  if (["review", "internal_or_withdrawal_review"].includes(cashFlowType)) return "review";
  if (/switch\s*in|switch\s*out|transfer\s*in|transfer\s*out/.test(type)) return "internal";
  if (/redemption|redeem|withdraw/.test(type)) return "withdrawal";
  if (/sip|purchase|lump\s*sum|investment|deposit|fresh\s*buy|contribution/.test(type)) return "new_money";
  return "review";
}

function summarisePortfolioCashFlows(transactions = []) {
  return transactions.reduce((total, item) => {
    const amount = Math.abs(Number(item.amount || 0));
    const flow = portfolioTransactionFlow(item);
    if (!amount) return total;
    if (flow === "withdrawal") total.withdrawals += amount;
    else if (flow === "new_money") total.newMoney += amount;
    else if (flow === "internal") {
      total.internalMovement += amount;
      total.internalCount += 1;
    }
    return total;
  }, { newMoney: 0, withdrawals: 0, internalMovement: 0, internalCount: 0 });
}

function buildMonthlyPortfolioChanges({ positions = [], openingPositions = [], transactions = [], flowSummary = {}, comparisonApplicable = true } = {}) {
  const changes = [];
  const openingMap = new Map(openingPositions.map((item) => [reportPositionKey(item), item]));
  const currentMap = new Map(positions.map((item) => [reportPositionKey(item), item]));

  if (comparisonApplicable) positions.forEach((position) => {
    const previous = openingMap.get(reportPositionKey(position));
    const name = position.instrumentName || position.schemeName || position.stockName || position.fundName || "Investment";
    if (!previous) {
      changes.push({
        id: `new-${reportPositionKey(position)}`,
        type: "new_investment",
        title: "New investment",
        description: name,
        amount: Number(position.currentValue || 0),
        date: position.valuationDate || position.navDate || "",
        status: "actual"
      });
      return;
    }
    const previousSip = Number(previous.monthlySip || 0);
    const currentSip = Number(position.monthlySip || 0);
    if (Math.abs(currentSip - previousSip) >= 0.01) {
      changes.push({
        id: `sip-${reportPositionKey(position)}`,
        type: currentSip > previousSip ? "sip_increased" : currentSip > 0 ? "sip_reduced" : "sip_stopped",
        title: currentSip > previousSip ? "SIP increased" : currentSip > 0 ? "SIP reduced" : "SIP stopped",
        description: name,
        previousAmount: previousSip,
        amount: currentSip,
        status: "actual"
      });
    }
  });

  if (comparisonApplicable) openingPositions.forEach((position) => {
    if (currentMap.has(reportPositionKey(position))) return;
    changes.push({
      id: `exit-${reportPositionKey(position)}`,
      type: "investment_exited",
      title: "Investment exited",
      description: position.instrumentName || position.schemeName || position.stockName || position.fundName || "Investment",
      previousAmount: Number(position.currentValue || 0),
      amount: 0,
      status: "actual"
    });
  });

  const confirmedActionCashFlows = transactions.filter((item) => item.source === "investor_action_confirmation" && confirmedPortfolioTransaction(item));
  let actionNewMoney = 0;
  let actionWithdrawals = 0;
  confirmedActionCashFlows.forEach((item) => {
    const flow = portfolioTransactionFlow(item);
    const amount = Math.abs(Number(item.amount || 0));
    if (!amount || !["new_money", "withdrawal"].includes(flow)) return;
    if (flow === "new_money") actionNewMoney += amount;
    if (flow === "withdrawal") actionWithdrawals += amount;
    changes.unshift({
      id: `action-cash-${item.sourceActionId || item.id}`,
      type: flow === "withdrawal" ? "money_withdrawn" : "money_added",
      title: item.transactionType || (flow === "withdrawal" ? "Money withdrawn" : "Money added"),
      description: [item.instrumentName || "Portfolio", item.notes || "Confirmed external cash movement"].filter(Boolean).join(" · "),
      amount,
      date: item.transactionDate || "",
      status: "actual"
    });
  });

  const otherNewMoney = Math.max(0, Number(flowSummary.newMoney || 0) - actionNewMoney);
  const otherWithdrawals = Math.max(0, Number(flowSummary.withdrawals || 0) - actionWithdrawals);
  if (otherNewMoney > 0) {
    changes.unshift({ id: "actual-money-added", type: "money_added", title: "Money added", description: "Confirmed external investment during the reporting month", amount: otherNewMoney, status: "actual" });
  }
  if (otherWithdrawals > 0) {
    changes.unshift({ id: "actual-money-withdrawn", type: "money_withdrawn", title: "Money withdrawn", description: "Confirmed money taken out of the portfolio during the reporting month", amount: otherWithdrawals, status: "actual" });
  }
  if (Number(flowSummary.internalCount || 0) > 0) {
    changes.push({ id: "actual-internal-reallocation", type: "internal_reallocation", title: "Internal reallocation", description: `${flowSummary.internalCount} confirmed switch / transfer movement${flowSummary.internalCount === 1 ? "" : "s"}`, amount: Number(flowSummary.internalMovement || 0), status: "actual" });
  }

  return changes.slice(0, 24);
}

export function createReportFromPortfolioSource(investor, portfolioSource, month = null, year = null, { reportType = REPORT_TYPE.MONTHLY } = {}) {
  const today = businessDateParts();
  month = Number(month || today.month);
  year = Number(year || today.year);
  reportType = reportType === REPORT_TYPE.OPENING ? REPORT_TYPE.OPENING : REPORT_TYPE.MONTHLY;
  const snapshot = portfolioSource?.snapshot || null;
  const positions = Array.isArray(portfolioSource?.positions) ? portfolioSource.positions : [];
  const openingStatementDate = reportType === REPORT_TYPE.OPENING ? (snapshot?.snapshotDate || portfolioSource?.asOfDate || businessDateKey()) : "";

  // The opening review belongs to the month of the verified opening snapshot,
  // not blindly to the calendar month in which a staff member opened the form.
  if (reportType === REPORT_TYPE.OPENING && /^\d{4}-\d{2}-\d{2}$/.test(openingStatementDate)) {
    year = Number(openingStatementDate.slice(0, 4));
    month = Number(openingStatementDate.slice(5, 7));
  }

  const base = createReportFromInvestor(investor, month, year, { reportType, statementDate: openingStatementDate });
  const reportAsOfDate = portfolioSource?.asOfDate || `${year}-${String(month).padStart(2, "0")}-${String(new Date(Number(year), Number(month), 0).getDate()).padStart(2, "0")}`;
  if (!snapshot) {
    return {
      ...base,
      portfolioVerification: buildPortfolioReportVerification(portfolioSource || { asOfDate: reportAsOfDate }, reportAsOfDate, { reportType }),
      reportGenerationSource: "portfolio_master"
    };
  }

  const totalCorpus = Number(snapshot.summary?.currentValue ?? positions.reduce((sum, item) => sum + Number(item.currentValue || 0), 0));
  const totalInvested = Number(snapshot.summary?.totalInvested ?? positions.reduce((sum, item) => sum + Number(item.totalInvested ?? item.investedAmount ?? 0), 0));
  const portfolioGainLoss = Number(snapshot.summary?.gainLoss ?? (totalCorpus - totalInvested));
  const portfolioGainLossPartial = Boolean(snapshot.summary?.gainLossPartial);
  const pendingCostBasisCount = Number(snapshot.summary?.pendingCostBasisCount || 0);
  const monthlySip = Number(snapshot.summary?.monthlySip ?? positions.reduce((sum, item) => sum + Number(item.monthlySip || 0), 0));
  const portfolioTransactions = Array.isArray(portfolioSource?.transactions) ? portfolioSource.transactions : [];
  const openingPositions = Array.isArray(portfolioSource?.openingPositions) ? portfolioSource.openingPositions : [];
  const portfolioVerification = buildPortfolioReportVerification(portfolioSource, reportAsOfDate, { reportType });
  const hasOpeningSnapshot = Boolean(portfolioSource?.openingSnapshot);
  const openingSnapshotValue = Number(portfolioSource?.openingSnapshot?.summary?.currentValue || 0);
  // Only confirmed portfolio transactions affect Money Added / Withdrawn and
  // Portfolio Gain/Loss. Investor requests and planned actions are deliberately
  // excluded until an actual transaction appears in Portfolio Master.
  const flowSummary = summarisePortfolioCashFlows(portfolioTransactions);
  // No opening evidence means comparative performance is unavailable, not zero.
  const openingValue = hasOpeningSnapshot
    ? openingSnapshotValue
    : null;
  const investmentGain = hasOpeningSnapshot
    ? totalCorpus - openingValue - flowSummary.newMoney + flowSummary.withdrawals
    : null;
  // Portfolio Master is the source of truth for current goal corpus and active
  // SIP. Goal definitions (name, target, timeline, priority) remain on the
  // investor profile. This also safely reconciles legacy goal-name links.
  const goalProgress = derivePortfolioGoalProgress(base.goals || [], positions);
  const goals = goalProgress.goals;

  const grouped = positions.reduce((map, position) => {
    const assetClass = position.assetClass || "Other";
    const current = map.get(assetClass) || { currentValue: 0, monthlySip: 0 };
    current.currentValue += Number(position.currentValue || 0);
    current.monthlySip += Number(position.monthlySip || 0);
    map.set(assetClass, current);
    return map;
  }, new Map());

  const holdings = [...grouped.entries()].map(([assetClass, values], index) => ({
    id: `holding-${index + 1}`,
    assetClass,
    currentValue: Number(values.currentValue.toFixed(2)),
    percentage: calculatePercentage(values.currentValue, totalCorpus),
    color: ASSET_CLASS_COLORS[assetClass] || ASSET_CLASS_COLORS.Other
  }));

  const allocation = [...grouped.entries()].map(([assetClass, values], index) => {
    const currentPercentage = calculatePercentage(values.currentValue, totalCorpus);
    return {
      id: `allocation-${index + 1}`,
      assetClass,
      currentValue: Number(values.currentValue.toFixed(2)),
      monthlySip: Number(values.monthlySip.toFixed(2)),
      currentPercentage,
      targetPercentage: 0,
      variance: currentPercentage
    };
  });

  const funds = positions.map((position, index) => {
    const goalAllocations = normalisePortfolioGoalAllocations(position.goalAllocations).map((allocation) => {
      const matchedGoal = findPortfolioGoalMatch(base.goals || [], allocation);
      if (!matchedGoal) return allocation;
      const goalId = String(matchedGoal.goalId || matchedGoal.id || "").trim();
      const goalName = matchedGoal.name || matchedGoal.goalName || allocation.goalName || GENERAL_WEALTH_BUCKET_NAME;
      return {
        ...allocation,
        goalId,
        bucketId: goalId || allocation.bucketId || GENERAL_WEALTH_BUCKET_ID,
        goalName,
        bucketName: goalName,
        allocationType: goalId ? "goal" : allocation.allocationType,
        isDefault: goalId ? false : allocation.isDefault
      };
    });
    const goal = goalAllocations.find((item) => item?.goalId) || goalAllocations.find((item) => !item?.goalId);
    const productType = position.productType || "other";
    const investmentTypeLabel = position.investmentTypeLabel || (productType === "mutual_fund"
      ? "Mutual Fund"
      : productType === "stock_delivery"
        ? "Direct Equity"
        : productType === "ulip"
          ? "ULIP"
          : productType === "pms"
            ? "PMS"
            : productType === "bond"
              ? "Bond"
              : productType === "fixed_deposit"
                ? "Fixed Deposit"
                : productType === "gold"
                  ? "Gold"
                  : productType === "real_estate"
                    ? "Real Estate"
                    : "Other");
    const investmentType = position.investmentMode
      || (productType === "stock_delivery" ? "Delivery" : productType === "ulip" ? "ULIP" : "Flexible");
    return {
      id: position.positionId || position.id || `portfolio-position-${index + 1}`,
      positionId: position.positionId || position.id || "",
      instrumentName: position.instrumentName || position.schemeName || position.stockName || position.fundName || "Investment",
      assetClass: position.assetClass || "Other",
      goalId: goal?.goalId || "",
      goalName: goal?.goalName || GENERAL_WEALTH_BUCKET_NAME,
      bucketLabel: portfolioBucketLabel(goalAllocations),
      goalAllocations,
      goalAllocationEffectiveFrom: position.goalAllocationEffectiveFrom || "",
      monthlySip: Number(position.monthlySip || 0),
      currentValue: Number(position.currentValue || 0),
      type: investmentType,
      investmentType: investmentTypeLabel,
      productType,
      source: position.source || "",
      provider: position.provider || "",
      investmentMode: position.investmentMode || "",
      totalInvested: Number(position.totalInvested ?? position.investedAmount ?? 0),
      units: Number(position.totalUnits || 0),
      currentNav: Number(position.currentNav || 0),
      navDate: position.navDate || "",
      quantity: Number(position.quantity || 0),
      averageBuyRate: Number(position.averageBuyRate || 0),
      currentRate: Number(position.currentRate || 0),
      valuationDate: position.valuationDate || position.navDate || "",
      returnPercentage: Number(position.returnPercentage || 0),
      profitLoss: Number(position.gainLoss || 0),
      isin: position.isin || "",
      folioNo: position.folioNo || "",
      symbol: position.symbol || "",
      policyNumber: position.policyNumber || "",
      planName: position.planName || "",
      fundName: position.fundName || "",
      fundCode: position.fundCode || "",
      insurer: position.insurer || "",
      premiumAmount: Number(position.premiumAmount || 0),
      premiumFrequency: position.premiumFrequency || "",
      policyTotalPremiumPaid: Number(position.policyTotalPremiumPaid || 0),
      policyStartDate: position.policyStartDate || "",
      maturityDate: position.maturityDate || "",
      sumAssured: Number(position.sumAssured || 0),
      policyStatus: position.policyStatus || "",
      gainLossAvailable: position.gainLossAvailable !== false,
      notes: position.notes || ""
    };
  });

  const lifetimeTarget = goals.reduce((sum, goal) => sum + Number(goal.targetAmount || 0), 0);
  const goalCurrentCorpus = goals.reduce((sum, goal) => sum + Number(goal.currentAmount || 0), 0);
  const allocatedCorpus = Array.isArray(snapshot.goalTotals) && snapshot.goalTotals.length
    ? snapshot.goalTotals.reduce((sum, goal) => sum + Number(goal.currentValue || 0), 0)
    : positions.reduce((sum, position) => {
        const allocated = specificGoalAllocations(position.goalAllocations).reduce((value, item) => value + Number(item.percentage || 0), 0);
        return sum + Number(position.currentValue || 0) * Math.min(100, allocated) / 100;
      }, 0);
  const generalWealthCorpus = Number(snapshot.summary?.generalWealthCorpus ?? Math.max(0, totalCorpus - allocatedCorpus));
  const monthlyChanges = reportType === REPORT_TYPE.OPENING
    ? []
    : buildMonthlyPortfolioChanges({ positions, openingPositions, transactions: portfolioTransactions, flowSummary, comparisonApplicable: hasOpeningSnapshot });

  return {
    ...base,
    reportType,
    reportTypeLabel: getReportTypeLabel(reportType),
    title: getReportDisplayTitle(reportType, month, year),
    // The statement/reporting cutoff is always the last CALENDAR day for a
    // Monthly Wealth Review. The last eligible underlying NAV date is stored
    // independently in portfolioAsOfDate; never relabel it as month-end NAV.
    statementDate: reportType === REPORT_TYPE.OPENING ? (snapshot.snapshotDate || base.statementDate) : reportAsOfDate,
    openingBaseline: reportType === REPORT_TYPE.OPENING ? {
      asOfDate: snapshot.snapshotDate || reportAsOfDate,
      sourceSnapshotId: snapshot.id || "",
      sourceSnapshotDate: snapshot.snapshotDate || "",
      established: true
    } : null,
    portfolioAsOfDate: snapshot.reportSnapshotMode === "manual_period_closing" ? "" : (snapshot.snapshotDate || ""),
    manualReportingFingerprint: snapshot.manualReportingFingerprint || "",
    manualReportingEvidence: snapshot.manualReportingEvidence || null,
    sourcePortfolioSnapshotId: snapshot.id || "",
    sourcePortfolioSnapshotVersion: Number(snapshot.snapshotVersion || 0),
    openingBaselineSource: portfolioSource?.openingBaselineSource || "",
    openingMonthlyReportId: portfolioSource?.openingMonthlyReportId || "",
    openingMonthlyReportMonthKey: portfolioSource?.openingMonthlyReportMonthKey || "",
    portfolioVerificationStatus: snapshot.verificationStatus || "verified",
    portfolioSourceFreshness: snapshot.sourceFreshness || [],
    portfolioVerification,
    reportGenerationSource: "portfolio_master",
    reportingPeriod: {
      monthKey: getReportMonthKey(year, month),
      startDate: reportType === REPORT_TYPE.OPENING ? (snapshot.snapshotDate || reportAsOfDate) : `${year}-${String(month).padStart(2, "0")}-01`,
      endDate: reportType === REPORT_TYPE.OPENING ? (snapshot.snapshotDate || reportAsOfDate) : getReportPeriodEndDate(year, month),
      portfolioCutoffDate: reportType === REPORT_TYPE.OPENING ? (snapshot.snapshotDate || reportAsOfDate) : reportAsOfDate,
      ...(portfolioSource?.simplePortfolioReport ? { valuationCutoffDate: portfolioSource.valuationCutoffDate || reportAsOfDate } : {})
    },
    monthlyChanges,
    defaultPortfolioBucket: { id: GENERAL_WEALTH_BUCKET_ID, name: GENERAL_WEALTH_BUCKET_NAME },
    tradingSummary: portfolioSource?.tradingSummary ? {
      monthKey: portfolioSource.tradingSummary.monthKey || `${year}-${String(month).padStart(2, "0")}`,
      totalTrades: Number(portfolioSource.tradingSummary.totalTrades || 0),
      winningTrades: Number(portfolioSource.tradingSummary.winningTrades || 0),
      losingTrades: Number(portfolioSource.tradingSummary.losingTrades || 0),
      turnover: Number(portfolioSource.tradingSummary.turnover || 0),
      grossPnl: Number(portfolioSource.tradingSummary.grossPnl || 0),
      totalCharges: Number(portfolioSource.tradingSummary.totalCharges || 0),
      netPnl: Number(portfolioSource.tradingSummary.netPnl || 0),
      tradingCapital: Number(portfolioSource.tradingSummary.tradingCapital || 0)
    } : null,
    summary: {
      ...base.summary,
      totalCorpus: Number(totalCorpus.toFixed(2)),
      totalInvested: Number(totalInvested.toFixed(2)),
      portfolioGainLoss: Number(portfolioGainLoss.toFixed(2)),
      portfolioGainLossPartial,
      pendingCostBasisCount,
      generalWealthCorpus: Number(generalWealthCorpus.toFixed(2)),
      lifetimeTarget,
      overallProgress: lifetimeTarget > 0 ? calculatePercentage(goalCurrentCorpus, lifetimeTarget) : 0,
      monthlySip: Number(monthlySip.toFixed(2)),
      openingValue: reportType === REPORT_TYPE.OPENING ? 0 : openingValue === null ? null : Number(openingValue.toFixed(2)),
      newMoneyAdded: reportType === REPORT_TYPE.OPENING ? 0 : Number(flowSummary.newMoney.toFixed(2)),
      totalWithdrawals: reportType === REPORT_TYPE.OPENING ? 0 : Number(flowSummary.withdrawals.toFixed(2)),
      investmentGain: reportType === REPORT_TYPE.OPENING ? 0 : investmentGain === null ? null : Number(investmentGain.toFixed(2)),
      monthlyGainVerified: reportType === REPORT_TYPE.OPENING || hasOpeningSnapshot
    },
    transactions: (reportType === REPORT_TYPE.OPENING ? [] : portfolioTransactions).map((item, index) => ({
      id: item.id || `portfolio-transaction-${index + 1}`,
      date: item.transactionDate || "",
      transactionDate: item.transactionDate || "",
      type: item.transactionType || item.investmentMode || "Investment",
      transactionType: item.transactionType || item.investmentMode || "Investment",
      instrumentName: item.instrumentName || item.schemeName || "Investment",
      amount: Number(item.amount || 0),
      cashFlowType: item.cashFlowType || portfolioTransactionFlow(item),
      financialImpactStatus: item.financialImpactStatus || "confirmed",
      notes: item.provider ? `${item.provider}${item.folioNo ? ` · Folio ${item.folioNo}` : ""}` : ""
    })),
    holdings,
    goals,
    allocation,
    funds
  };
}


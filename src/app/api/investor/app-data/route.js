import { FieldValue } from "firebase-admin/firestore";
import {
  AppRequestError,
  adminDb,
  appRequestErrorStatus,
  verifyAppRequest
} from "@/lib/server/firebaseAdmin";
import {
  buildInsuranceProtectionSnapshot,
  loadInsurancePoliciesForInvestor
} from "@/lib/server/insuranceServer";
import { businessDateKey } from "@/lib/utils/date";
import { isGeneralWealthName, normaliseGoalName } from "@/lib/portfolioGoalAllocation";

import {goalMaster,goalSummary} from '@/lib/financial-core/allocations.mjs';
export const runtime = "nodejs";

function timestampMillis(value) {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function serialise(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(serialise);
  if (typeof value?.toDate === "function") return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, serialise(child)]));
  }
  return value;
}

function rows(snapshot) {
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function reportSortValue(item = {}) {
  return String(item.reportMonthKey || item.statementDate || "") || String(timestampMillis(item.publishedAt || item.createdAt));
}

function maskedPanValue(value) {
  const pan = String(value || "").replace(/\s+/g, "").toUpperCase();
  if (!pan) return "";
  if (pan.length < 6) return "••••";
  return `${pan.slice(0, 5)}••••${pan.slice(-1)}`;
}

function publicInvestor(investor = {}) {
  return {
    id: investor.id,
    fullName: investor.fullName || investor.name || "Investor",
    name: investor.name || investor.fullName || "Investor",
    clientCode: investor.clientCode || "",
    email: investor.email || "",
    contactNo: investor.contactNo || investor.mobile || "",
    mobile: investor.mobile || investor.contactNo || "",
    city: investor.city || "",
    investorSince: investor.investorSince || null,
    personalProfile: investor.personalProfile || {},
    riskAssessment: investor.riskAssessment || {},
    riskProfile: investor.riskProfile || "",
    bucketList: Array.isArray(investor.bucketList) ? investor.bucketList : [],
    goals: Array.isArray(investor.goals) ? investor.goals : [],
    advisorName: investor.advisorName || investor.assignedAdvisorName || "",
    assignedAdvisorName: investor.assignedAdvisorName || investor.advisorName || "",
    advisorEmail: investor.advisorEmail || investor.assignedAdvisorEmail || "",
    assignedAdvisorEmail: investor.assignedAdvisorEmail || investor.advisorEmail || "",
    advisorPhone: investor.advisorPhone || investor.assignedAdvisorPhone || "",
    assignedAdvisorPhone: investor.assignedAdvisorPhone || investor.advisorPhone || "",
    advisorDesignation: investor.advisorDesignation || investor.assignedAdvisorDesignation || "",
    assignedAdvisorDesignation: investor.assignedAdvisorDesignation || investor.advisorDesignation || "",
    portalGoogleEmail: investor.portalGoogleEmail || "",
    panMasked: maskedPanValue(investor.panNumber || investor.panNormalized),
    aadhaarConfigured: Boolean(investor.aadhaarConfigured),
    aadhaarLast4: investor.aadhaarLast4 || "",
    advisorPhotoURL: investor.advisorPhotoURL || investor.advisorPhotoUrl || "",
    assignedAdvisorPhotoURL: investor.assignedAdvisorPhotoURL || investor.assignedAdvisorPhotoUrl || "",
    latestPortfolioSnapshotId: "",
    latestPortfolioSnapshotDate: "",
    latestPortfolioValue: 0,
    latestPortfolioInvested: 0,
    latestPortfolioGainLoss: 0,
    latestPortfolioMonthlySip: 0,
    latestPortfolioReconciliationStatus: "",
    latestPortfolioIssueCount: 0,
    latestPortfolioUpdatedAt: null
  };
}

function goalMasterRows(investor = {}) {
  return Array.isArray(investor.bucketList) && investor.bucketList.length
    ? investor.bucketList
    : (Array.isArray(investor.goals) ? investor.goals : []);
}

function matchingGoalForLiveTotal(sourceGoals = [], live = {}) {
  const liveId = String(live.goalId || "").trim();
  const liveName = normaliseGoalName(live.goalName || "");
  return sourceGoals.find((goal) => String(goal.id || goal.goalId || "").trim() === liveId)
    || sourceGoals.find((goal) => liveName && normaliseGoalName(goal.name || goal.goalName || "") === liveName)
    || (isGeneralWealthName(live.goalName || live.goalId)
      ? sourceGoals.find((goal) => isGeneralWealthName(goal.name || goal.goalName || goal.id || goal.goalId))
      : null)
    || null;
}

function mergeGoals(investor = {}, liveGoalTotals = [], { portfolioAuthoritative = false } = {}) {
  const sourceGoals = goalMasterRows(investor);
  const liveRows = Array.isArray(liveGoalTotals) ? liveGoalTotals : [];

  return sourceGoals.map((goal) => {
    const goalId = String(goal.id || goal.goalId || "").trim();
    const goalName = normaliseGoalName(goal.name || goal.goalName || "");
    const live = liveRows.find((item) => String(item.goalId || "").trim() === goalId)
      || liveRows.find((item) => goalName && normaliseGoalName(item.goalName || "") === goalName)
      || (isGeneralWealthName(goal.name || goal.goalName || goalId)
        ? liveRows.find((item) => isGeneralWealthName(item.goalName || item.goalId))
        : null);
    if (!live) {
      const currentAmount = portfolioAuthoritative ? 0 : Number(goal.currentAmount || 0);
      return {
        ...goal,
        currentAmount,
        currentValue: currentAmount,
        monthlySip: portfolioAuthoritative ? 0 : Number(goal.monthlySip || goal.monthlyContribution || 0),
        monthlyContribution: portfolioAuthoritative ? 0 : Number(goal.monthlyContribution || goal.monthlySip || 0),
        progress: portfolioAuthoritative ? 0 : Number(goal.progress || 0),
        status: portfolioAuthoritative ? "Not Started" : (goal.status || "Planning"),
        progressSource: portfolioAuthoritative ? "portfolio_master" : (goal.progressSource || "profile")
      };
    }
    const currentAmount = Number(live.currentValue || 0);
    const monthlyContribution = Number(live.monthlyContribution || 0);
    const targetAmount = Number(goal.targetAmount || 0);
    const progress = targetAmount > 0 ? Math.min(100, currentAmount / targetAmount * 100) : Number(goal.progress || 0);
    const portfolioStatus = targetAmount > 0 && currentAmount >= targetAmount
      ? "Completed"
      : monthlyContribution > 0
        ? "SIP Running"
        : currentAmount > 0
          ? "Invested / No Active SIP"
          : "Not Started";
    return {
      ...goal,
      currentAmount,
      currentValue: currentAmount,
      monthlySip: monthlyContribution,
      monthlyContribution,
      progress,
      status: portfolioStatus,
      progressSource: "portfolio_master"
    };
  });
}

function reconcileGoalInvestments(investor = {}, items = []) {
  const sourceGoals = goalMasterRows(investor);
  return (Array.isArray(items) ? items : []).map((item) => {
    const master = matchingGoalForLiveTotal(sourceGoals, item);
    if (!master) return item;
    return {
      ...item,
      goalId: String(master.id || master.goalId || item.goalId || ""),
      goalName: master.name || master.goalName || item.goalName || ""
    };
  });
}

async function loadInvestor(actor) {
  if (actor.role !== "investor" || actor.portalEnabled === false) {
    throw new AppRequestError("Investor App access is required.", 403, "investor_app_required");
  }
  const investorId = String(actor.investorId || "").trim();
  if (!investorId) throw new AppRequestError("This login is not linked to an Investor profile.", 403, "investor_link_missing");
  const snapshot = await adminDb.collection("investors").doc(investorId).get();
  if (!snapshot.exists) throw new AppRequestError("Investor profile was not found.", 404, "investor_missing");
  const investor = { id: snapshot.id, ...snapshot.data() };
  if (investor.isDeleted === true || investor.lifecycleStatus === "deleted") {
    throw new AppRequestError("This Investor profile is no longer active.", 410, "investor_deleted");
  }
  return investor;
}

async function loadPortfolio(investorId, investor) {
  const snapshot = await adminDb.collection("fc_investments").where("investorId", "==", investorId).get();
  const positions = rows(snapshot).filter(p => p.value > 0 || p.cost > 0 || p.units > 0);
  const [allocationSnapshot,sipSnapshot]=await Promise.all(['fc_goal_allocations','fc_sip_plans'].map(c=>adminDb.collection(c).where('investorId','==',investorId).get()));
  const plans=rows(sipSnapshot);const summary=goalSummary(rows(snapshot),rows(allocationSnapshot),plans,goalMaster(investor));
  const currentValue = positions.reduce((sum,p)=>sum+Math.round(p.value*100),0)/100;
  const totalInvested = positions.reduce((sum,p)=>sum+Math.round(p.cost*100),0)/100;
  const dates = [...new Set(positions.map(p=>p.date))].sort();
  const groups = new Map();
  for (const p of positions) groups.set(p.product,(groups.get(p.product)||0)+Math.round(p.value*100));
  return { currentValue,totalInvested,gainLoss:Math.round((currentValue-totalInvested)*100)/100,
    monthlySip:plans.filter(p=>p.status==='active').reduce((n,p)=>n+Math.round(p.amount*100),0)/100,movement:null,movementPercent:null,movementLabel:"Not available until valuation history is integrated",
    positionCount:positions.length,asOfDate:dates[0]||"",mixedValuationDates:dates.length>1,
    snapshotId:"",snapshotDate:"",previousSnapshotDate:"",reconciliationStatus:"",
    gainLossPartial:false,pendingCostBasisCount:0,pendingCurrentValue:0,goalTotals:summary.goalTotals,goalInvestments:summary.goalInvestments,trend:[],
    assetAllocation:[...groups].map(([label,value])=>({label,value:value/100})).filter(p=>p.value>0),
    topHoldings:positions.sort((a,b)=>b.value-a.value).slice(0,6).map(p=>({id:p.id,instrumentName:p.name,provider:p.provider,productType:p.product,assetClass:p.product,currentValue:p.value,totalInvested:p.cost,gainLoss:Math.round((p.value-p.cost)*100)/100,gainLossPercentage:p.cost>0?(p.value-p.cost)/p.cost*100:0,performanceAvailable:p.cost>0,valuationDate:p.date})),
    hasPortfolio:positions.length>0 };
}

async function loadPublishedReports(investorId, count = 60) {
  const snapshot = await adminDb.collection("fc_monthly_reports").where("investorId", "==", investorId).get();
  return rows(snapshot)
    .filter((item) => item.investorVisible === true && item.status === "completed" && item.activePublishedVersionId)
    .sort((a, b) => String(reportSortValue(b)).localeCompare(String(reportSortValue(a))))
    .slice(0, count);
}

async function loadMeetings(investorId) {
  const [meetingSnapshot, momSnapshot] = await Promise.all([
    adminDb.collection("meetings").where("investorId", "==", investorId).get(),
    adminDb.collection("meetingMinutes").where("investorId", "==", investorId).get()
  ]);
  const meetings = rows(meetingSnapshot)
    .filter((item) => item.investorVisible === true)
    .sort((a, b) => timestampMillis(b.startAt) - timestampMillis(a.startAt));
  const moms = rows(momSnapshot)
    .filter((item) => item.investorVisible === true)
    .sort((a, b) => timestampMillis(b.meetingDate || b.createdAt) - timestampMillis(a.meetingDate || a.createdAt));
  return { meetings, moms };
}

async function loadDocuments(investorId) {
  const snapshot = await adminDb.collection("investorDocuments").where("investorId", "==", investorId).get();
  return rows(snapshot)
    .filter((item) => item.investorVisible === true)
    .sort((a, b) => timestampMillis(b.createdAt || b.requestedAt) - timestampMillis(a.createdAt || a.requestedAt))
    .slice(0, 100);
}

export async function GET(request) {
  try {
    const actor = await verifyAppRequest(request);
    const investor = await loadInvestor(actor);
    const { searchParams } = new URL(request.url);
    const section = String(searchParams.get("section") || "dashboard").toLowerCase();
    const publicProfile = publicInvestor(investor);
    const storedGoals = Array.isArray(investor.bucketList) && investor.bucketList.length
      ? investor.bucketList
      : (Array.isArray(investor.goals) ? investor.goals : []);

    // Lightweight sections should not pay the cost of reading the full Portfolio
    // Master. This materially reduces first paint latency for utility screens.
    if (section === "security") {
      return Response.json(serialise({ investor: publicProfile }), { headers: { "Cache-Control": "private, no-store" } });
    }

    if (section === "profile") {
      return Response.json(serialise({ investor: publicProfile, goals: storedGoals }), { headers: { "Cache-Control": "private, no-store" } });
    }

    if (section === "documents") {
      const documents = await loadDocuments(investor.id);
      return Response.json(serialise({ investor: publicProfile, documents }), { headers: { "Cache-Control": "private, no-store" } });
    }

    if (section === "meetings") {
      const { meetings, moms } = await loadMeetings(investor.id);
      return Response.json(serialise({ investor: publicProfile, meetings, moms }), { headers: { "Cache-Control": "private, no-store" } });
    }

    if (section === "reports") {
      const reports = await loadPublishedReports(investor.id, 60);
      return Response.json(serialise({ investor: publicProfile, reports }), { headers: { "Cache-Control": "private, no-store" } });
    }

    if (section === "report") {
      const reportId = String(searchParams.get("reportId") || "").trim();
      if (!reportId) throw new AppRequestError("Wealth Review is required.", 400, "report_required");
      const reportSnapshot = await adminDb.collection("fc_monthly_reports").doc(reportId).get();
      if (!reportSnapshot.exists) throw new AppRequestError("Wealth Review was not found.", 404, "report_missing");
      const reportMeta = { id: reportSnapshot.id, ...reportSnapshot.data() };
      if (String(reportMeta.investorId || "") !== String(investor.id)) {
        throw new AppRequestError("You do not have access to this Wealth Review.", 403, "report_access_denied");
      }
      if (reportMeta.investorVisible !== true || reportMeta.status !== "completed" || !reportMeta.activePublishedVersionId) {
        throw new AppRequestError("This report has not been published to the Investor App.", 403, "report_not_published");
      }
      throw new AppRequestError("New Wealth Review publication is not available yet.", 409, "financial_core_report_not_ready");
    }

    const portfolio = await loadPortfolio(investor.id, investor);
    const goals = mergeGoals(investor, portfolio.goalTotals, { portfolioAuthoritative: true });
    const reconciledPortfolio = {
      ...portfolio,
      goalInvestments: reconcileGoalInvestments(investor, portfolio.goalInvestments),
      goalTotals: goals.map((goal) => ({
        goalId: String(goal.id || goal.goalId || ""),
        goalName: goal.name || goal.goalName || "",
        currentValue: Number(goal.currentValue ?? goal.currentAmount ?? 0),
        monthlyContribution: Number(goal.monthlyContribution ?? goal.monthlySip ?? 0)
      }))
    };
    const base = { investor: publicProfile, portfolio: reconciledPortfolio, goals };

    if (section === "goals") {
      return Response.json(serialise(base), { headers: { "Cache-Control": "private, no-store" } });
    }

    const [reports, meetingData, policies] = await Promise.all([
      loadPublishedReports(investor.id, 2),
      loadMeetings(investor.id),
      loadInsurancePoliciesForInvestor(investor.id)
    ]);
    const nowMs = Date.now();
    const nextMeeting = meetingData.meetings
      .filter((item) => timestampMillis(item.startAt) >= nowMs && !["cancelled", "completed"].includes(String(item.status || "").toLowerCase()))
      .sort((a, b) => timestampMillis(a.startAt) - timestampMillis(b.startAt))[0] || null;
    const latestMom = meetingData.moms[0] || null;
    const protectionSnapshot = buildInsuranceProtectionSnapshot(policies, businessDateKey());

    return Response.json(serialise({
      ...base,
      reports,
      nextMeeting,
      latestMom,
      protectionSnapshot,
      generatedAt: new Date().toISOString()
    }), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Investor App data failed", error);
    return Response.json(
      { error: error?.message || "Unable to load Investor App data." },
      { status: appRequestErrorStatus(error, 500) }
    );
  }
}

export async function POST(request) {
  try {
    const actor = await verifyAppRequest(request);
    await loadInvestor(actor);
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "password_changed") {
      const authEmail = String(body.authEmail || actor.authEmail || "").trim();
      const authMethods = Array.isArray(body.authMethods) ? body.authMethods.map((item) => String(item || "").trim()).filter(Boolean).slice(0, 12) : [];
      await adminDb.collection("users").doc(actor.uid).set({
        mustChangePassword: false,
        ...(authEmail ? { authEmail } : {}),
        ...(authMethods.length ? { authMethods } : {}),
        passwordChangedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
      return Response.json({ ok: true });
    }

    throw new AppRequestError("Unsupported Investor App action.", 400, "investor_app_action_invalid");
  } catch (error) {
    console.error("Investor App update failed", error);
    return Response.json(
      { error: error?.message || "Unable to update Investor App data." },
      { status: appRequestErrorStatus(error, 500) }
    );
  }
}

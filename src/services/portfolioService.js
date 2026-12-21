import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";
import { normalisePortfolioGoalAllocations, portfolioAllocationStatus } from "@/lib/portfolioGoalAllocation";
import { dedupeActionWithdrawalTransactions } from "@/lib/portfolioCashFlow";
import { getDemoPortfolioView, getGuestDemoSession } from "@/lib/demo/investorDemo";

function rows(snapshot) {
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function isIndexUnavailableError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "").toLowerCase();
  return code === "failed-precondition" && message.includes("index");
}

function dateSortValue(value) {
  if (!value) return 0;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return 0;
}

function latestByDate(items, field) {
  return [...items].sort((a, b) => dateSortValue(b?.[field]) - dateSortValue(a?.[field]))[0] || null;
}

function subscribeWithIndexFallback(primaryQuery, fallbackQuery, onPrimarySnapshot, onFallbackSnapshot, onError) {
  let activeUnsubscribe = () => {};
  let closed = false;
  let fallbackStarted = false;

  const startFallback = () => {
    if (closed || fallbackStarted) return;
    fallbackStarted = true;
    activeUnsubscribe = onSnapshot(
      fallbackQuery,
      onFallbackSnapshot,
      (error) => {
        if (!closed) onError?.(error);
      }
    );
  };

  activeUnsubscribe = onSnapshot(
    primaryQuery,
    onPrimarySnapshot,
    (error) => {
      if (isIndexUnavailableError(error)) {
        startFallback();
        return;
      }
      if (!closed) onError?.(error);
    }
  );

  return () => {
    closed = true;
    activeUnsubscribe?.();
  };
}

async function authenticatedFetch(url, options = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Your session has expired. Sign in again.");
  const headers = await authenticatedApiHeaders(options.headers || {}, user);
  const response = await fetch(url, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "The portfolio request failed.");
    error.statusCode = response.status;
    error.code = String(payload.code || "");
    // Preserve authenticated, structured coverage diagnostics (archive ID,
    // selected snapshot date, latest source date) for targeted reconciliation.
    // No sensitive Firebase internals or tokens are exposed by this response.
    if (payload.details && typeof payload.details === "object" && !Array.isArray(payload.details)) {
      error.details = payload.details;
    }
    throw error;
  }
  return payload;
}

export async function getSystemWideMonthlyIntegrity(monthKey, cursor = "") {
  const params = new URLSearchParams({ month: String(monthKey || ""), limit: "8" });
  if (cursor) params.set("cursor", cursor);
  return authenticatedFetch(`/api/portfolio/system-integrity?${params.toString()}`, {
    method: "GET", cache: "no-store"
  });
}

/** Read-only financial source eligibility using the same checks as Monthly Wealth Review. */
export async function getMonthlyReportReadiness(investorId, monthKey) {
  const params = new URLSearchParams({ investorId, monthKey });
  return authenticatedFetch(`/api/portfolio/monthly-report-readiness?${params.toString()}`, {
    method: "GET", cache: "no-store"
  });
}

/** Attempt a financially validated historical month-end close using existing imported evidence. */
export async function autoReconcileMonthEnd(investorId, monthKey) {
  return authenticatedFetch("/api/portfolio/valuation-history/approve-month-end", {
    method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ investorId, monthKey, auto: true })
  });
}

export async function archiveHistoricalFundbazaarBatch(cursor = "") {
  return authenticatedFetch("/api/portfolio/valuation-history/backfill", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cursor, limit: 5, confirm: "ARCHIVE HISTORY ONLY" })
  });
}

export async function getInvestorDatedValuations(investorId, valuationId = "") {
  const params = new URLSearchParams({ investorId });
  if (valuationId) params.set("valuationId", valuationId);
  return authenticatedFetch(`/api/portfolio/valuation-history?${params.toString()}`, {
    method: "GET",
    cache: "no-store"
  });
}

/** Read-only eligibility preview followed by an explicit administrative approval. */
export async function previewFundbazaarHistoricalMonthEnd(investorId, valuationId, monthKey, weekendNavEvidence = []) {
  const params = new URLSearchParams({ investorId, valuationId, monthKey });
  if (weekendNavEvidence.length) params.set("weekendNavEvidence", JSON.stringify(weekendNavEvidence));
  return authenticatedFetch(`/api/portfolio/valuation-history/approve-month-end?${params.toString()}`, {
    method: "GET", cache: "no-store"
  });
}

export async function approveFundbazaarHistoricalMonthEnd(investorId, valuationId, monthKey, weekendNavEvidence = []) {
  return authenticatedFetch("/api/portfolio/valuation-history/approve-month-end", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ investorId, valuationId, monthKey, weekendNavEvidence, confirm: "APPROVE HISTORICAL FUNDBAZAAR VALUATION" })
  });
}

/** Staff preview and explicit admin approval of a capture made 1-7 days after a month ends. */
export async function previewNextMonthClosingCapture(investorId, monthKey, snapshotId) {
  const params = new URLSearchParams({ investorId, monthKey, snapshotId });
  return authenticatedFetch(`/api/portfolio/month-end-capture-approval?${params.toString()}`, {
    method: "GET", cache: "no-store"
  });
}

export async function getManualMonthlyReportPolicy(monthKey) {
  return authenticatedFetch(`/api/portfolio/monthly-report-policy?${new URLSearchParams({ monthKey })}`, { method: "GET", cache: "no-store" });
}
export async function saveManualMonthlyReportPolicy(policy) {
  return authenticatedFetch("/api/portfolio/monthly-report-policy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(policy) });
}
export async function approveNextMonthClosingCapture(investorId, monthKey, snapshotId, options = {}) {
  return authenticatedFetch("/api/portfolio/month-end-capture-approval", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ investorId, monthKey, snapshotId, sourceFingerprint: options.sourceFingerprint || "", evidenceReference: options.evidenceReference || "", confirm: "APPROVE VERIFIED MONTH END CAPTURE" })
  });
}

export async function archiveImportedFundbazaarFile(fileId) {
  return authenticatedFetch("/api/portfolio/valuation-history", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileId })
  });
}

export async function rebuildCurrentPortfolioSnapshot(investorId) {
  return authenticatedFetch("/api/portfolio/snapshots/rebuild", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ investorId })
  });
}

export async function getInvestorPortfolioView(investorId = "") {
  const demoSession = getGuestDemoSession();
  if (demoSession) return getDemoPortfolioView(demoSession);
  const queryString = investorId ? `?investorId=${encodeURIComponent(investorId)}` : "";
  return authenticatedFetch(`/api/portfolio/investor-view${queryString}`, {
    method: "GET",
    cache: "no-store"
  });
}

export async function getFinancialCoreInvestorView(investorId) {
  return authenticatedFetch(`/api/financial-core/investor-view?investorId=${encodeURIComponent(investorId)}`, { method: "GET", cache: "no-store" });
}

export function subscribeManualPortfolioAccounts(investorId, currentUser, callback, onError) {
  if (!investorId) {
    callback([]);
    return () => {};
  }
  const ownership = currentUser?.role === "advisor" ? [where("advisorUid", "==", currentUser.id)] : [];
  return onSnapshot(
    query(collection(db, "manualPortfolioAccounts"), where("investorId", "==", investorId), ...ownership),
    (snapshot) => callback(rows(snapshot).sort((a, b) => String(a.accountCode || "").localeCompare(String(b.accountCode || "")))),
    onError
  );
}

export function subscribeInvestorPortfolio(investorId, currentUser, callback, onError) {
  if (!investorId) {
    callback([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, "portfolioPositions"), where("investorId", "==", investorId), ...(currentUser?.role === "advisor" ? [where("advisorUid", "==", currentUser.id)] : [])),
    (snapshot) => callback(rows(snapshot)
      .filter((item) => !["inactive", "exited"].includes(item.status))
      .map((item) => ({ ...item, goalAllocations: normalisePortfolioGoalAllocations(item.goalAllocations), allocationStatus: portfolioAllocationStatus(item.goalAllocations) }))
      .sort((a, b) => Number(b.currentValue || 0) - Number(a.currentValue || 0))),
    onError
  );
}

export function subscribeInvestorUlipPolicies(investorId, currentUser, callback, onError) {
  if (!investorId) {
    callback([]);
    return () => {};
  }
  const ownership = currentUser?.role === "advisor" ? [where("advisorUid", "==", currentUser.id)] : [];
  return onSnapshot(
    query(collection(db, "ulipPolicies"), where("investorId", "==", investorId), ...ownership),
    (snapshot) => callback(rows(snapshot).filter((item) => item.status !== "inactive").sort((a, b) => String(a.policyNumber || "").localeCompare(String(b.policyNumber || "")))),
    onError
  );
}

export function subscribePortfolioSnapshotHistory(investorId, currentUser, callback, onError, limitCount = 8) {
  if (!investorId) {
    callback([]);
    return () => {};
  }
  const ownership = currentUser?.role === "advisor" ? [where("advisorUid", "==", currentUser.id)] : [];
  const primaryQuery = query(
    collection(db, "portfolioSnapshots"),
    where("investorId", "==", investorId),
    ...ownership,
    orderBy("snapshotDate", "desc"),
    limit(limitCount)
  );
  const fallbackQuery = query(
    collection(db, "portfolioSnapshots"),
    where("investorId", "==", investorId),
    ...ownership
  );

  return subscribeWithIndexFallback(
    primaryQuery,
    fallbackQuery,
    (snapshot) => callback(rows(snapshot)),
    (snapshot) => callback([...rows(snapshot)]
      .sort((a, b) => dateSortValue(b.snapshotDate) - dateSortValue(a.snapshotDate))
      .slice(0, limitCount)),
    onError
  );
}

export function subscribeRecentInvestmentTransactions(investorId, currentUser, callback, onError, limitCount = 300) {
  if (!investorId) {
    callback([]);
    return () => {};
  }
  const ownership = currentUser?.role === "advisor" ? [where("advisorUid", "==", currentUser.id)] : [];
  const primaryQuery = query(
    collection(db, "investmentTransactions"),
    where("investorId", "==", investorId),
    ...ownership,
    orderBy("transactionDate", "desc"),
    limit(limitCount)
  );
  const fallbackQuery = query(
    collection(db, "investmentTransactions"),
    where("investorId", "==", investorId),
    ...ownership
  );

  return subscribeWithIndexFallback(
    primaryQuery,
    fallbackQuery,
    (snapshot) => callback(rows(snapshot)),
    (snapshot) => callback([...rows(snapshot)]
      .sort((a, b) => dateSortValue(b.transactionDate) - dateSortValue(a.transactionDate))
      .slice(0, limitCount)),
    onError
  );
}

export function subscribeLatestPortfolioSnapshot(investorId, currentUser, callback, onError) {
  if (!investorId) {
    callback(null);
    return () => {};
  }
  const ownership = currentUser?.role === "advisor" ? [where("advisorUid", "==", currentUser.id)] : [];
  const primaryQuery = query(
    collection(db, "portfolioSnapshots"),
    where("investorId", "==", investorId),
    ...ownership,
    orderBy("snapshotDate", "desc"),
    limit(1)
  );
  const fallbackQuery = query(collection(db, "portfolioSnapshots"), where("investorId", "==", investorId), ...ownership);

  return subscribeWithIndexFallback(
    primaryQuery,
    fallbackQuery,
    (snapshot) => callback(snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() }),
    (snapshot) => callback(latestByDate(rows(snapshot), "snapshotDate")),
    onError
  );
}

export function subscribeInvestorTrading(investorId, currentUser, callback, onError) {
  if (!investorId) {
    callback([]);
    return () => {};
  }
  const ownership = currentUser?.role === "advisor" ? [where("advisorUid", "==", currentUser.id)] : [];
  const primaryQuery = query(
    collection(db, "tradingTransactions"),
    where("investorId", "==", investorId),
    ...ownership,
    orderBy("tradeDate", "desc"),
    limit(150)
  );
  const fallbackQuery = query(collection(db, "tradingTransactions"), where("investorId", "==", investorId), ...ownership);

  return subscribeWithIndexFallback(
    primaryQuery,
    fallbackQuery,
    (snapshot) => callback(rows(snapshot)),
    (snapshot) => callback([...rows(snapshot)].sort((a, b) => dateSortValue(b.tradeDate) - dateSortValue(a.tradeDate)).slice(0, 150)),
    onError
  );
}

export function subscribePortfolioImports(currentUser, callback, onError) {
  if (!currentUser?.id) {
    callback([]);
    return () => {};
  }
  if (currentUser.role !== "advisor") {
    return onSnapshot(
      query(collection(db, "portfolioImports"), orderBy("createdAt", "desc"), limit(50)),
      (snapshot) => callback(rows(snapshot)),
      onError
    );
  }

  const primaryQuery = query(
    collection(db, "portfolioImports"),
    where("advisorUid", "==", currentUser.id),
    orderBy("createdAt", "desc"),
    limit(50)
  );
  const fallbackQuery = query(collection(db, "portfolioImports"), where("advisorUid", "==", currentUser.id));
  return subscribeWithIndexFallback(
    primaryQuery,
    fallbackQuery,
    (snapshot) => callback(rows(snapshot)),
    (snapshot) => callback([...rows(snapshot)].sort((a, b) => dateSortValue(b.createdAt) - dateSortValue(a.createdAt)).slice(0, 50)),
    onError
  );
}

export async function previewPortfolioImport(files = [], options = {}) {
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));
  if (options?.batchId) formData.append("batchId", String(options.batchId));
  if (Number.isFinite(Number(options?.uploadOffset))) formData.append("uploadOffset", String(Number(options.uploadOffset)));
  formData.append("finalizeBatch", options?.finalizeBatch === false ? "false" : "true");
  return authenticatedFetch("/api/portfolio/imports/preview", { method: "POST", body: formData });
}

export async function commitPortfolioImport(batchId, mappings = [], options = {}) {
  const fileIds = Array.isArray(options?.fileIds) ? options.fileIds.filter(Boolean) : [];
  return authenticatedFetch("/api/portfolio/imports/fundbazaar/commit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      batchId,
      mappings,
      ...(fileIds.length ? { fileIds } : {}),
      finalizeBatch: options?.finalizeBatch !== false
    })
  });
}

export async function mapGenericPortfolioImport(batchId, fileId, file, config = {}) {
  const formData = new FormData();
  formData.append("batchId", batchId);
  formData.append("fileId", fileId);
  formData.append("file", file);
  formData.append("config", JSON.stringify(config));
  return authenticatedFetch("/api/portfolio/imports/generic/map", { method: "POST", body: formData });
}

// Backward-compatible aliases for any older screens still importing these names.
export const previewFundbazaarImport = previewPortfolioImport;
export const commitFundbazaarImport = commitPortfolioImport;

export async function updatePortfolioGoal(positionId, goalId = "", { effectiveFrom = "" } = {}) {
  return authenticatedFetch(`/api/portfolio/positions/${positionId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ goalId, effectiveFrom })
  });
}

export async function createManualPortfolioPosition(payload) {
  return authenticatedFetch("/api/portfolio/positions/manual", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export async function recordDeliverySale(positionId, payload) {
  return authenticatedFetch(`/api/portfolio/positions/${positionId}/sell`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export async function createManualIntradayTrade(payload) {
  return authenticatedFetch("/api/portfolio/trading/manual", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export async function getPortfolioReportSource(investorId, asOfDate, currentUser, { reportType = "monthly" } = {}) {
  if (!investorId || !asOfDate) return null;
  // Monthly Report creation must not read protected Portfolio Master
  // collections directly from browser Firestore. The authenticated server
  // route validates staff access and returns only this investor/report period.
  const params = new URLSearchParams({ investorId, asOfDate });
  if (reportType === "opening") params.set("reportType", "opening");
  return authenticatedFetch(`/api/portfolio/report-source?${params.toString()}`);
}

export async function purgeOrphanPortfolioImportAttempts() {
  return authenticatedFetch("/api/portfolio/imports/orphans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmation: "CLEAR FAILED IMPORTS" })
  });
}

export async function getPortfolioImportRecovery(batchId) {
  return authenticatedFetch(`/api/portfolio/imports/${batchId}/recovery`);
}

export async function recoverPortfolioImport(batchId, payload) {
  return authenticatedFetch(`/api/portfolio/imports/${batchId}/recovery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export async function getDailyPortfolioCoverage(dateKey = "") {
  const queryString = dateKey ? `?date=${encodeURIComponent(dateKey)}` : "";
  return authenticatedFetch(`/api/portfolio/coverage${queryString}`);
}

export async function setDailyPortfolioTracking(investorId, enabled) {
  return authenticatedFetch("/api/portfolio/coverage", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ investorId, enabled })
  });
}


export async function getPortfolioAdministrationSummary() {
  return authenticatedFetch("/api/portfolio/administration");
}

export async function getPortfolioReconciliation() {
  return authenticatedFetch("/api/portfolio/reconciliation");
}

export async function previewInvestorPortfolioCleanup(investorId, positionIds = [], transactionsMode = "imported") {
  if (!investorId || !positionIds.length) return { investor: null, preview: null };
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/cleanup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "preview", positionIds, transactionsMode })
  });
}

export async function deleteInvestorPortfolioHoldings(investorId, payload = {}) {
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/cleanup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete", ...payload })
  });
}

export async function downloadManualPortfolioTemplate() {
  const user = auth.currentUser;
  if (!user) throw new Error("Your session has expired. Sign in again.");
  const headers = await authenticatedApiHeaders({}, user);
  const response = await fetch("/api/portfolio/manual-template", { headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Unable to download the Manual Portfolio template.");
  }
  return response.blob();
}

export async function downloadBulkManualPortfolioTemplate() {
  const user = auth.currentUser;
  if (!user) throw new Error("Your session has expired. Sign in again.");
  const headers = await authenticatedApiHeaders({}, user);
  const response = await fetch("/api/portfolio/manual-bulk-template", { headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Unable to download the multi-investor Manual Portfolio template.");
  }
  return response.blob();
}

export async function previewBulkManualPortfolioExcel(file, mode = "merge") {
  const formData = new FormData();
  formData.append("action", "preview");
  formData.append("mode", mode);
  formData.append("file", file);
  return authenticatedFetch("/api/portfolio/manual-bulk-import", { method: "POST", body: formData });
}

export async function commitBulkManualPortfolioExcel(file, mode = "merge") {
  const formData = new FormData();
  formData.append("action", "commit");
  formData.append("mode", mode);
  formData.append("file", file);
  return authenticatedFetch("/api/portfolio/manual-bulk-import", { method: "POST", body: formData });
}

/** Administrator-only read-only lookup for ambiguous manual account ownership. */
export async function getManualAccountOwnership(reference) {
  const query = new URLSearchParams({ reference: String(reference || "").trim() });
  return authenticatedFetch(`/api/portfolio/manual-account-lookup?${query.toString()}`, { method: "GET", cache: "no-store" });
}

export async function previewManualPortfolioExcel(investorId, file, mode = "merge", options = {}) {
  const formData = new FormData();
  formData.append("action", "preview");
  formData.append("mode", mode);
  formData.append("file", file);
  if (options.dailyVerification) formData.append("dailyVerification", "true");
  if (options.valuationDate) formData.append("valuationDate", options.valuationDate);
  if (options.ignoreOptionalTransactions) formData.append("ignoreOptionalTransactions", "true");
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/manual-import`, { method: "POST", body: formData });
}

export async function commitManualPortfolioExcel(investorId, file, mode = "merge", options = {}) {
  const formData = new FormData();
  formData.append("action", "commit");
  formData.append("mode", mode);
  formData.append("file", file);
  if (options.dailyVerification) formData.append("dailyVerification", "true");
  if (options.valuationDate) formData.append("valuationDate", options.valuationDate);
  if (options.ignoreOptionalTransactions) formData.append("ignoreOptionalTransactions", "true");
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/manual-import`, { method: "POST", body: formData });
}

export async function previewInvestorTradingCleanup(investorId) {
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/cleanup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "preview_trading" })
  });
}

export async function deleteInvestorTrading(investorId, reason, confirmation = "", metadata = {}) {
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/cleanup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete_trading", reason, confirmation, ...metadata })
  });
}

export async function previewFullPortfolioReset(investorId) {
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "preview" })
  });
}

export async function fullPortfolioReset(investorId, reason, confirmation) {
  return authenticatedFetch(`/api/portfolio/investors/${encodeURIComponent(investorId)}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reset", reason, confirmation })
  });
}

export async function previewBulkFullPortfolioReset(investorIds = []) {
  return authenticatedFetch("/api/portfolio/administration/reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "preview", investorIds })
  });
}

export async function bulkFullPortfolioReset(investorIds = [], reason, confirmation) {
  return authenticatedFetch("/api/portfolio/administration/reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reset", investorIds, reason, confirmation })
  });
}

export async function getTradingAccounts() {
  return authenticatedFetch("/api/portfolio/trading/accounts");
}

export async function updatePortfolioClassification(positionId, classification) {
 return authenticatedFetch(`/api/portfolio/positions/${positionId}`, {method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({classification})});
}

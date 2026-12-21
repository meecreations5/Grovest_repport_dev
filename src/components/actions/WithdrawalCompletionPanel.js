"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { completeWithdrawalAction, getWithdrawalExecutionPrefill, updateInvestorAction } from "@/services/actionService";
import { formatCurrency } from "@/lib/utils/format";
import { Field, inputClassName } from "@/components/ui/Field";
import Button from "@/components/ui/Button";
import { withdrawalApprovalReady, withdrawalCanStart, withdrawalApprovalBlocker } from "@/lib/actionConsent";
import { supportsWithdrawalSipInstruction, withdrawalProductLabel } from "@/lib/withdrawalPortfolio";

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export default function WithdrawalCompletionPanel({ action, onSaved }) {
  const [executionDate, setExecutionDate] = useState(todayKey());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState([]);
  const [prefills, setPrefills] = useState([]);
  const [verified, setVerified] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [candidateError, setCandidateError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setVerified(false);
    setExecutionDate(action.actualFinancialDate || action.completionDate || todayKey());
    setReference(action.actualFinancialReference || "");
    setNote(action.portfolioConfirmationNote || "");
    setItems((action.withdrawalItems || []).map((item) => ({ positionId: item.positionId, actualAmount: "", actualUnits: "", linkedIds: "", portfolioAlreadyUpdated: false, confirmExternalPayout: false, payoutReference: "", payoutDate: "" })));
  }, [action]);

  useEffect(() => {
    let active = true;
    setCandidates([]); setPrefills([]); setCandidateError(""); setVerified(false); setLoading(false);
    if (!withdrawalApprovalReady(action) || action.status !== "In Progress" || action.withdrawalPortfolioApplied) return undefined;
    setLoading(true);
    setItems(rows => rows.map(row => ({ ...row, actualAmount: "", actualUnits: "", linkedIds: "", portfolioAlreadyUpdated: false, confirmExternalPayout: false, payoutReference: "", payoutDate: "" })));
    getWithdrawalExecutionPrefill(action.id).then(data => {
      if (!active) return;
      setCandidates(data.candidates || []); setPrefills(data.prefills || []);
      setItems(rows => rows.map(row => {
        const estimate = (data.prefills || []).find(p => p.positionId === row.positionId);
        if (!estimate) return row;
        return { ...row, actualAmount: estimate.amount === '' ? '' : String(estimate.amount), actualUnits: estimate.actualUnits === '' ? '' : String(estimate.actualUnits), linkedIds: '', portfolioAlreadyUpdated: false };
      }));
    }).catch(err => { if (active) setCandidateError(err.message || "Unable to load portfolio estimates and recorded executions."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [action, refresh]);

  function change(positionId, field, value) { setVerified(false); setItems((rows) => rows.map((item) => item.positionId === positionId ? { ...item, [field]: value } : item)); }

  async function complete() {
    setBusy(true); setError("");
    try {
      await completeWithdrawalAction(action.id, { executionDate, reference, note, executionVerified: verified, items: items.map(({ linkedIds, ...item }) => ({ ...item, linkedTransactionIds: String(linkedIds || "").split(/[\s,]+/).filter(Boolean) })) });
      onSaved?.("Withdrawal completed and Portfolio Master updated.");
    } catch (nextError) { setError(nextError.message || "Unable to complete withdrawal."); }
    finally { setBusy(false); }
  }

  if (action.status === "Completed" && action.financialImpactStatus === "confirmed") return <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800"><CheckCircle2 size={17} /> Portfolio adjustment completed. This action is now reflected in the Investor Portal and monthly reports.</div>;

  async function startProcessing() {
    setBusy(true); setError("");
    try { await updateInvestorAction(action.id, { status: "In Progress", withdrawalPlanVersion: action.withdrawalPlanVersion || null }); onSaved?.("Withdrawal processing started."); }
    catch (err) { setError(err.message || "Unable to start processing."); }
    finally { setBusy(false); }
  }
  if (!action.withdrawalPortfolioApplied && (!withdrawalApprovalReady(action) || action.status !== "In Progress")) return <div className="mt-4 grid gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><p>{withdrawalApprovalBlocker(action)}</p>{error ? <p className="text-red-700">{error}</p> : null}{withdrawalCanStart(action) ? <Button type="button" disabled={busy} onClick={startProcessing}>{busy ? "Starting…" : "Start Processing Withdrawal"}</Button> : null}</div>;

  if (action.withdrawalPortfolioApplied) return <div className="mt-4 grid gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-semibold">Execution already recorded. Retry portfolio snapshot and finalisation only.</p>{error ? <p className="text-xs text-red-700">{error}</p> : null}<Button type="button" disabled={busy} onClick={complete}>{busy ? "Finalising…" : "Retry finalisation"}</Button></div>;
  return <div className="mt-4 grid gap-4 rounded-xl border border-violet-200 bg-violet-50/50 p-4"><div><p className="text-sm font-bold text-violet-950">Complete Withdrawal & Update Portfolio</p><p className="mt-1 text-xs leading-5 text-violet-800">Use this only after the withdrawal actually executes. For Mutual Funds or PMS, record confirmed proceeds if holdings have not already been adjusted. For other products, or where execution is already recorded, link existing transaction IDs. Linking never deducts holdings again.</p></div><Button type="button" variant="secondary" disabled={loading || busy} onClick={() => setRefresh(n => n + 1)}>{loading ? "Loading portfolio…" : "Refresh / Prefill All from Portfolio"}</Button>{candidateError ? <p className="text-xs text-amber-800">{candidateError} You can still enter transaction IDs manually.</p> : null}{error ? <p className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p> : null}<div className="grid gap-3">{(action.withdrawalItems || []).map((planned) => {
    const item = items.find((row) => row.positionId === planned.positionId) || {};
    const supportsSip = supportsWithdrawalSipInstruction(planned.productType || "mutual_fund");
    const estimate = prefills.find(row => row.positionId === planned.positionId);
    const showUnits = Number(estimate?.units || planned.currentUnitsAtRequest || 0) > 0;
    const directSupported = ["mutual_fund", "pms"].includes(planned.productType);
    return <div key={planned.positionId} className="rounded-lg bg-white p-3"><div className="flex items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-bold text-slate-900">{planned.instrumentName}</p><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{planned.productLabel || withdrawalProductLabel(planned.productType)}</span></div><p className="mt-1 text-[11px] text-slate-500">{planned.withdrawalMode === "full" ? "Complete withdrawal" : "Partial withdrawal"}{supportsSip ? ` · SIP ${planned.sipInstruction || "continue"}` : planned.productType === "pms" ? " · Amount-based PMS withdrawal" : " · Provider-confirmed execution"}</p></div><p className="text-xs font-bold text-slate-700">Planned {formatCurrency(planned.requestedAmount)}</p></div>{estimate ? <div className="mt-2 text-xs text-slate-600">Portfolio: {formatCurrency(estimate.currentValue)} · Units {estimate.units} · NAV / rate {estimate.rate || "Unavailable"} · {estimate.date || "Date unavailable"} · {estimate.source || "Source unavailable"}{estimate.warning ? <p className="mt-1 text-amber-800">{estimate.warning}</p> : null}{estimate.suggestedTransactionId ? <button type="button" className="mt-2 font-semibold text-blue-700 underline" onClick={() => { change(planned.positionId, "linkedIds", estimate.suggestedTransactionId); change(planned.positionId, "portfolioAlreadyUpdated", false); }}>Select suggested transaction for verification</button> : null}</div> : null}<div className="mt-3 grid gap-3"><Field label={directSupported ? "Existing execution transaction IDs (optional; use if already recorded)" : "Existing execution transaction IDs (required)"}><textarea rows={2} className={inputClassName} value={item.linkedIds || ""} onChange={event => change(planned.positionId, "linkedIds", event.target.value)} placeholder="Transaction IDs, separated by commas" /></Field>{candidates.filter(row => row.positionId === planned.positionId).map(row => <label key={row.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs"><input type="checkbox" checked={String(item.linkedIds || "").split(/[\s,]+/).includes(row.id)} onChange={event => { const ids = new Set(String(item.linkedIds || "").split(/[\s,]+/).filter(Boolean)); if (event.target.checked) ids.add(row.id); else ids.delete(row.id); change(planned.positionId,"linkedIds",[...ids].join(", ")); }} /><span>{row.transactionDate} · {row.transactionType} · {formatCurrency(row.amount)}{row.reference ? ` · ${row.reference}` : ""}</span></label>)}{item.linkedIds?.trim() ? <label className="text-xs font-semibold"><input type="checkbox" checked={!!item.portfolioAlreadyUpdated} onChange={event => change(planned.positionId,"portfolioAlreadyUpdated",event.target.checked)} /> I verified that these executions are already reflected in Portfolio Master.</label> : null}{planned.productType === "stock_delivery" ? <><label className="text-xs font-semibold"><input type="checkbox" checked={!!item.confirmExternalPayout} onChange={event => change(planned.positionId, "confirmExternalPayout", event.target.checked)} /> Confirm sale proceeds actually paid out of the investment account</label><Field label="External payout reference"><input className={inputClassName} value={item.payoutReference || ""} onChange={event => change(planned.positionId, "payoutReference", event.target.value)} /></Field><Field label="External payout date"><input type="date" className={inputClassName} value={item.payoutDate || ""} onChange={event => change(planned.positionId, "payoutDate", event.target.value)} /></Field></> : null}{directSupported && !item.linkedIds?.trim() ? <div className="grid gap-3 sm:grid-cols-2"><Field label="Proceeds (portfolio estimate; verify actual)"><input type="number" min="0" step="0.01" className={inputClassName} value={item.actualAmount || ""} onChange={(event) => change(planned.positionId, "actualAmount", event.target.value)} /></Field>{showUnits ? <Field label="Redeemed units (verify actual)"><input type="number" min="0" step="0.000001" className={inputClassName} value={item.actualUnits || ""} onChange={(event) => change(planned.positionId, "actualUnits", event.target.value)} /></Field> : null}</div> : null}</div></div>;
  })}</div><div className="grid gap-3 md:grid-cols-3"><Field label="Execution date"><input type="date" className={inputClassName} value={executionDate} onChange={(event) => { setVerified(false); setExecutionDate(event.target.value); }} /></Field><Field label="Provider / transaction reference"><input className={inputClassName} value={reference} onChange={(event) => { setVerified(false); setReference(event.target.value); }} placeholder="Optional reference" /></Field><Field label="Completion note"><input className={inputClassName} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Execution verified" /></Field></div><label className="text-sm font-semibold"><input type="checkbox" checked={verified} onChange={event => setVerified(event.target.checked)} /> I verified actual executed proceeds, units and date against provider records, and confirmed that direct executions have not already been applied to Portfolio Master.</label><div className="flex justify-end"><Button type="button" disabled={busy || loading || !verified} onClick={complete}>{busy ? "Updating Portfolio…" : "Complete Withdrawal & Update Portfolio"}</Button></div></div>;
}

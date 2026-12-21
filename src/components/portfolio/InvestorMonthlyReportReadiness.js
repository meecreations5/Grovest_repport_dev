"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleHelp, Loader2, RefreshCcw } from "lucide-react";
import { businessDateKey } from "@/lib/utils/date";
import { getMonthlyReportReadiness } from "@/services/portfolioService";

function lastCompletedMonth() {
  const [year, month] = businessDateKey().slice(0, 7).split("-").map(Number);
  const prior = new Date(Date.UTC(year, month - 2, 1));
  return `${prior.getUTCFullYear()}-${String(prior.getUTCMonth() + 1).padStart(2, "0")}`;
}

const tone = {
  pass: "text-emerald-700 bg-emerald-50 border-emerald-200",
  blocked: "text-red-700 bg-red-50 border-red-200",
  review: "text-amber-800 bg-amber-50 border-amber-200",
  unknown: "text-slate-600 bg-slate-50 border-slate-200"
};

const statusName = { pass: "Passed", blocked: "Blocked", review: "Review", unknown: "Not checked" };

/** Read-only, staff-authorised status. No recalculation, import, approval or writes. */
export default function InvestorMonthlyReportReadiness({ investorId }) {
  const [monthKey, setMonthKey] = useState(lastCompletedMonth);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!investorId || !monthKey) return undefined;
    let active = true;
    setLoading(true);
    setStatus(null);
    setError("");
    getMonthlyReportReadiness(investorId, monthKey)
      .then((result) => { if (active) setStatus(result); })
      .catch((nextError) => { if (active) setError(nextError.message || "Unable to check monthly readiness."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [investorId, monthKey, refresh]);
  if (!investorId) return null;
  return <section aria-label="Monthly reporting eligibility" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-blue-700">Monthly reporting</p>
        <h2 className="mt-1 font-heading text-xl font-bold text-slate-950">Report readiness check</h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-600">See whether an approved month-end closing is connected to the Wealth Review. The check is read-only and never modifies portfolio data.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-semibold text-slate-700">Reporting month
          <input type="month" value={monthKey} max={lastCompletedMonth()} onChange={(event) => setMonthKey(event.target.value)} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900" />
        </label>
        <button type="button" onClick={() => setRefresh((value) => value + 1)} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800 disabled:opacity-50"><RefreshCcw size={15} className={loading ? "animate-spin" : ""}/> Check again</button>
      </div>
    </div>
    <div className="p-5 sm:p-6">
      {loading ? <div role="status" className="flex items-center gap-2 py-6 text-sm text-slate-600"><Loader2 size={18} className="animate-spin"/> Checking verified financial source...</div> : null}
      {error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">{error}</div> : null}
      {status && !loading ? <>
        <div className={`rounded-xl border p-3 ${status.status === "ready" ? tone.pass : status.status === "review_required" ? tone.review : tone.blocked}`}>
          <div className="flex items-center gap-2 text-sm font-bold">
            {status.status === "ready" ? <CheckCircle2 size={18}/> : <AlertTriangle size={18}/>}
            {status.status === "ready" ? "Financial source available" : status.status === "review_required" ? "Opening baseline needs review" : "Report source blocked"}
          </div>
          <p className="mt-1 text-xs leading-5">{status.message}</p>
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {(status.checks || []).map((check) => <div key={check.id} className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
            {check.status === "pass" ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600"/> : check.status === "unknown" ? <CircleHelp size={17} className="mt-0.5 shrink-0 text-slate-400"/> : <AlertTriangle size={17} className={`mt-0.5 shrink-0 ${check.status === "blocked" ? "text-red-600" : "text-amber-600"}`}/>}
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-slate-900">{check.label}</p><span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${tone[check.status] || tone.unknown}`}>{statusName[check.status] || "Check"}</span></div><p className="mt-1 text-xs leading-5 text-slate-600">{check.detail}</p></div>
          </div>)}
        </div>
        {status.sourceIssues?.length ? <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"><p className="font-bold">{status.financialSourceReady ? "Earlier daily archive differences (retained for audit)" : "Issues in original source records"}</p>{status.sourceIssues.map((issue, index) => <p className="mt-1" key={`${issue.code}-${index}`}>{String(issue.source || "Portfolio").replaceAll("_", " ")}: {issue.code === "non_closing_archive_variance" ? "Same NAV date, different earlier daily portfolio totals; this does not replace the approved later closing. Check transaction history." : issue.code} {issue.valuationDate ? `(${issue.valuationDate})` : ""}</p>)}</div> : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-3">
          <div className="min-w-0"><p className="text-xs font-bold text-slate-900">Next action</p><p className="mt-1 text-xs leading-5 text-slate-600">{status.nextAction}</p>{status.selectedSnapshot?.date ? <p className="mt-1 text-[11px] text-slate-500">Selected closing date: {status.selectedSnapshot.date} · {status.selectedSnapshot.mode || "Portfolio Master"}</p> : null}</div>
          {status.financialSourceReady ? <Link className="shrink-0 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800" href={`/reports/create?investorId=${encodeURIComponent(investorId)}&month=${encodeURIComponent(monthKey)}`}>Open Monthly Review</Link> : null}
        </div>
      </> : null}
      <p className="mt-3 text-[11px] text-slate-500">A passing financial source does not automatically approve report commentary, or PDF publication. The normal final controls remain mandatory.</p>
    </div>
  </section>;
}

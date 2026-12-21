"use client";

import { useEffect, useState } from "react";
import { addCalendarDays } from "@/lib/portfolioMonthlyClose";
import Button from "@/components/ui/Button";
import { getManualMonthlyReportPolicy, saveManualMonthlyReportPolicy } from "@/services/portfolioService";
import { businessDateParts } from "@/lib/utils/date";

function previousMonth() {
  const { year, month } = businessDateParts();
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

export default function GlobalMonthlyReportingSettings() {
  const [month, setMonth] = useState(previousMonth);
  const [policy, setPolicy] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setPolicy(null); setDirty(false); setError(""); setMessage("");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return () => { active = false; };
    Promise.resolve().then(() => getManualMonthlyReportPolicy(month)).then(data => {
      if (active) { setPolicy(data.policy); setCanEdit(data.canEdit); }
    }).catch(e => { if (active) setError(e.message || "Unable to load the reporting policy."); });
    return () => { active = false; };
  }, [month]);
  function change(key, value) { setPolicy(p => ({ ...p, [key]: value })); setDirty(true); setMessage(""); setError(""); }
  async function save() {
    if (busy || !canEdit || !policy || policy.monthKey !== month) return;
    setBusy(true); setError(""); setMessage("");
    try { const data = await saveManualMonthlyReportPolicy({ ...policy, mode: "flexible", valuationFromDate: `${month}-01`, generationOpens: policy.generationOpens || addCalendarDays(policy.cutoffDate,1), generationTargetEnd: policy.generationTargetEnd || addCalendarDays(policy.cutoffDate,7) }); setPolicy(data.policy); setDirty(false); setMessage("Global reporting cutoff saved. Generate reports from the saved portfolio."); }
    catch (e) { setError(e.message || "Unable to save the reporting policy."); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5">
    <div><h2 className="font-heading text-xl font-bold text-slate-950">Monthly Reporting</h2><p className="mt-1 text-sm text-slate-600">Manage the portfolio valuation cutoff for each reporting month. No investor-specific settings are needed.</p></div>
    <label className="grid max-w-xs gap-1 text-sm font-semibold">Reporting month<input className="rounded-lg border border-slate-200 p-2" type="month" value={month} disabled={busy} onChange={e => setMonth(e.target.value)} /></label>
    {error ? <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
    {message ? <p role="status" className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}
    {!policy && !error ? <p className="text-sm text-slate-500">Loading reporting policy…</p> : null}
    {policy ? <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
      <p className="text-slate-600">These dates apply to every investor for this reporting month. Investments and withdrawals are included by their actual calendar-month dates.</p>
      <label className="grid gap-1 font-semibold">Portfolio valuation cutoff<input className="rounded-md border border-slate-200 bg-white p-2" type="date" min={`${month}-01`} max={policy.cutoffDate} value={policy.valuationCutoffDate} disabled={!canEdit || busy} onChange={e=>change("valuationCutoffDate",e.target.value)} /></label>
      <label className="grid gap-1 font-semibold">Preparation starts<input className="rounded-md border border-slate-200 bg-white p-2" type="date" min={addCalendarDays(policy.cutoffDate,1)} value={policy.generationOpens || addCalendarDays(policy.cutoffDate,1)} disabled={!canEdit || busy} onChange={e=>change("generationOpens",e.target.value)} /></label>
      <label className="grid gap-1 font-semibold">Preparation target date<input className="rounded-md border border-slate-200 bg-white p-2" type="date" min={policy.generationOpens || addCalendarDays(policy.cutoffDate,1)} value={policy.generationTargetEnd || addCalendarDays(policy.cutoffDate,7)} disabled={!canEdit || busy} onChange={e=>change("generationTargetEnd",e.target.value)} /></label>
      <p className="text-xs text-slate-500">The target date is not a lock. Reports for earlier months remain available. A changed cutoff never rewrites published reports.</p>
      {canEdit && (dirty || policy.scope !== "global") ? <Button type="button" disabled={busy} onClick={save}>Save reporting settings</Button> : null}
      {!canEdit ? <p className="text-xs text-slate-500">Only Super Admin can change these dates.</p> : null}
    </div> : null}
  </section>;
}

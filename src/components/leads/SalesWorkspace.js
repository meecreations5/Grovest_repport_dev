"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, ArrowUpRight, CalendarClock, CheckCircle2, FileCheck2, Filter, Search, TrendingUp, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";

const fmt=n=>Number(n||0).toLocaleString("en-IN");
const labels={cross_sell:"Cross-sell",upsell:"Upsell",new_requirement:"New requirement",new_acquisition:"New acquisition"};
function Stat({icon:Icon,label,value,helper,emphasis=false}){
 return <article className={`rounded-2xl border p-4 shadow-sm ${emphasis?"border-blue-200 bg-blue-50/70":"border-slate-200 bg-white"}`}>
  <div className="flex items-center justify-between"><p className="text-xs font-semibold text-slate-500">{label}</p><Icon size={18} className={emphasis?"text-blue-700":"text-slate-400"}/></div>
  <p className="mt-3 font-heading text-3xl font-black text-slate-950">{value}</p><p className="mt-1 text-xs leading-5 text-slate-500">{helper}</p>
 </article>;
}
export default function SalesWorkspace(){
 const {profile}=useAuth();const [leads,setLeads]=useState([]),[summary,setSummary]=useState(null),
 [truncated,setTruncated]=useState(false),[listTruncated,setListTruncated]=useState(false),[restricted,setRestricted]=useState(true),[proposalSummary,setProposalSummary]=useState(null),
 [loading,setLoading]=useState(true),[error,setError]=useState(""),[q,setQ]=useState(""),[kind,setKind]=useState("all"),[status,setStatus]=useState("all");
 useEffect(()=>{
  if(!profile)return;let alive=true;setLoading(true);setError("");
  const admin=["super_admin","admin"].includes(profile.role),head=profile.salesEnabled===true&&profile.salesDesignation==="head";
  const analyticsQuery=admin?"?ownerUid=all":head?"?scope=team":"";
  const listUrl=["sales","business_consultant"].includes(profile.role)
    ?`/api/crm/workspace/leads?ownerUid=${encodeURIComponent(profile.id)}&limit=100`
    :"/api/crm/leads?scope=team";
  authenticatedApiHeaders().then(async headers=>{
    const [a,l,p]=await Promise.all([fetch(`/api/crm/workspace/analytics${analyticsQuery}`,{headers}),fetch(listUrl,{headers}),
      fetch(`/api/crm/workspace/proposals/overview?scope=${admin?"company":"mine"}`,{headers}).catch(()=>null)]);
    const aj=await a.json(),lj=await l.json(),pj=p?.ok?await p.json():null;if(!a.ok)throw new Error(aj.error||"Business reporting unavailable.");
    if(!l.ok)throw new Error(lj.error||"Lead list unavailable.");return {aj,lj,pj};
  }).then(({aj,lj,pj})=>{if(!alive)return;setProposalSummary(pj);setSummary(aj.summary);setTruncated(aj.truncated===true);setRestricted(aj.financialMetricsRestricted===true);
    setLeads(lj.leads||[]);setListTruncated(Boolean(lj.nextCursor)||Number(lj.total||0)>(lj.leads||[]).length);
  }).catch(e=>{if(alive)setError(e.message)}).finally(()=>{if(alive)setLoading(false)});
  return()=>{alive=false};
 },[profile?.id,profile?.role,profile?.salesDesignation,profile?.salesEnabled]);
 const rows=useMemo(()=>leads.filter(l=>{
  if(kind!=="all"&&(l.leadType||"new_prospect")!==kind)return false;
  if(status!=="all"&&l.status!==status)return false;
  return !q||[l.fullName,l.leadCode,l.serviceType,l.salesOwnerName].some(v=>String(v||"").toLowerCase().includes(q.toLowerCase()));
 }),[leads,q,kind,status]);
 const stages=useMemo(()=>[...new Set(leads.map(l=>l.status).filter(Boolean))].sort(),[leads]);
 const products=Object.entries(summary?.products||{}).sort((a,b)=>b[1].total-a[1].total);
 const closed=summary?.crmConversions??0;
 return <div className="grid gap-5 pb-6">
  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">GrowVest · Business Intelligence</p>
    <h2 className="mt-1 font-heading text-xl font-black text-slate-950">One clear view of your business</h2><p className="mt-1 text-sm text-slate-500">CRM closures and source-verified product business are tracked separately.</p></div>
    <Link href="/leads/create" className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white">Create Lead <ArrowUpRight size={16}/></Link></div>
   {truncated?<p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Reporting reached the 10,000 lead limit. Financial and conversion totals are incomplete.</p>:null}
   {error?<p role="alert" className="mt-3 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>:null}
   {loading?<p className="mt-4 text-sm text-slate-500">Loading business performance…</p>:null}
   {summary?<>
    <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
     <Stat icon={Users} label="Total leads" value={fmt(summary.total)} helper="New prospects and existing investor leads"/>
     <Stat icon={Activity} label="Active opportunities" value={fmt(summary.open)} helper="Not yet closed or verified"/>
     <Stat icon={CheckCircle2} label="CRM closures" value={fmt(closed)} helper="Leads marked Converted. Not proof of purchase."/>
     <Stat icon={FileCheck2} label="Verified product business" value={fmt(summary.verifiedBusinessConversions)} helper="Confirmed from linked purchase, policy or service evidence" emphasis/>
     <Stat icon={TrendingUp} label="New investors acquired" value={fmt(summary.newInvestorAcquisitions)} helper="Unique new-investor conversions in this lead set"/>
     <Stat icon={CalendarClock} label="Overdue / due follow-ups" value={fmt(summary.pendingFollowUps)} helper="Full authorised reporting scope"/>
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
     <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><h3 className="text-sm font-bold">Pipeline by product</h3><p className="mt-1 text-xs text-slate-500">Confirmed CRM outcomes are not the same as verified monetary business.</p>
      <div className="mt-4 grid gap-3">{products.length?products.map(([name,v])=><div key={name}><div className="flex items-center justify-between gap-2 text-xs"><span className="font-semibold text-slate-700">{name}</span><span className="text-slate-500">{v.converted} / {v.total} CRM outcomes</span></div>
       <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-cyan-500" style={{width:`${v.total?Math.min(100,v.converted/v.total*100):0}%`}}/></div></div>):<p className="text-xs text-slate-500">No records yet.</p>}</div>
     </section>
     <section className="rounded-2xl border border-slate-200 bg-white p-4"><h3 className="text-sm font-bold">Business type</h3><p className="mt-1 text-xs text-slate-500">Existing investors and new acquisitions stay separate.</p>
      <div className="mt-3 grid gap-2">{Object.entries(summary.nature||{}).map(([name,v])=><div className="flex items-center justify-between rounded-xl bg-slate-50 p-3" key={name}><span className="text-sm font-semibold">{labels[name]||name.replaceAll("_"," ")}</span><span className="text-sm font-bold">{v.total}</span></div>)}</div>
      {summary.unverifiedConvertedLeads>0?<p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{summary.unverifiedConvertedLeads} existing-investor converted lead(s) lack verified fulfilment evidence.</p>:null}
     </section>
    </div>
    {proposalSummary?<section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2"><FileCheck2 size={18} className="text-blue-700"/><h3 className="text-sm font-bold">Proposal workflow</h3></div>
      <p className="mt-1 text-xs text-slate-500">{proposalSummary.notice}{proposalSummary.truncated?" Reporting limit reached; counts incomplete.":""}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Draft",proposalSummary.byStatus?.draft],["Awaiting approval",proposalSummary.byStatus?.in_review],["Approved",proposalSummary.byStatus?.approved],["Shared",proposalSummary.byStatus?.sent]].map(([label,value])=><div key={label} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-bold text-slate-900">{fmt(value)}</p></div>)}</div>
    </section>:null}
    {summary.verifiedMetrics?<section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2"><FileCheck2 size={18} className="text-emerald-700"/><h3 className="text-sm font-bold">Source-verified business values</h3></div>
     <p className="mt-1 text-xs text-slate-500">Admin-only figures. Investment inflow, SIP registration, insurance premium and fees are never combined as one turnover/AUM amount.</p>
     <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(summary.verifiedMetrics.values||{}).map(([name,value])=><div className="rounded-xl bg-slate-50 p-3" key={name}><p className="text-xs text-slate-500">{name.replaceAll("_"," ")}</p><p className="mt-1 text-lg font-bold">₹{fmt(value)}</p></div>)}
      {Object.entries(summary.verifiedMetrics.insurancePremiumByFrequency||{}).map(([frequency,value])=><div key={frequency} className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Insurance premium · {frequency}</p><p className="mt-1 text-lg font-bold">₹{fmt(value)}</p></div>)}</div>
    </section>:<p className="mt-3 rounded-xl border border-dashed p-3 text-xs text-slate-500">Sensitive product-value totals are restricted by your current access profile.</p>}
   </>:null}
  </section>
  <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><summary className="cursor-pointer text-sm font-semibold text-blue-700">Explore supporting lead records (optional)</summary><div className="flex flex-wrap items-center justify-between gap-3">
   <div><h3 className="font-heading text-lg font-bold">Lead pipeline</h3><p className="mt-1 text-xs text-slate-500">Open a lead to manage its next action, proposal and follow-up.</p></div>
   <Link href="/business-workspace" className="text-xs font-bold text-blue-700">Open Business Workspace →</Link></div>
   <div className="mt-4 grid gap-2 md:grid-cols-[1fr_auto_auto]"><label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3"><Search size={16} className="text-slate-400"/><input className="min-h-10 w-full min-w-0 text-sm outline-none" placeholder="Search visible leads" value={q} onChange={e=>setQ(e.target.value)}/></label>
    <label className="flex items-center gap-2 text-xs font-semibold"><Filter size={15}/> <select className="min-h-10 rounded-lg border px-3 text-sm" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">All lead types</option><option value="new_prospect">New prospect</option><option value="existing_investor">Existing investor</option></select></label>
    <select className="min-h-10 rounded-lg border px-3 text-sm" aria-label="Filter by stage" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All stages</option>{stages.map(s=><option key={s}>{s}</option>)}</select></div>
   {listTruncated?<p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">This is a limited lead-list page. Use the authorised reporting summary for wider totals; filters below apply to visible leads only.</p>:null}
   <div className="mt-3 overflow-x-auto"><table className="min-w-[680px] w-full border-separate border-spacing-0 text-sm"><thead><tr className="text-left text-xs font-semibold text-slate-500"><th className="border-b px-3 py-3">Lead</th><th className="border-b px-3 py-3">Business</th><th className="border-b px-3 py-3">Owner</th><th className="border-b px-3 py-3">Stage</th><th className="border-b px-3 py-3">Next action</th></tr></thead>
     <tbody>{rows.map(l=><tr key={l.id} className="hover:bg-slate-50"><td className="border-b border-slate-100 px-3 py-3"><Link href={`/leads/${l.id}`} className="font-bold text-blue-700">{l.leadCode||"Lead"}</Link><p className="mt-1 text-xs text-slate-600">{l.fullName||"Restricted name"}</p></td>
      <td className="border-b border-slate-100 px-3 py-3"><span className="font-semibold">{l.serviceType||"General"}</span><p className="text-xs text-slate-500">{l.leadType==="existing_investor"?"Existing investor":"New prospect"}</p></td>
      <td className="border-b border-slate-100 px-3 py-3 text-slate-600">{l.salesOwnerName||"Assigned owner"}</td>
      <td className="border-b border-slate-100 px-3 py-3"><span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{l.status}</span></td>
      <td className="border-b border-slate-100 px-3 py-3 text-xs text-slate-600">{l.followUpDue?`Due ${l.followUpDue}`:"—"}</td></tr>)}</tbody></table>
    {!rows.length?<p className="p-6 text-center text-sm text-slate-500">No leads match the selected filters.</p>:null}</div>
    <p className="mt-2 text-xs text-slate-500">{rows.length} visible lead(s) · Search and filters do not modify the full report totals.</p>
  </details>
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/40 p-4"><p className="text-sm text-slate-700">Need to act on a lead, proposal or follow-up?</p><Link href="/business-workspace" className="inline-flex items-center gap-1 text-sm font-bold text-blue-700">Open My Workspace <ArrowUpRight size={16}/></Link></div>
 </div>;
}

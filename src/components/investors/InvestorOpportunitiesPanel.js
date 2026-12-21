"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";

export default function InvestorOpportunitiesPanel({ investor }) {
  const { profile } = useAuth();
  const [leads, setLeads] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!investor?.id || !profile) return;
    let live = true;
    setLoading(true);
    authenticatedApiHeaders().then((headers) => fetch(`/api/crm/leads?investorId=${encodeURIComponent(investor.id)}`, { headers }))
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error); return data.leads || []; })
      .then((rows) => { if (live) setLeads(rows); })
      .catch((failure) => { if (live) setError(failure.message || "Unable to load linked leads."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [investor?.id, profile?.id]);
  return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-black text-slate-950">Business Opportunities</h2><p className="mt-1 text-sm text-slate-600">New insurance, investments and service upgrades, linked to this investor without repeat onboarding.</p></div>
      {(["admin", "super_admin"].includes(profile?.role) || profile?.salesEnabled === true) ? <Link href={`/leads/create?investorId=${encodeURIComponent(investor.id)}`} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white"><Plus size={16}/> Create Lead</Link> : null}
    </div>
    {loading ? <p className="text-sm text-slate-500">Loading linked leads...</p> : null}
    {error ? <p className="text-sm text-red-600">{error}</p> : null}
    {!loading && !error && !leads.length ? <p className="text-sm text-slate-500">No additional business leads created yet.</p> : null}
    <div className="grid gap-2">{leads.map((lead) => <Link href={`/leads/${lead.id}`} key={lead.id} className="rounded-xl border border-slate-100 p-3 transition hover:bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-bold text-slate-900">{lead.leadCode} · {lead.serviceType}</span><span className="text-xs font-semibold text-blue-700">{lead.status}</span></div>
      <p className="mt-1 text-xs text-slate-500">{String(lead.businessNature || "new_requirement").replace(/_/g, " ")} · Sales Owner: {lead.salesOwnerName || "Unassigned"}</p>
    </Link>)}</div>
  </section>;
}

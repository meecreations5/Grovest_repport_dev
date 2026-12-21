"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";
import { inputClassName } from "@/components/ui/Field";

export default function SalesOwnerPanel({ lead }) {
  const { profile } = useAuth();
  const [staff, setStaff] = useState([]);
  const [owner, setOwner] = useState(lead.salesOwnerUid || lead.assignedAdvisorUid || "");
  const [reason, setReason] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const canAssign = ["admin", "super_admin"].includes(profile?.role)
    || (profile?.salesEnabled && profile.salesDesignation === "head");

  useEffect(() => { setOwner(lead.salesOwnerUid || lead.assignedAdvisorUid || ""); }, [lead.id, lead.salesOwnerUid, lead.assignedAdvisorUid]);
  useEffect(() => {
    if (!canAssign) return;
    let live = true;
    authenticatedApiHeaders().then((headers) => fetch("/api/crm/staff", { headers }))
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error); return data.staff || []; })
      .then((rows) => { if (live) setStaff(rows); })
      .catch((error) => { if (live) setMessage(error.message || "Sales staff could not be loaded."); });
    return () => { live = false; };
  }, [canAssign]);

  async function reassign(event) {
    event.preventDefault();
    setWorking(true); setMessage("");
    try {
      const response = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}/assign`, {
        method: "POST",
        headers: await authenticatedApiHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ salesOwnerUid: owner, reason })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Reassignment failed.");
      setReason("");
      setMessage("Sales Owner updated. Relationship Advisor was not changed.");
    } catch (error) { setMessage(error.message || "Unable to update Sales Owner."); }
    finally { setWorking(false); }
  }

  return <section className="grid gap-3">
    <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Sales accountability</p>
    <p className="text-sm text-slate-700">Sales Owner: <strong>{lead.salesOwnerName || lead.assignedAdvisorName || "Unassigned"}</strong></p>
    <p className="text-xs text-slate-500">Relationship Advisor: {lead.relationshipAdvisorName || lead.assignedAdvisorName || "Unassigned"}. Reassigning Sales never transfers the investor.</p>
    {canAssign && lead.status !== "CONVERTED" ? <form className="grid gap-2" onSubmit={reassign}>
      <select className={inputClassName} value={owner} onChange={(event) => setOwner(event.target.value)}>
        {!staff.some((item) => item.id === owner) ? <option value={owner}>{lead.salesOwnerName || "Current owner"}</option> : null}
        {staff.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}
      </select>
      <input className={inputClassName} placeholder="Reason for reassignment" value={reason} onChange={(event) => setReason(event.target.value)} />
      <button type="submit" disabled={working || !owner || owner === (lead.salesOwnerUid || lead.assignedAdvisorUid) || reason.trim().length < 5} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{working ? "Saving..." : "Reassign Sales Owner"}</button>
    </form> : null}
    {message ? <p className="text-xs text-slate-600" role="status">{message}</p> : null}
  </section>;
}

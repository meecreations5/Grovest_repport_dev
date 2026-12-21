"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";
import { inputClassName } from "@/components/ui/Field";
import { isLeadBusinessVerified, leadTypeOf } from "@/lib/constants/lead";

export default function InsuranceBusinessVerification({ lead }) {
  const { profile } = useAuth();
  const [policies, setPolicies] = useState([]);
  const [policyId, setPolicyId] = useState("");
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const isExistingInsurance = leadTypeOf(lead) === "existing_investor" && lead.serviceType === "Insurance Planning";
  const canVerify = ["admin", "super_admin"].includes(profile?.role);
  const verified = isLeadBusinessVerified(lead);

  useEffect(() => {
    if (!isExistingInsurance || !canVerify || verified || !lead.linkedInvestorId) return;
    let live = true;
    authenticatedApiHeaders().then((headers) => fetch(`/api/insurance?investorId=${encodeURIComponent(lead.linkedInvestorId)}`, { headers }))
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error); return body.policies || []; })
      .then((rows) => { if (live) setPolicies(rows.filter((item) => item.policyNumber && !["Cancelled", "Lapsed", "Expired", "Renewed", "Claimed / Closed"].includes(item.policyStatus))); })
      .catch((error) => { if (live) setMessage(error.message || "Unable to load issued policies."); });
    return () => { live = false; };
  }, [isExistingInsurance, canVerify, verified, lead.linkedInvestorId]);

  if (!isExistingInsurance) return null;
  if (verified) return <p className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">Business verified against policy {lead.fulfilmentReferenceId}. The original investor profile remains unchanged.</p>;
  return <section className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4">
    <p className="text-sm font-bold text-slate-900">Insurance Fulfilment</p>
    <p className="text-xs text-slate-700">Acceptance is not a verified sale. First issue the policy in the investor's Insurance & Protection module. Admin can then link the actual policy here.</p>
    {canVerify ? <>
      <select className={inputClassName} value={policyId} onChange={(event) => setPolicyId(event.target.value)}>
        <option value="">Select an issued policy</option>
        {policies.map((policy) => <option value={policy.id} key={policy.id}>{policy.productName || policy.insuranceType} · {policy.policyNumber}</option>)}
      </select>
      <button type="button" disabled={working || !policyId || lead.status !== "COMMITTED — PENDING"} onClick={async () => {
        setWorking(true); setMessage("");
        try {
          const response = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}/verify`, {
            method: "POST", headers: await authenticatedApiHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ policyId })
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Verification failed.");
          setMessage("Verified conversion recorded once.");
        } catch (error) { setMessage(error.message || "Unable to verify business."); }
        finally { setWorking(false); }
      }} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{working ? "Verifying..." : "Verify Issued Policy & Close Lead"}</button>
      {lead.status !== "COMMITTED — PENDING" ? <p className="text-xs font-semibold text-amber-800">First move the lead to COMMITTED — PENDING after customer acceptance.</p> : null}
    </> : null}
    {message ? <p role="status" className="text-xs text-slate-700">{message}</p> : null}
  </section>;
}

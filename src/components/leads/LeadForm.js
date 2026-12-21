"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Save } from "lucide-react";
import { leadSchema } from "@/lib/validation/leadSchema";
import { BUSINESS_METRICS, BUSINESS_NATURES, LEAD_SOURCES, LEAD_STATUSES, LEAD_TYPES, SERVICE_TYPES, isLeadConvertedSafely, leadTypeOf } from "@/lib/constants/lead";
import { createLead, getActiveAdvisors, updateLeadDetails } from "@/services/leadService";
import { useAuth } from "@/contexts/AuthContext";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Field, inputClassName } from "@/components/ui/Field";
import { businessDateKey } from "@/lib/utils/date";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";

const today = businessDateKey();
const currentTime = new Date().toTimeString().slice(0, 5);

const initialValues = {
  fullName: "",
  contactNo: "",
  email: "",
  leadType: "new_prospect",
  linkedInvestorId: "",
  businessNature: "",
  productSubtype: "",
  relatedProductId: "",
  expectedCloseDate: "",
  estimatedBusinessAmount: "",
  estimatedBusinessMetric: "none",
  salesOwnerUid: "",
  leadSource: "Referral",
  referrer: "",
  dateReceived: today,
  timeReceived: currentTime,
  assignedAdvisorUid: "",
  assignedAdvisorName: "",
  status: "NEW",
  qualificationScore: "",
  serviceType: "Financial Planning",
  amount: "",
  purposeOfInvestment: "",
  followUpDue: "",
  notes: ""
};

export default function LeadForm({ lead = null, initialInvestorId = "" }) {
  const router = useRouter();
  const { profile } = useAuth();
  const editing = Boolean(lead?.id);
  const [values, setValues] = useState(() => lead ? {
    fullName: lead.fullName || "",
    contactNo: lead.contactNo || "",
    email: lead.email || "",
    leadType: leadTypeOf(lead),
    linkedInvestorId: lead.linkedInvestorId || "",
    businessNature: lead.businessNature || "",
    productSubtype: lead.productSubtype || "",
    relatedProductId: lead.relatedProductId || "",
    expectedCloseDate: lead.expectedCloseDate || "",
    estimatedBusinessAmount: lead.estimatedBusinessAmount ?? "",
    estimatedBusinessMetric: lead.estimatedBusinessMetric || "none",
    salesOwnerUid: lead.salesOwnerUid || lead.assignedAdvisorUid || "",
    leadSource: lead.leadSource || "Referral",
    referrer: lead.referrer || "",
    dateReceived: lead.dateReceived || today,
    timeReceived: lead.timeReceived || currentTime,
    assignedAdvisorUid: lead.assignedAdvisorUid || "",
    assignedAdvisorName: lead.assignedAdvisorName || "",
    status: lead.status || "NEW",
    qualificationScore: lead.qualificationScore ?? "",
    serviceType: lead.serviceType || "Financial Planning",
    amount: lead.amount ?? "",
    purposeOfInvestment: lead.purposeOfInvestment || "",
    followUpDue: lead.followUpDue || "",
    notes: lead.notes || lead.nextAction || ""
  } : initialValues);
  const [advisors, setAdvisors] = useState([]);
  const [salesStaff, setSalesStaff] = useState([]);
  const [investorSearch, setInvestorSearch] = useState("");
  const [investorMatches, setInvestorMatches] = useState([]);
  const [selectedInvestor, setSelectedInvestor] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!profile) return;
    authenticatedApiHeaders().then((headers) => fetch("/api/crm/staff", { headers }))
      .then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error); return body.staff || []; })
      .then((items) => { setSalesStaff(items); setValues((current) => ({ ...current, salesOwnerUid: current.salesOwnerUid || (items.some((item) => item.id === profile.id) ? profile.id : "") })); })
      .catch(() => setFormError("Unable to load eligible Sales Owners."));
    if (profile.role === "advisor") {
      setAdvisors([profile]);
      setValues((current) => ({ ...current, assignedAdvisorUid: current.assignedAdvisorUid || profile.id, assignedAdvisorName: current.assignedAdvisorName || profile.fullName }));
      return;
    }

    getActiveAdvisors()
      .then((items) => {
        if (lead?.assignedAdvisorUid && !items.some((item) => item.id === lead.assignedAdvisorUid)) {
          setAdvisors([{ id: lead.assignedAdvisorUid, fullName: lead.assignedAdvisorName || "Current advisor" }, ...items]);
        } else {
          setAdvisors(items);
        }
      })
      .catch(() => setFormError("Unable to load advisors. Check Firestore access and indexes."));
  }, [profile, lead]);

  useEffect(() => {
    if (editing || !initialInvestorId || !profile) return;
    let active = true;
    authenticatedApiHeaders().then((headers) => fetch(`/api/crm/investors?id=${encodeURIComponent(initialInvestorId)}`, { headers }))
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error); return result.investors?.[0]; })
      .then((investor) => {
        if (!active) return;
        if (!investor) throw new Error("Investor is unavailable or outside your access scope.");
        chooseInvestor(investor);
      })
      .catch((error) => { if (active) setFormError(error.message || "Unable to link investor."); });
    return () => { active = false; };
  // Link is fixed for this create navigation, not re-applied on typing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialInvestorId, profile?.id, editing]);

  useEffect(() => {
    if (!profile || editing || values.leadType !== "existing_investor" || investorSearch.trim().length < 2) {
      setInvestorMatches([]);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      authenticatedApiHeaders().then((headers) => fetch(`/api/crm/investors?q=${encodeURIComponent(investorSearch.trim())}`, { headers }))
        .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error); return result.investors || []; })
        .then((items) => { if (active) setInvestorMatches(items); })
        .catch((error) => { if (active) setFormError(error.message || "Unable to search investors."); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [investorSearch, profile?.id, editing, values.leadType]);

  function chooseInvestor(investor) {
    setSelectedInvestor(investor);
    setInvestorSearch("");
    setInvestorMatches([]);
    setValues((current) => ({
      ...current,
      leadType: "existing_investor",
      linkedInvestorId: investor.id,
      fullName: investor.fullName || "",
      contactNo: investor.contactNo || "",
      email: investor.email || "",
      assignedAdvisorUid: investor.advisorUid || "",
      assignedAdvisorName: investor.advisorName || "",
      leadSource: current.leadSource === "Referral" ? "Existing Client" : current.leadSource
    }));
    setErrors({});
  }

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError("");
    if (initialInvestorId && values.linkedInvestorId !== initialInvestorId) {
      setFormError("The investor link has not loaded. Please select the correct existing investor before saving.");
      return;
    }
    const selectedAdvisor = advisors.find((item) => item.id === values.assignedAdvisorUid);
    const payload = { ...values, assignedAdvisorName: selectedAdvisor?.fullName || values.assignedAdvisorName };
    if (payload.status === "CONVERTED" && !isLeadConvertedSafely(lead)) {
      setFormError("Conversion requires a completed assessment or separately verified existing-investor business.");
      return;
    }

    const result = leadSchema.safeParse(payload);
    if (!result.success) {
      const fieldErrors = {};
      for (const issue of result.error.issues) fieldErrors[issue.path[0]] = issue.message;
      setErrors(fieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      if (editing) {
        await updateLeadDetails(lead, result.data, profile);
        router.push(`/leads/${lead.id}`);
      } else {
        const leadRef = await createLead(result.data, profile);
        router.push(`/leads/${leadRef.id}`);
      }
    } catch (error) {
      console.error(error);
      const action = editing ? "updated" : "created";
      const code = String(error?.code || "").replace(/^firestore\//, "");
      const messages = {
        "permission-denied": "Your account does not have permission to save this lead. Ask a Super Admin to verify your active role and deploy the latest Firestore rules.",
        "invalid-argument": "The lead contains an invalid or unsupported field value. Refresh the page and try again.",
        "failed-precondition": "Firestore requires an updated configuration or index before this lead can be saved.",
        unavailable: "Firebase is temporarily unavailable. Check your internet connection and try again."
      };
      setFormError(messages[code] || `Lead could not be ${action}. ${error?.message || "Please try again."}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      {formError ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{formError}</div> : null}

      <Card className="p-5 sm:p-7">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Lead identity</p>
          <h2 className="mt-1 text-xl font-bold text-slate-950">Contact and source information</h2>
        </div>
        <div className="mb-5 grid gap-4 md:grid-cols-2">
          <Field label="Lead Type" required error={errors.leadType}>
            <select className={inputClassName} value={values.leadType} disabled={editing || Boolean(initialInvestorId)} onChange={(event) => {
              const selected = event.target.value;
              setSelectedInvestor(null);
              setInvestorSearch("");
              setValues((current) => ({ ...current, leadType: selected, linkedInvestorId: "", businessNature: "", fullName: "", contactNo: "", email: "", assignedAdvisorUid: selected === "new_prospect" ? profile?.id || "" : "", assignedAdvisorName: selected === "new_prospect" ? profile?.fullName || "" : "" }));
            }}>
              {LEAD_TYPES.map((item) => <option key={item} value={item}>{item === "existing_investor" ? "Existing Investor" : "New Prospect"}</option>)}
            </select>
          </Field>
          {values.leadType === "existing_investor" ? <div className="grid gap-2">
            <Field label="Linked Existing Investor" required error={errors.linkedInvestorId}>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
                {selectedInvestor?.fullName || (values.linkedInvestorId ? `${values.fullName} · ${values.linkedInvestorId}` : "No investor selected")}
              </div>
            </Field>
            {!editing && !initialInvestorId ? <>
              <input className={inputClassName} value={investorSearch} onChange={(event) => setInvestorSearch(event.target.value)} placeholder="Search own investors: name, code, phone" />
              {investorMatches.length ? <div className="max-h-48 overflow-auto rounded-xl border border-slate-200 bg-white">
                {investorMatches.map((item) => <button key={item.id} type="button" onClick={() => chooseInvestor(item)} className="block w-full border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-blue-50">{item.fullName} · {item.clientCode} <span className="text-slate-400">{item.contactNo}</span></button>)}
              </div> : null}
            </> : null}
          </div> : null}
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Full name" required error={errors.fullName}>
            <input className={inputClassName} disabled={values.leadType === "existing_investor"} value={values.fullName} onChange={(e) => update("fullName", e.target.value)} placeholder="Investor or prospect name" />
          </Field>
          <Field label="Contact number" required error={errors.contactNo}>
            <input className={inputClassName} disabled={values.leadType === "existing_investor"} value={values.contactNo} onChange={(e) => update("contactNo", e.target.value.replace(/[^0-9+]/g, ""))} placeholder="10-digit mobile number" />
          </Field>
          <Field label="Email" error={errors.email}>
            <input className={inputClassName} disabled={values.leadType === "existing_investor"} type="email" value={values.email} onChange={(e) => update("email", e.target.value)} placeholder="name@example.com" />
          </Field>
          <Field label="Lead source" required error={errors.leadSource}>
            <select className={inputClassName} value={values.leadSource} onChange={(e) => update("leadSource", e.target.value)}>
              {LEAD_SOURCES.map((option) => <option key={option}>{option}</option>)}
            </select>
          </Field>
          <Field label="Referrer">
            <input className={inputClassName} value={values.referrer} onChange={(e) => update("referrer", e.target.value)} placeholder="Referrer name" />
          </Field>
          <Field label="Relationship Advisor" required error={errors.assignedAdvisorUid}>
            <select className={inputClassName} value={values.assignedAdvisorUid} onChange={(e) => update("assignedAdvisorUid", e.target.value)} disabled={profile?.role === "advisor" || values.leadType === "existing_investor"}>
              <option value="">Select advisor</option>
              {advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card className="p-5 sm:p-7">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Opportunity</p>
          <h2 className="mt-1 text-xl font-bold text-slate-950">Requirement and pipeline position</h2>
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {values.leadType === "existing_investor" ? <Field label="Business Nature" required error={errors.businessNature}>
            <select className={inputClassName} value={values.businessNature} onChange={(event) => update("businessNature", event.target.value)}>
              <option value="">Select business nature</option>
              {BUSINESS_NATURES.map((value) => <option key={value} value={value}>{value === "cross_sell" ? "Cross-Sell" : value === "upsell" ? "Upsell / Top-Up" : "New Requirement"}</option>)}
            </select>
          </Field> : null}
          <Field label="Sales Owner" required error={errors.salesOwnerUid}>
            <select className={inputClassName} value={values.salesOwnerUid} disabled={editing} onChange={(event) => update("salesOwnerUid", event.target.value)}>
              <option value="">Select lead owner</option>
              {salesStaff.filter((person) => values.leadType !== "existing_investor" || person.salesEnabled).map((person) => <option value={person.id} key={person.id}>{person.fullName}{person.salesDesignation === "head" ? " · Sales Head" : person.salesDesignation === "executive" ? " · Sales Executive" : ""}</option>)}
              {editing && values.salesOwnerUid && !salesStaff.some((person) => person.id === values.salesOwnerUid) ? <option value={values.salesOwnerUid}>{lead?.salesOwnerName || lead?.assignedAdvisorName || "Existing owner"}</option> : null}
            </select>
          </Field>
          <Field label="Date received" required error={errors.dateReceived}>
            <input className={inputClassName} type="date" value={values.dateReceived} onChange={(e) => update("dateReceived", e.target.value)} />
          </Field>
          <Field label="Time received" required error={errors.timeReceived}>
            <input className={inputClassName} type="time" value={values.timeReceived} onChange={(e) => update("timeReceived", e.target.value)} />
          </Field>
          <Field label="Status" required error={errors.status}>
            <select className={`${inputClassName} ${editing ? "bg-slate-100 text-slate-500" : ""}`} value={values.status} disabled={editing} onChange={(e) => update("status", e.target.value)}>
              {LEAD_STATUSES.map((option) => <option key={option}>{option}</option>)}
            </select>
          </Field>
          <Field label="Service type" required error={errors.serviceType}>
            <select className={inputClassName} value={values.serviceType} onChange={(e) => update("serviceType", e.target.value)}>
              {SERVICE_TYPES.map((option) => <option key={option}>{option}</option>)}
            </select>
          </Field>
          <Field label="Indicative amount (₹)">
            <input className={inputClassName} type="number" min="0" value={values.amount} onChange={(e) => update("amount", e.target.value)} placeholder="0" />
          </Field>
          <Field label="Product / Service Detail">
            <input className={inputClassName} value={values.productSubtype} onChange={(event) => update("productSubtype", event.target.value)} placeholder="Term Insurance, SIP Increase, PMS..." />
          </Field>
          {values.leadType === "existing_investor" ? <>
            <Field label="Estimated Business Amount (₹)" error={errors.estimatedBusinessAmount}>
              <input className={inputClassName} type="number" min="0" value={values.estimatedBusinessAmount} onChange={(event) => update("estimatedBusinessAmount", event.target.value)} />
            </Field>
            <Field label="Business Metric">
              <select className={inputClassName} value={values.estimatedBusinessMetric} onChange={(event) => update("estimatedBusinessMetric", event.target.value)}>
                {BUSINESS_METRICS.map((value) => <option key={value} value={value}>{value.replace(/_/g, " ")}</option>)}
              </select>
            </Field>
            <Field label="Expected Closure">
              <input className={inputClassName} type="date" value={values.expectedCloseDate} onChange={(event) => update("expectedCloseDate", event.target.value)} />
            </Field>
            <Field label="Related Existing Product ID" hint="For upgrades where applicable">
              <input className={inputClassName} value={values.relatedProductId} onChange={(event) => update("relatedProductId", event.target.value)} />
            </Field>
          </> : null}
          <Field label="Qualification score" hint="SOP score from 0 to 5">
            <input className={inputClassName} type="number" min="0" max="5" step="0.5" value={values.qualificationScore} onChange={(e) => update("qualificationScore", e.target.value)} placeholder="0–5" />
          </Field>
          <Field label="Purpose of investment" error={errors.purposeOfInvestment}>
            <input className={inputClassName} value={values.purposeOfInvestment} onChange={(e) => update("purposeOfInvestment", e.target.value)} placeholder="Savings, retirement, education…" />
          </Field>
          <Field label="Follow-up due">
            <input className={inputClassName} type="date" value={values.followUpDue} onChange={(e) => update("followUpDue", e.target.value)} />
          </Field>
        </div>
        <div className="mt-5">
          <Field label="Notes / next action">
            <textarea className={`${inputClassName} min-h-28 resize-y`} value={values.notes} onChange={(e) => update("notes", e.target.value)} placeholder="Record the immediate next action and context." />
          </Field>
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? <CalendarPlus size={17} className="animate-pulse" /> : <Save size={17} />}
          {submitting ? (editing ? "Saving lead…" : "Creating lead…") : (editing ? "Save lead" : "Create lead")}
        </Button>
      </div>
    </form>
  );
}

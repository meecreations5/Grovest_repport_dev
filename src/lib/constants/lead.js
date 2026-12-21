export const LEAD_STATUSES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "WARM",
  "NOT QUALIFIED",
  "IN PROPOSAL",
  "COMMITTED — PENDING",
  "CONVERTED",
  "LONG FOLLOW-UP",
  "DROPPED",
  "LAPSE — CLIENT SIDE",
  "LAPSE — COMPANY SIDE",
  "RECOVERED"
];

export const LEAD_CLOSURE_STATUSES = [
  "NOT QUALIFIED",
  "DROPPED",
  "LAPSE — CLIENT SIDE",
  "LAPSE — COMPANY SIDE"
];

export function requiresLeadClosureReason(status) {
  return LEAD_CLOSURE_STATUSES.includes(status);
}

export const LEAD_SOURCES = [
  "Referral",
  "Instagram",
  "LinkedIn",
  "Event / Seminar",
  "Walk-in",
  "Website",
  "Investor App Demo",
  "Cold Outreach",
  "Existing Client",
  "Partner",
  "Other"
];

export const SERVICE_TYPES = [
  "Financial Planning",
  "MF/SIP",
  "Portfolio Management",
  "Debt Management",
  "Insurance Planning",
  "Retirement Planning",
  "Tax Planning",
  "Estate Planning",
  "PMS",
  "AIF",
  "Other"
];

export const CONTACT_CHANNELS = [
  "Call",
  "WhatsApp",
  "Email",
  "In Person",
  "Google Meet",
  "Microsoft Teams",
  "Zoom",
  "Other"
];

export const LEAD_TAT_RULES = [
  { step: "Lead Entry", action: "Log in tracker", limitHours: 2 },
  { step: "Lead Entry", action: "Send opening WhatsApp", limitHours: 2 },
  { step: "Qualification", action: "Complete qualification", limitHours: 24 },
  { step: "Consultation", action: "Schedule and complete consultation", limitHours: 48 },
  { step: "Proposal", action: "Deliver proposal", limitHours: 48 },
  { step: "Follow-up", action: "Day 2 check-in", day: 2 },
  { step: "Follow-up", action: "Proposal walk-through call", day: 4 },
  { step: "Follow-up", action: "Soft nudge", day: 7 },
  { step: "Follow-up", action: "Direct conversion call", day: 10 },
  { step: "Conversion", action: "Log final outcome", day: 14 },
  { step: "Conversion", action: "Trigger onboarding SOP", limitHours: 1 }
];

// Additive classifications: never reinterpret a historical lead based on its source.
export const LEAD_TYPES = ["new_prospect", "existing_investor"];
export const BUSINESS_NATURES = ["cross_sell", "upsell", "new_requirement"];
export const BUSINESS_METRICS = ["none", "investment_inflow", "sip_registration", "insurance_premium", "service_revenue"];
export const FULFILMENT_STATUSES = ["not_started", "pending", "verified"];

export function leadTypeOf(lead = {}) {
  return lead?.leadType === "existing_investor" ? "existing_investor" : "new_prospect";
}

export function isLeadBusinessVerified(lead = {}) {
  return leadTypeOf(lead) === "existing_investor"
    && lead.fulfilmentStatus === "verified"
    && Boolean(lead.fulfilmentReferenceId)
    && Boolean(lead.verifiedAt);
}

export function isLeadConvertedSafely(lead = {}) {
  return leadTypeOf(lead) === "existing_investor"
    ? isLeadBusinessVerified(lead)
    : Boolean(lead.convertedInvestorId);
}

import { z } from "zod";
import {
  BUSINESS_METRICS,
  BUSINESS_NATURES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TYPES,
  SERVICE_TYPES
} from "@/lib/constants/lead";

const optionalNumber = z.preprocess(
  (value) => value === "" || value === null || value === undefined ? undefined : value,
  z.coerce.number().finite().min(0).optional()
);

export const leadSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  contactNo: z.string().trim().min(10, "Enter a valid contact number").max(15, "Enter a valid contact number"),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]),
  leadSource: z.enum(LEAD_SOURCES),
  referrer: z.string().trim().optional(),
  dateReceived: z.string().min(1, "Date received is required"),
  timeReceived: z.string().min(1, "Time received is required"),
  assignedAdvisorUid: z.string().min(1, "Relationship advisor is required"),
  assignedAdvisorName: z.string().trim().min(1, "Relationship advisor name is required"),
  salesOwnerUid: z.string().trim().min(1, "Lead owner is required"),
  status: z.enum(LEAD_STATUSES),
  leadType: z.enum(LEAD_TYPES).default("new_prospect"),
  linkedInvestorId: z.string().trim().default(""),
  businessNature: z.union([z.literal(""), z.enum(BUSINESS_NATURES)]).default(""),
  productSubtype: z.string().trim().max(120).default(""),
  relatedProductId: z.string().trim().max(150).default(""),
  estimatedBusinessAmount: optionalNumber,
  estimatedBusinessMetric: z.enum(BUSINESS_METRICS).default("none"),
  expectedCloseDate: z.string().trim().default(""),
  qualificationScore: z.preprocess(
    (value) => value === "" || value === null || value === undefined ? undefined : value,
    z.coerce.number().finite().min(0).max(5).optional()
  ),
  serviceType: z.enum(SERVICE_TYPES),
  amount: optionalNumber,
  purposeOfInvestment: z.string().trim().optional(),
  followUpDue: z.string().optional(),
  notes: z.string().trim().optional()
}).superRefine((lead, context) => {
  if (lead.leadType === "existing_investor") {
    if (!lead.linkedInvestorId) context.addIssue({ code: "custom", path: ["linkedInvestorId"], message: "Choose an existing investor." });
    if (!lead.businessNature) context.addIssue({ code: "custom", path: ["businessNature"], message: "Select cross-sell, upsell or new requirement." });
  } else if (lead.linkedInvestorId || lead.businessNature) {
    context.addIssue({ code: "custom", path: ["leadType"], message: "New prospect leads cannot reference an existing investor." });
  }
});

import { z } from "zod";
import { STAFF_USER_ROLES, USER_STATUSES } from "@/lib/constants/user";

const sharedStaffFields = {
  fullName: z.string().trim().min(2, "Full name is required"),
  role: z.enum(STAFF_USER_ROLES),
  designation: z.string().trim().min(2, "Designation is required"),
  advisorProfileEnabled: z.boolean().optional(),
  advisorCode: z.string().trim().optional(),
  crmAccessProfileId: z.string().trim().optional(),
  salesEnabled: z.boolean().optional(),
  salesDesignation: z.enum(["", "head", "executive"]).optional(),
  reportsToUid: z.string().trim().optional(),
  mobile: z.string().trim().optional(),
  signatureEnabled: z.boolean().optional(),
  emailSignatureHtml: z.string().optional()
};

function validateSalesHierarchy(values, context) {
  if (values.role === "sales" && values.salesEnabled !== true) {
    context.addIssue({code:"custom",path:["salesEnabled"],message:"Sales-only identity requires Sales responsibility."});
  }
  if (values.role === "business_consultant") {
    if(values.salesEnabled||values.advisorProfileEnabled) context.addIssue({code:"custom",path:["role"],message:"Consultant cannot inherit Sales or Advisor financial access."});
    if (!values.reportsToUid) context.addIssue({code:"custom",path:["reportsToUid"],message:"Select an authorised Sales Head to receive referrals."});
    return;
  }
  if (values.role === "sales" && values.advisorProfileEnabled) {
    context.addIssue({code:"custom",path:["advisorProfileEnabled"],message:"Sales-only role cannot be advisor-enabled."});
  }
  if (values.salesEnabled && !values.salesDesignation) {
    context.addIssue({ code: "custom", path: ["salesDesignation"], message: "Choose Sales Head or Sales Executive." });
  }
  if (values.salesEnabled && values.salesDesignation === "executive" && !values.reportsToUid) {
    context.addIssue({ code: "custom", path: ["reportsToUid"], message: "Sales Executive must report to an active Sales Head." });
  }
  if ((!values.salesEnabled || values.salesDesignation !== "executive") && values.reportsToUid) {
    context.addIssue({ code: "custom", path: ["reportsToUid"], message: "Only Sales Executives may have a reporting manager." });
  }
}

export const staffInvitationSchema = z.object({
  ...sharedStaffFields,
  email: z.string().trim().email("Enter a valid Microsoft email")
}).superRefine(validateSalesHierarchy);

export const staffUserUpdateSchema = z.object({
  ...sharedStaffFields,
  status: z.enum(USER_STATUSES)
}).superRefine(validateSalesHierarchy);

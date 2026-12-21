import { USER_ROLES } from "@/lib/constants/roles";

export const STAFF_USER_ROLES = [
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.ADMIN,
  USER_ROLES.ADVISOR,
  USER_ROLES.SALES,
  USER_ROLES.BUSINESS_CONSULTANT
];

export const USER_STATUSES = ["active", "inactive"];

export const STAFF_ROLE_OPTIONS = [
  { value: USER_ROLES.SUPER_ADMIN, label: "Super Admin" },
  { value: USER_ROLES.ADMIN, label: "Admin" },
  { value: USER_ROLES.ADVISOR, label: "Advisor" },
  { value: USER_ROLES.SALES, label: "Sales Only (Restricted)" },
  { value: USER_ROLES.BUSINESS_CONSULTANT, label: "Business Consultant (Restricted)" }
];

export const INVITATION_STATUSES = {
  PENDING: "pending",
  LINKED: "linked",
  CANCELLED: "cancelled"
};

export function normalizeEmail(value = "") {
  return String(value).trim().toLowerCase();
}

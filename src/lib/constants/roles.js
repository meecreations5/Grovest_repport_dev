export const USER_ROLES = {
  SUPER_ADMIN: "super_admin",
  ADMIN: "admin",
  ADVISOR: "advisor",
  SALES: "sales",
  BUSINESS_CONSULTANT: "business_consultant",
  INVESTOR: "investor",
  DEMO_INVESTOR: "demo_investor"
};

export const STAFF_ROLES = [
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.ADMIN,
  USER_ROLES.ADVISOR,
  USER_ROLES.SALES,
  USER_ROLES.BUSINESS_CONSULTANT
];

export const ADMIN_ROLES = [USER_ROLES.SUPER_ADMIN, USER_ROLES.ADMIN];

export const ROLE_LABELS = {
  [USER_ROLES.SUPER_ADMIN]: "Super Admin",
  [USER_ROLES.ADMIN]: "Admin",
  [USER_ROLES.ADVISOR]: "Advisor",
  [USER_ROLES.SALES]: "Sales (Restricted)",
  [USER_ROLES.BUSINESS_CONSULTANT]: "Business Consultant",
  [USER_ROLES.INVESTOR]: "Investor",
  [USER_ROLES.DEMO_INVESTOR]: "Demo Investor"
};

export const ACTIVE_USER_STATUSES = ["active"];

export function isStaffRole(role) {
  return STAFF_ROLES.includes(role);
}

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(role);
}

export function getHomeRouteForRole(role) {
  if ([USER_ROLES.INVESTOR, USER_ROLES.DEMO_INVESTOR].includes(role)) return "/investor/dashboard";
  if ([USER_ROLES.SALES, USER_ROLES.BUSINESS_CONSULTANT].includes(role)) return "/business-workspace";
  return "/dashboard";
}

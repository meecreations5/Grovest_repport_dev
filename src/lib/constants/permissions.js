import { USER_ROLES } from "@/lib/constants/roles";

export const ACCESS_LEVELS = {
  FULL: "full",
  MANAGE: "manage",
  ASSIGNED: "assigned",
  VIEW: "view",
  OWN: "own",
  NONE: "none"
};

export const ACCESS_LEVEL_LABELS = {
  [ACCESS_LEVELS.FULL]: "Full access",
  [ACCESS_LEVELS.MANAGE]: "Manage",
  [ACCESS_LEVELS.ASSIGNED]: "Assigned only",
  [ACCESS_LEVELS.VIEW]: "View / select",
  [ACCESS_LEVELS.OWN]: "Own records",
  [ACCESS_LEVELS.NONE]: "No access"
};

export const PERMISSION_GROUPS = [
  {
    label: "Restricted CRM workspace",
    permissions: [{
      key: "businessWorkspace",
      label: "Business Workspace",
      description: "Scoped lead and consultant referral workspace; financial modules remain inaccessible.",
      access: {
        [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
        [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
        [USER_ROLES.ADVISOR]: ACCESS_LEVELS.FULL,
        [USER_ROLES.SALES]: ACCESS_LEVELS.ASSIGNED,
        [USER_ROLES.BUSINESS_CONSULTANT]: ACCESS_LEVELS.OWN,
        [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
      }
    }]
  },
  {
    label: "Core workspace",
    permissions: [
      {
        key: "dashboard",
        label: "Dashboard",
        description: "Operational and monthly reporting overview.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "leads",
        label: "Leads",
        description: "Create, assign and progress prospective Investor records.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "investors",
        label: "Investors",
        description: "Investor profiles, goals, portfolio and portal access.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.OWN
        }
      },
      {
        key: "assessments",
        label: "Client Assessments",
        description: "Suitability, qualification and conversion workflow.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      }
    ]
  },
  {
    label: "Advisory and reporting",
    permissions: [
      {
        key: "meetings",
        label: "Meetings & MOM",
        description: "Schedule meetings, publish MOM and track actions.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.OWN
        }
      },
      {
        key: "reports",
        label: "Wealth Reviews",
        description: "Create, review, publish and download Opening and Monthly Wealth Reviews.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.OWN
        }
      },
      {
        key: "actions",
        label: "Advisor Follow-up",
        description: "Track investor requests, Advisor recommendations, decisions and completion follow-up.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.OWN
        }
      },
      {
        key: "occasions",
        label: "Birthdays & Occasions",
        description: "Track Investor and family occasions, Advisor reminders and relationship touchpoint completion.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "insurance",
        label: "Insurance & Protection",
        description: "Maintain Investor life, health, vehicle, home and other protection policies, renewals and reminders.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.OWN
        }
      },
      {
        key: "portfolio",
        label: "Daily Portfolio",
        description: "Update and review investor portfolio positions, valuations and daily snapshots.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.OWN
        }
      },
      {
        key: "imports",
        label: "Bulk Data Upload",
        description: "Upload and validate portfolio files for report preparation.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "commentary",
        label: "Monthly Market Note",
        description: "Draft reusable commentary and approve Investor-visible content.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.MANAGE,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "delivery",
        label: "Email & Delivery",
        description: "Send reports and track delivery activity.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "templates",
        label: "Report Templates",
        description: "Manage standard templates and select active report designs.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.MANAGE,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.VIEW,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "servicing",
        label: "Service Requests",
        description: "Manage client queries, monthly updates, reviews and renewal workflows.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.ASSIGNED,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      }
    ]
  },
  {
    label: "Administration",
    permissions: [
      {
        key: "signatures",
        label: "Individual Email Signatures",
        description: "Maintain personal signatures and publish approved communication identities.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.MANAGE,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.OWN,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "users",
        label: "Users & Roles",
        description: "Authorise staff, assign roles and control active access.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.VIEW,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.NONE,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "branding",
        label: "Settings & Branding",
        description: "Manage system settings and publish brand configuration.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.MANAGE,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.NONE,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      },
      {
        key: "audit",
        label: "Access Audit History",
        description: "Review invitations, status changes and role updates.",
        access: {
          [USER_ROLES.SUPER_ADMIN]: ACCESS_LEVELS.FULL,
          [USER_ROLES.ADMIN]: ACCESS_LEVELS.VIEW,
          [USER_ROLES.ADVISOR]: ACCESS_LEVELS.NONE,
          [USER_ROLES.INVESTOR]: ACCESS_LEVELS.NONE
        }
      }
    ]
  }
];

export const ROLE_SUMMARIES = {
  [USER_ROLES.SUPER_ADMIN]: "Full platform control, security administration and publishing authority.",
  [USER_ROLES.ADMIN]: "Operational administration across Investors, reports and content, with limited security changes.",
  [USER_ROLES.ADVISOR]: "Works with assigned leads and Investors, prepares reports and manages advisory communication.",
  [USER_ROLES.SALES]: "Limited sales-only access. Portfolio, KYC, wealth reports, and role administration are denied.",
  [USER_ROLES.BUSINESS_CONSULTANT]: "Own referrals and assigned prospect coordination only. Investor financial data is denied.",
  [USER_ROLES.INVESTOR]: "Secure access to their own profile, reports, meetings, goals and documents only."
};

export const ACCESS_LEVEL_OPTIONS = [
  ACCESS_LEVELS.FULL,
  ACCESS_LEVELS.MANAGE,
  ACCESS_LEVELS.ASSIGNED,
  ACCESS_LEVELS.VIEW,
  ACCESS_LEVELS.OWN,
  ACCESS_LEVELS.NONE
];

export const PERMISSION_KEYS = PERMISSION_GROUPS.flatMap((group) =>
  group.permissions.map((permission) => permission.key)
);

export const PERMISSION_DEFINITIONS = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((group) =>
    group.permissions.map((permission) => [permission.key, permission])
  )
);

export function buildDefaultRolePermissions() {
  const roles = Object.values(USER_ROLES);
  return Object.fromEntries(
    roles.map((role) => [
      role,
      Object.fromEntries(
        PERMISSION_GROUPS.flatMap((group) =>
          group.permissions.map((permission) => [
            permission.key,
            permission.access[role] || ACCESS_LEVELS.NONE
          ])
        )
      )
    ])
  );
}

export const DEFAULT_ROLE_PERMISSIONS = buildDefaultRolePermissions();

function validAccessLevel(value) {
  return ACCESS_LEVEL_OPTIONS.includes(value) ? value : ACCESS_LEVELS.NONE;
}

export function normaliseRolePermissions(value = {}) {
  const defaults = DEFAULT_ROLE_PERMISSIONS;
  return Object.fromEntries(
    Object.values(USER_ROLES).map((role) => [
      role,
      Object.fromEntries(
        PERMISSION_KEYS.map((key) => [
          key,
          ([USER_ROLES.SUPER_ADMIN, USER_ROLES.SALES, USER_ROLES.BUSINESS_CONSULTANT].includes(role))
            ? defaults[role][key]
            : validAccessLevel(value?.[role]?.[key] ?? defaults[role][key])
        ])
      )
    ])
  );
}

// The legacy client-side matrix must never elevate restricted identities.
// Server-side CRM APIs also enforce a separate action and record-scope ceiling.
export function clampRestrictedPermissions(role, permissions = {}) {
  if (![USER_ROLES.SALES, USER_ROLES.BUSINESS_CONSULTANT].includes(role)) return permissions;
  return Object.fromEntries(PERMISSION_KEYS.map((key) => [
    key,
    key === "businessWorkspace"
      ? (role === USER_ROLES.SALES ? ACCESS_LEVELS.ASSIGNED : ACCESS_LEVELS.OWN)
      : ACCESS_LEVELS.NONE
  ]));
}

export function normalisePermissionOverrides(value = {}) {
  return Object.fromEntries(
    Object.entries(value || {})
      .filter(([key, level]) => PERMISSION_KEYS.includes(key) && ACCESS_LEVEL_OPTIONS.includes(level))
  );
}

export function resolveEffectivePermissions(role, rolePermissions = {}, overrides = {}) {
  const normalisedRoles = normaliseRolePermissions(rolePermissions);
  const base = normalisedRoles[role] || Object.fromEntries(PERMISSION_KEYS.map((key) => [key, ACCESS_LEVELS.NONE]));
  const normalisedOverrides = normalisePermissionOverrides(overrides);
  return clampRestrictedPermissions(role, Object.fromEntries(
    PERMISSION_KEYS.map((key) => [key, normalisedOverrides[key] ?? base[key] ?? ACCESS_LEVELS.NONE])
  ));
}

export function canAccessPermission(effectivePermissions = {}, permissionKey) {
  if (!permissionKey) return true;
  return (effectivePermissions[permissionKey] || ACCESS_LEVELS.NONE) !== ACCESS_LEVELS.NONE;
}

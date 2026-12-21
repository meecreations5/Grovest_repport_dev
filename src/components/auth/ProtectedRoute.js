"use client";

import { useEffect, useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/contexts/PermissionContext";
import { NAV_ITEMS } from "@/lib/constants/navigation";
import AuthLoadingScreen from "@/components/auth/AuthLoadingScreen";

const ROUTE_PERMISSIONS = [
  ["/withdrawals", "actions"],
  ["/business-workspace", "businessWorkspace"],
  ["/sales", "businessWorkspace"],
  ["/my-signature", "signatures"],
  ["/users", "users"],
  ["/settings", "branding"],
  ["/report-templates", "templates"],
  ["/market-commentary", "commentary"],
  ["/email-delivery", "delivery"],
  ["/data-imports", "imports"],
  ["/insurance", "insurance"],
  ["/servicing", "servicing"],
  ["/investors", "investors"],
  ["/meetings", "meetings"],
  ["/mom", "meetings"],
  ["/reports", "reports"],
  ["/leads", "leads"],
  ["/dashboard", "dashboard"]
];

function permissionForPath(pathname) {
  return ROUTE_PERMISSIONS.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] || "";
}

export default function ProtectedRoute({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { loading, isAuthenticated, isStaff, isInvestor, profile } = useAuth();
  const { loading: permissionLoading, canAccess } = usePermissions();
  const requiredPermission = permissionForPath(pathname);
  const lacksPermission = Boolean(requiredPermission) && !canAccess(requiredPermission);
  // Guard even pages omitted from the sidebar/permission map (deep links,
  // legacy routes, newly added pages). Restricted identities are CRM-only.
  const restrictedPathDenied = ["sales", "business_consultant"].includes(profile?.role)
    && !(pathname === "/business-workspace" || pathname.startsWith("/business-workspace/")
         || (profile?.role === "sales" && (pathname === "/sales" || pathname.startsWith("/sales/"))));

  const fallbackRoute = useMemo(() => {
    const item = NAV_ITEMS.find((entry) => entry.roles.includes(profile?.role) && canAccess(entry.permission) && (!entry.salesOnly || profile?.salesEnabled || ["super_admin", "admin", "business_consultant", "sales"].includes(profile?.role)));
    return item?.href || "/staff-login";
  }, [canAccess, profile?.role]);

  useEffect(() => {
    if (loading || permissionLoading) return;

    if (!isAuthenticated) {
      router.replace(`/staff-login?next=${encodeURIComponent(pathname)}`);
      return;
    }

    if (isInvestor) {
      router.replace("/investor/dashboard");
      return;
    }

    if (isStaff && (lacksPermission || restrictedPathDenied)) {
      router.replace(fallbackRoute);
    }
  }, [fallbackRoute, isAuthenticated, isInvestor, isStaff, lacksPermission, restrictedPathDenied, loading, pathname, permissionLoading, router]);

  if (loading || permissionLoading || !isAuthenticated || !isStaff || lacksPermission || restrictedPathDenied) {
    return <AuthLoadingScreen />;
  }

  return children;
}

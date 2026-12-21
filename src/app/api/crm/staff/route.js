import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
import { adminDb, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { canAssignSalesOwner, isAdminStaff, salesMemberEligible } from "@/lib/leadOwnership";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    const actor = await verifyLegacyCrmRequest(request, "leads", "read");
    const snapshot = await adminDb.collection("users").where("status", "==", "active").get();
    const staff = snapshot.docs
      .map((item) => ({ uid: item.id, ...item.data() }))
      .filter((user) => salesMemberEligible(user) && canAssignSalesOwner(actor, user))
      .map((user) => ({
        id: user.uid,
        fullName: user.fullName || "Staff member",
        salesEnabled: user.salesEnabled === true,
        salesDesignation: user.salesDesignation || "",
        reportsToUid: user.reportsToUid || "",
        advisorProfileEnabled: user.advisorProfileEnabled === true || user.role === "advisor"
      }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
    return Response.json({ staff, canViewAll: isAdminStaff(actor) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return Response.json({ error: error.message }, { status: appRequestErrorStatus(error, 500) });
  }
}

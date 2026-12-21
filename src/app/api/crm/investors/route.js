import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
import { adminDb, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { canLinkExistingInvestor, isAdminStaff } from "@/lib/leadOwnership";

export const runtime = "nodejs";

function safeIdentity(item) {
  return {
    id: item.id,
    fullName: item.fullName || item.name || "Investor",
    clientCode: item.clientCode || "",
    contactNo: item.contactNo || "",
    email: item.email || "",
    advisorUid: item.assignedAdvisorUid || item.advisorUid || "",
    advisorName: item.assignedAdvisorName || item.advisorName || ""
  };
}

export async function GET(request) {
  try {
    const actor = await verifyLegacyCrmRequest(request, "investors", "read");
    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get("id") || "").trim();
    const search = String(searchParams.get("q") || "").trim().toLowerCase().slice(0, 120);
    if (!id && search.length < 2) return Response.json({ investors: [] });
    let rows = [];
    if (id) {
      const item = await adminDb.collection("investors").doc(id).get();
      rows = item.exists ? [{ id: item.id, ...item.data() }] : [];
    } else if (isAdminStaff(actor)) {
      const snapshot = await adminDb.collection("investors").get();
      rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    } else {
      const snapshots = await Promise.all([
        adminDb.collection("investors").where("assignedAdvisorUid", "==", actor.uid).get(),
        adminDb.collection("investors").where("advisorUid", "==", actor.uid).get()
      ]);
      const found = new Map();
      snapshots.flatMap((snapshot) => snapshot.docs).forEach((item) => found.set(item.id, { id: item.id, ...item.data() }));
      rows = [...found.values()];
    }
    const investors = rows
      .filter((item) => canLinkExistingInvestor(actor, item))
      .filter((item) => id || [item.fullName, item.clientCode, item.contactNo, item.email]
        .some((value) => String(value || "").toLowerCase().includes(search)))
      .slice(0, 25)
      .map(safeIdentity);
    return Response.json({ investors }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return Response.json({ error: error.message }, { status: appRequestErrorStatus(error, 500) });
  }
}

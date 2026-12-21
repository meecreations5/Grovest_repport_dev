import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb, appRequestErrorStatus, AppRequestError } from "@/lib/server/firebaseAdmin";
import { canAssignSalesOwner, canViewLead, canViewSalesTeamLead, isAdminStaff, salesMemberEligible } from "@/lib/leadOwnership";

export const runtime = "nodejs";

export async function POST(request, { params }) {
  try {
    const actor = await verifyLegacyCrmRequest(request, "leads", "write");
    const { leadId } = await params;
    const body = await request.json();
    const ownerUid = String(body.salesOwnerUid || "").trim();
    const reason = String(body.reason || "").trim();
    if (reason.length < 5) throw new AppRequestError("A reassignment reason is required.", 400, "reason_required");
    const ownerSnap = await adminDb.collection("users").doc(ownerUid).get();
    const owner = ownerSnap.exists ? { uid: ownerSnap.id, ...ownerSnap.data() } : null;
    if (!owner || !salesMemberEligible(owner) || !canAssignSalesOwner(actor, owner)) {
      throw new AppRequestError("The new Sales Owner is not authorised for this team.", 403, "owner_denied");
    }
    const leadRef = adminDb.collection("leads").doc(leadId);
    const activityRef = adminDb.collection("activityLogs").doc();
    await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(leadRef);
      if (!snapshot.exists) throw new AppRequestError("Lead not found.", 404, "lead_missing");
      const lead = snapshot.data();
      const previousOwnerRef = lead.salesOwnerUid ? adminDb.collection("users").doc(lead.salesOwnerUid) : null;
      const previousOwnerSnap = previousOwnerRef ? await transaction.get(previousOwnerRef) : null;
      const previousOwner = previousOwnerSnap?.exists ? { uid: previousOwnerSnap.id, ...previousOwnerSnap.data() } : {};
      const actorManagesLead = isAdminStaff(actor) || (actor.salesEnabled === true && actor.salesDesignation === "head"
        && canViewSalesTeamLead(actor, lead, previousOwner));
      if (!actorManagesLead) {
        throw new AppRequestError("Only an authorised Head or Admin can reassign this lead.", 403, "assignment_denied");
      }
      if (lead.status === "CONVERTED" || lead.fulfilmentStatus === "verified") {
        throw new AppRequestError("Completed business cannot be reassigned without a separate audited correction.", 409, "closed_lead");
      }
      const priorUid = lead.salesOwnerUid || lead.assignedAdvisorUid || "";
      if (priorUid === ownerUid) return;
      transaction.update(leadRef, {
        salesOwnerUid: ownerUid,
        salesOwnerName: owner.fullName || "Sales owner",
        updatedAt: FieldValue.serverTimestamp(),
        updatedByUid: actor.uid,
        updatedByName: actor.fullName || actor.email || "GrowVest"
      });
      transaction.set(activityRef, {
        recordType: "lead", recordId: leadId, leadId,
        leadCode: lead.leadCode || "", leadName: lead.fullName || "",
        advisorUid: lead.assignedAdvisorUid || "",
        assignedAdvisorUid: lead.assignedAdvisorUid || "",
        salesOwnerUid: ownerUid,
        action: "sales_owner_reassigned", title: "Sales owner reassigned",
        description: reason,
        metadata: { previousSalesOwnerUid: priorUid, salesOwnerUid: ownerUid, relationshipAdvisorUid: lead.assignedAdvisorUid || "" },
        createdByUid: actor.uid,
        createdByName: actor.fullName || actor.email || "GrowVest",
        createdAt: FieldValue.serverTimestamp()
      });
    });
    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: appRequestErrorStatus(error, 500) });
  }
}

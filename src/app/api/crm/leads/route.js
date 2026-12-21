import { verifyLegacyCrmRequest } from "@/lib/server/legacyCrmAccessServer";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb, appRequestErrorStatus, AppRequestError } from "@/lib/server/firebaseAdmin";
import { leadSchema } from "@/lib/validation/leadSchema";
import { canAssignSalesOwner, canLinkExistingInvestor, canViewLead, canViewSalesTeamLead, isAdminStaff, salesMemberEligible } from "@/lib/leadOwnership";
import { leadTypeOf } from "@/lib/constants/lead";

export const runtime = "nodejs";

function cleanLead(lead) {
  const { qualificationScore, amount, estimatedBusinessAmount, ...rest } = lead;
  return {
    ...rest,
    qualificationScore: qualificationScore ?? null,
    amount: amount ?? null,
    estimatedBusinessAmount: estimatedBusinessAmount ?? null,
    referrer: lead.referrer || "",
    purposeOfInvestment: lead.purposeOfInvestment || "",
    followUpDue: lead.followUpDue || "",
    notes: lead.notes || ""
  };
}

function receivedTimestamp(date, time) {
  const match = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time);
  if (!match) throw new AppRequestError("Invalid lead received date or time.", 400, "invalid_received_at");
  const parsed = new Date(`${date}T${time}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) throw new AppRequestError("Invalid lead received time.", 400, "invalid_received_at");
  return Timestamp.fromDate(parsed);
}

export async function POST(request) {
  try {
    const actor = await verifyLegacyCrmRequest(request, "leads", "write");
    const body = await request.json();
    const result = leadSchema.safeParse(body?.lead || {});
    if (!result.success) throw new AppRequestError(result.error.issues[0]?.message || "Invalid lead.", 400, "lead_validation");
    const payload = result.data;
    if (payload.status !== "NEW") throw new AppRequestError("New leads must start at NEW.", 400, "invalid_initial_status");
    const ownerSnap = await adminDb.collection("users").doc(payload.salesOwnerUid).get();
    const owner = ownerSnap.exists ? { uid: ownerSnap.id, ...ownerSnap.data() } : null;
    if (!owner || !salesMemberEligible(owner) || !canAssignSalesOwner(actor, owner)) {
      throw new AppRequestError("The selected Sales Owner is not eligible or not in your team.", 403, "sales_owner_denied");
    }
    if (leadTypeOf(payload) === "existing_investor" && owner.salesEnabled !== true) {
      throw new AppRequestError("Enable Sales responsibility for the selected lead owner before assigning existing-investor business.", 400, "sales_capability_required");
    }
    let investor = null;
    let relationshipUid = payload.assignedAdvisorUid;
    let relationshipName = payload.assignedAdvisorName;
    if (leadTypeOf(payload) === "existing_investor") {
      const investorSnap = await adminDb.collection("investors").doc(payload.linkedInvestorId).get();
      investor = investorSnap.exists ? { id: investorSnap.id, ...investorSnap.data() } : null;
      if (!investor || !canLinkExistingInvestor(actor, investor)) {
        throw new AppRequestError("You are not authorised to create a lead for this investor.", 403, "investor_scope_denied");
      }
      relationshipUid = investor.assignedAdvisorUid || investor.advisorUid || "";
      relationshipName = investor.assignedAdvisorName || investor.advisorName || "";
      if (!relationshipUid) throw new AppRequestError("Assign this investor a Relationship Advisor before creating a lead.", 400, "investor_advisor_missing");
    } else {
      if (!isAdminStaff(actor) && relationshipUid !== actor.uid) {
        throw new AppRequestError("You may only create a new prospect under your own advisor assignment.", 403, "advisor_scope_denied");
      }
      const advisorSnap = await adminDb.collection("users").doc(relationshipUid).get();
      const advisor = advisorSnap.exists ? advisorSnap.data() : null;
      if (!advisor || advisor.status !== "active" || !["advisor", "admin", "super_admin"].includes(advisor.role)
        || !(advisor.advisorProfileEnabled === true || advisor.role === "advisor")) {
        throw new AppRequestError("Select an active Relationship Advisor.", 400, "invalid_advisor");
      }
      relationshipName = advisor.fullName || relationshipName;
    }
    const receivedAt = receivedTimestamp(payload.dateReceived, payload.timeReceived);
    const counterRef = adminDb.collection("counters").doc("leads");
    const leadRef = adminDb.collection("leads").doc();
    const activityRef = adminDb.collection("activityLogs").doc();
    await adminDb.runTransaction(async (txn) => {
      const counter = await txn.get(counterRef);
      const next = Number(counter.exists ? counter.data()?.value || 0 : 0) + 1;
      const leadCode = `GV-LD-${new Date().getFullYear()}-${String(next).padStart(4, "0")}`;
      const created = {
        ...cleanLead(payload),
        fullName: investor?.fullName || payload.fullName,
        contactNo: investor?.contactNo || payload.contactNo,
        email: investor?.email || payload.email,
        assignedAdvisorUid: relationshipUid,
        assignedAdvisorName: relationshipName,
        relationshipAdvisorUid: relationshipUid,
        relationshipAdvisorName: relationshipName,
        salesOwnerUid: ownerSnap.id,
        salesOwnerName: owner.fullName || "Sales owner",
        generatedByUid: actor.uid,
        generatedByName: actor.fullName || actor.email || "GrowVest",
        managerUidAtCreate: owner.reportsToUid || "",
        fulfilmentStatus: "not_started",
        fulfilmentReferenceId: "",
        verifiedAt: null,
        actualBusinessAmount: null,
        actualBusinessMetric: "none",
        actualCurrency: "INR",
        convertedInvestorId: null,
        leadCode,
        receivedAt,
        lastContactAt: null,
        lastContactChannel: null,
        lastContactDate: null,
        nextAction: payload.notes || "",
        createdByUid: actor.uid,
        createdByName: actor.fullName || actor.email || "GrowVest",
        isDeleted: false,
        statusChangedAt: FieldValue.serverTimestamp(),
        stageEnteredAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      };
      txn.set(counterRef, { value: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      txn.set(leadRef, created);
      txn.set(activityRef, {
        recordType: "lead",
        recordId: leadRef.id,
        leadId: leadRef.id,
        leadCode,
        leadName: created.fullName,
        advisorUid: relationshipUid,
        assignedAdvisorUid: relationshipUid,
        salesOwnerUid: ownerSnap.id,
        action: "lead_created",
        title: "Lead created",
        description: `${leadCode} created for ${leadTypeOf(payload) === "existing_investor" ? "existing investor" : "new prospect"}; Sales Owner ${created.salesOwnerName}.`,
        metadata: { leadType: payload.leadType, linkedInvestorId: payload.linkedInvestorId, salesOwnerUid: ownerSnap.id },
        createdByUid: actor.uid,
        createdByName: created.createdByName,
        createdAt: FieldValue.serverTimestamp()
      });
    });
    return Response.json({ success: true, leadId: leadRef.id });
  } catch (error) {
    console.error("CRM lead create failed", error);
    return Response.json({ error: error.message, code: error.code || "lead_create_failed" }, { status: appRequestErrorStatus(error, 500) });
  }
}

function sortLatest(a, b) {
  const toMillis = (value) => value?.toMillis?.() || (value?.seconds ? value.seconds * 1000 : 0);
  return toMillis(b.createdAt) - toMillis(a.createdAt);
}

export async function GET(request) {
  try {
    const actor = await verifyLegacyCrmRequest(request, "leads", "read");
    const { searchParams } = new URL(request.url);
    const investorId = String(searchParams.get("investorId") || "").trim();
    const scope = String(searchParams.get("scope") || "mine");
    let leads = [];
    if (investorId) {
      const investorSnap = await adminDb.collection("investors").doc(investorId).get();
      if (!investorSnap.exists || !canLinkExistingInvestor(actor, investorSnap.data())) {
        throw new AppRequestError("Investor lead history is outside your access scope.", 403, "investor_scope_denied");
      }
      const snapshot = await adminDb.collection("leads").where("linkedInvestorId", "==", investorId).get();
      leads = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    } else if (scope === "team") {
      if (!isAdminStaff(actor) && !(actor.salesEnabled === true && actor.salesDesignation === "head")) {
        throw new AppRequestError("Only a Sales Head can access team leads.", 403, "team_scope_denied");
      }
      const staffSnap = await adminDb.collection("users").get();
      const members = staffSnap.docs.map((item) => ({ uid: item.id, ...item.data() }));
      if (isAdminStaff(actor)) {
        const allLeads = await adminDb.collection("leads").get();
        leads = allLeads.docs.map((item) => ({ id: item.id, ...item.data() }));
      } else {
        const teamUids = [actor.uid, ...members.filter((item) => item.reportsToUid === actor.uid).map((item) => item.uid)];
        const batches = await Promise.all(teamUids.flatMap((uid) => [
          adminDb.collection("leads").where("salesOwnerUid", "==", uid).get(),
          // Old acquisition leads used only the advisor field.
          adminDb.collection("leads").where("assignedAdvisorUid", "==", uid).get()
        ]));
        const unique = new Map();
        batches.forEach((snapshot) => snapshot.docs.forEach((item) => unique.set(item.id, { id: item.id, ...item.data() })));
        leads = [...unique.values()].filter((lead) => canViewSalesTeamLead(actor, lead,
          members.find((user) => user.uid === (lead.salesOwnerUid || lead.assignedAdvisorUid))));
      }
    } else {
      const batches = await Promise.all([
        adminDb.collection("leads").where("assignedAdvisorUid", "==", actor.uid).get(),
        adminDb.collection("leads").where("salesOwnerUid", "==", actor.uid).get()
      ]);
      const unique = new Map();
      batches.forEach((snapshot) => snapshot.docs.forEach((item) => unique.set(item.id, { id: item.id, ...item.data() })));
      leads = [...unique.values()].filter((lead) => canViewLead(actor, lead));
    }
    const results = leads.filter((lead) => lead.isDeleted !== true).sort(sortLatest);
    return Response.json({ leads: results.map((lead) => ({
      id: lead.id,
      leadCode: lead.leadCode,
      fullName: lead.fullName,
      leadType: leadTypeOf(lead),
      businessNature: lead.businessNature || "",
      status: lead.status,
      serviceType: lead.serviceType,
      salesOwnerUid: lead.salesOwnerUid || lead.assignedAdvisorUid,
      salesOwnerName: lead.salesOwnerName || lead.assignedAdvisorName,
      assignedAdvisorName: lead.assignedAdvisorName,
      linkedInvestorId: lead.linkedInvestorId || "",
      amount: lead.amount ?? null,
      fulfilmentStatus: lead.fulfilmentStatus || "not_started",
      convertedInvestorId: lead.convertedInvestorId || "",
      followUpDue: lead.followUpDue || ""
    })) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return Response.json({ error: error.message }, { status: appRequestErrorStatus(error, 500) });
  }
}

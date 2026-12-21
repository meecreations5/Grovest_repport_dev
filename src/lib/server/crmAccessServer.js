import { adminDb, verifyAppRequest, AppRequestError } from "@/lib/server/firebaseAdmin";
import { isRestrictedCrmRole, effectiveCrmGrants, canCrmAction } from "@/lib/crmAccessPolicy";

export async function getCrmRoleProfile(actor) {
  if (!isRestrictedCrmRole(actor?.role) || !actor.crmAccessProfileId) return null;
  const snapshot = await adminDb.collection("crmAccessProfiles").doc(actor.crmAccessProfileId).get();
  return snapshot.exists ? { id: snapshot.id, ...snapshot.data() } : null;
}
export async function verifyCrmAction(request, action) {
  const actor = await verifyAppRequest(request);
  if (!["super_admin", "admin", "advisor", "sales", "business_consultant"].includes(actor.role)) {
    throw new AppRequestError("CRM access denied.",403,"crm_role_denied");
  }
  if (isRestrictedCrmRole(actor.role)) {
    if (actor.authSignInProvider !== "microsoft.com" || String(actor.authEmail || "").toLowerCase() !== String(actor.email || "").toLowerCase()) {
      throw new AppRequestError("A verified GrowVest Microsoft staff session is required.",403,"microsoft_session_required");
    }
  }
  const accessProfile = await getCrmRoleProfile(actor);
  if (!canCrmAction(actor, action, accessProfile)) throw new AppRequestError("This action is outside your CRM access permissions.",403,"crm_action_denied");
  return {actor,accessProfile,grants:effectiveCrmGrants(actor,accessProfile)};
}
export async function requireSecurityOwner(request) {
  const actor = await verifyAppRequest(request);
  if (actor.role !== "super_admin") throw new AppRequestError("Only the Super Admin can authorise this access change.",403,"super_admin_required");
  return actor;
}
export async function auditCrmAccess(actor,{action,recordId,description,metadata={}},txn=null) {
  const ref = adminDb.collection("activityLogs").doc();
  const {FieldValue}=await import("firebase-admin/firestore");
  const data = {recordType:"user",recordId,action,title:action.replaceAll("_"," "),description,
    metadata,advisorUid:actor.uid,createdByUid:actor.uid,createdByName:actor.fullName || actor.email || "GrowVest",
    createdAt:FieldValue.serverTimestamp()};
  if(txn) txn.set(ref,data); else await ref.set(data);
  return ref.id;
}

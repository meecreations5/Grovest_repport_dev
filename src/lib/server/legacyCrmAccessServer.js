import { adminDb, verifyStaffRequest, AppRequestError } from "@/lib/server/firebaseAdmin";
import { ACCESS_LEVELS, resolveEffectivePermissions } from "@/lib/constants/permissions";
// Server enforcement for legacy Stage-1 CRM APIs. Only checks grants; existing
// record-ownership and approval rules continue to apply in each route.
export async function verifyLegacyCrmRequest(request, module, operation = "read") {
  const actor = await verifyStaffRequest(request);
  let settings;
  try { const snapshot=await adminDb.collection("reportSettings").doc("global").get(); settings=snapshot.exists?snapshot.data():{}; }
  catch { throw new AppRequestError("Cannot validate current access settings. Please retry.",503,"access_policy_unavailable"); }
  const level=resolveEffectivePermissions(actor.role,settings?.accessControl?.rolePermissions||{},actor.permissionOverrides||{})[module]||ACCESS_LEVELS.NONE;
  if(level===ACCESS_LEVELS.NONE || (operation!=="read" && level===ACCESS_LEVELS.VIEW)) {
    throw new AppRequestError("Your current GrowVest role does not allow this CRM action.",403,"crm_permission_denied");
  }
  return actor;
}

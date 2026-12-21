import { adminDb, AppRequestError } from "@/lib/server/firebaseAdmin";
import { maySeeLead } from "@/lib/crmAccessPolicy";
import { readSalesOwner } from "@/lib/server/crmWorkspaceServer";

export async function requireScopedLead(actor,profile,leadId,{action="read"}={}) {
  if(!/^[A-Za-z0-9_-]{4,160}$/.test(String(leadId||""))) throw new AppRequestError("Invalid lead reference.",400);
  const ref=adminDb.collection("leads").doc(leadId);
  const snap=await ref.get();
  if(!snap.exists||snap.data().isDeleted===true) throw new AppRequestError("Lead not found.",404);
  const lead=snap.data(),owner=await readSalesOwner(lead.salesOwnerUid||lead.assignedAdvisorUid||"");
  if(!maySeeLead(actor,lead,owner,profile)) throw new AppRequestError("Lead is outside your assigned scope.",403,"lead_scope_denied");
  if(action==="write" && (lead.status==="CONVERTED"||lead.fulfilmentStatus==="verified")) {
    throw new AppRequestError("The opportunity is already verified. Create a new lead for additional business.",409,"verified_lead_immutable");
  }
  return {ref,lead,owner};
}
export function safeCrmDate(value){
  const s=String(value||"").trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  const d=new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s?s:"";
}
export function isoTimestamp(value){
  if(!value)return null;
  if(typeof value.toDate==="function") return value.toDate().toISOString();
  const d=new Date(value);return Number.isNaN(d.getTime())?null:d.toISOString();
}

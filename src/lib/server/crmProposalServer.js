import { adminDb, AppRequestError } from "@/lib/server/firebaseAdmin";
import { maySeeLead, mayCommentOnLead } from "@/lib/crmAccessPolicy";
import { readSalesOwner } from "@/lib/server/crmWorkspaceServer";
import { proposalPublicDTO } from "@/lib/crmProposalPolicy";

const safeLeadId=value=>/^[A-Za-z0-9_-]{4,160}$/.test(String(value||""));
export async function requireProposalLead(actor,profile,leadId,{write=false}={}) {
  if(!safeLeadId(leadId)) throw new AppRequestError("Invalid lead ID.",400);
  const ref=adminDb.collection("leads").doc(leadId),snapshot=await ref.get();
  if(!snapshot.exists||snapshot.data().isDeleted===true) throw new AppRequestError("Lead not found.",404);
  const lead=snapshot.data(),owner=await readSalesOwner(lead.salesOwnerUid||lead.assignedAdvisorUid||"");
  const authorised=actor.role==="business_consultant"
    ?mayCommentOnLead(actor,lead,profile,owner):maySeeLead(actor,lead,owner,profile);
  if(!authorised) throw new AppRequestError("This proposal is outside your assigned lead.",403);
  if(write && (lead.status==="CONVERTED"||lead.fulfilmentStatus==="verified"))
    throw new AppRequestError("This business is already converted. Create a new lead for another proposal.",409);
  return {lead,ref,owner};
}
export function assertProposalVisibility(actor,doc) {
  if(actor.role==="business_consultant"&&doc.createdByUid!==actor.uid)
    throw new AppRequestError("Only your own uploaded proposals are accessible.",403);
}
export function visibleProposals(actor,docs) {
  return docs.filter(d=>!["uploading","upload_failed"].includes(d.data().status))
    .filter(d=>actor.role!=="business_consultant"||d.data().createdByUid===actor.uid)
    .map(d=>proposalPublicDTO(d.id,d.data()))
    .sort((a,b)=>(b.version||0)-(a.version||0));
}

// Proposal lifecycle rules. No proposal status creates an investment, policy or Won lead.
export const PROPOSAL_CATEGORIES = Object.freeze([
  ["insurance", "Insurance"], ["mf_sip", "Mutual Funds / SIP"],
  ["pms_aif", "PMS / AIF"], ["planning", "Wealth Planning"],
  ["upgrade", "Upgrade / Top-up"], ["services", "Other Services"]
]);
export const PROPOSAL_STATUS = Object.freeze({
  draft: "Draft", in_review: "In review", approved: "Approved", sent: "Shared with investor",
  accepted: "Accepted by investor", rejected: "Rejected", expired: "Expired", superseded: "Superseded"
});
const transitions = Object.freeze({
  draft: ["in_review", "superseded"], in_review: ["approved", "rejected", "superseded"],
  approved: ["sent", "superseded"], sent: ["accepted", "rejected", "expired", "superseded"],
  accepted: [], rejected: [], expired: [], superseded: []
});
export function validateProposalMeta(meta={}) {
  const category=String(meta.category||"");
  const title=String(meta.title||"").trim();
  const note=String(meta.note||"").trim();
  if(!PROPOSAL_CATEGORIES.some(([key])=>key===category)) throw new Error("Choose a supported proposal category.");
  if(title.length<5 || title.length>140) throw new Error("Proposal title must contain 5 to 140 characters.");
  if(note.length>1000) throw new Error("Proposal note is too long.");
  const nonce=String(meta.nonce||"");
  if(!/^[a-zA-Z0-9-]{12,80}$/.test(nonce)) throw new Error("Invalid upload request identifier.");
  return {category,title,note,nonce};
}
export function validateProposalTransition({from,to,role,reference=""}={}) {
  if(!Object.hasOwn(transitions,from)||!transitions[from].includes(to)) throw new Error("This proposal status change is not allowed.");
  if(["approved", "rejected"].includes(to) && from==="in_review" && !["admin", "super_admin"].includes(role)) throw new Error("Admin approval is required.");
  if(["sent", "accepted", "rejected"].includes(to) && from!=="in_review" && String(reference).trim().length<8) throw new Error("Record a delivery or investor-decision reference of at least 8 characters.");
  if(to==="approved" && !["admin", "super_admin"].includes(role)) throw new Error("Only an Admin can approve a proposal.");
  return true;
}
export function proposalPublicDTO(id, data={}) {
  const at=v=>v?.toDate?.().toISOString?.()|| (typeof v==="string"?v:null);
  return {id,leadId:data.leadId,category:data.category,title:data.title,version:data.version,
    status:data.status,createdByName:data.createdByName||"GrowVest",createdByUid:data.createdByUid,
    createdAt:at(data.createdAt),reviewedAt:at(data.reviewedAt),sharedAt:at(data.sharedAt),
    originalFileName:data.originalFileName||"Proposal.pdf",hasFile:data.status!=="uploading"&&data.status!=="upload_failed"};
}

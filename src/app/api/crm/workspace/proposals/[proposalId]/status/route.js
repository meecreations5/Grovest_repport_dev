import { FieldValue } from "firebase-admin/firestore";
import { adminDb,AppRequestError,appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction,auditCrmAccess } from "@/lib/server/crmAccessServer";
import { requireProposalLead,assertProposalVisibility } from "@/lib/server/crmProposalServer";
import { validateProposalTransition } from "@/lib/crmProposalPolicy";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request,{params}){
 try{
  const {actor,accessProfile}=await verifyCrmAction(request,"proposals.transition"),{proposalId}=await params;
  if(!/^[a-f0-9]{64}$/.test(String(proposalId)))throw new AppRequestError("Invalid proposal ID.",400);
  const body=await request.json(),target=String(body.status||""),reference=String(body.reference||"").trim(),reason=String(body.reason||"").trim();
  if(reference.length>300||reason.length>500)throw new AppRequestError("Decision details are too long.",400);
  if(target==="rejected"&&reason.length<8)throw new AppRequestError("Provide an auditable rejection reason.",400);
  const ref=adminDb.collection("crmProposals").doc(proposalId),initial=await ref.get();
  if(!initial.exists)throw new AppRequestError("Proposal not found.",404);
  const data=initial.data(),{ref:leadRef,lead:authorizedLead}=await requireProposalLead(actor,accessProfile,data.leadId);
  assertProposalVisibility(actor,data);
  if(target==="sent"&&!['Email','WhatsApp','In person'].includes(String(body.channel||"")))throw new AppRequestError("Select the channel used for sharing.",400);
  await adminDb.runTransaction(async txn=>{
   const [fresh,lead]=await Promise.all([txn.get(ref),txn.get(leadRef)]);
   if(!fresh.exists||!lead.exists||lead.data().isDeleted===true||lead.data().salesOwnerUid!==authorizedLead.salesOwnerUid)
      throw new AppRequestError("Proposal or lead access has changed.",409);
   const previous=fresh.data();
   if(previous.status!==data.status)throw new AppRequestError("Proposal status changed. Refresh and retry.",409);
   if(actor.role==="business_consultant"&&!lead.data().consultantAssignedUids?.includes(actor.uid))throw new AppRequestError("Assigned consultant access was revoked.",403);
   if(target==="approved" && ["insurance","pms_aif","upgrade"].includes(previous.category)
      && previous.createdByUid===actor.uid)
      throw new AppRequestError("A different Admin must approve this financial proposal.",409);
   try{validateProposalTransition({from:previous.status,to:target,role:actor.role,reference});}
   catch(e){throw new AppRequestError(e.message,409);}
   const patch={status:target,statusChangedByUid:actor.uid,updatedAt:FieldValue.serverTimestamp()};
   if(target==="approved"||target==="rejected"&&previous.status==="in_review"){
     patch.reviewedByUid=actor.uid;patch.reviewedAt=FieldValue.serverTimestamp();
   }
   if(target==="sent"){
      // This records a MANUAL share; it never sends email or WhatsApp.
      if(lead.data().sourceConsentConfirmed!==true&&lead.data().communicationConsent!==true&&body.consentConfirmed!==true)
        throw new AppRequestError("Verify communication consent before recording external sharing.",409);
      patch.sharedAt=FieldValue.serverTimestamp();patch.shareChannel=body.channel;patch.shareReference=reference;
      patch.consentRecordedByUid=actor.uid;
   }
   if(reference)patch.statusReference=reference;
   if(reason)patch.statusReason=reason;
   txn.update(ref,patch);
   await auditCrmAccess(actor,{action:"crm_proposal_status_updated",recordId:data.leadId,
    description:`Proposal status moved to ${target}.`,metadata:{proposalId,from:previous.status,to:target,shareChannel:patch.shareChannel||""}},txn);
  });
  return Response.json({success:true,status:target,externalDeliveryTriggered:false},{headers});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e),headers});}
}

import { adminDb,adminBucket,AppRequestError,appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction } from "@/lib/server/crmAccessServer";
import { requireProposalLead,assertProposalVisibility } from "@/lib/server/crmProposalServer";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request,{params}) {
 try{
  const {actor,accessProfile}=await verifyCrmAction(request,"proposals.read"),{proposalId}=await params;
  if(!/^[a-f0-9]{64}$/.test(String(proposalId))) throw new AppRequestError("Invalid proposal ID.",400);
  const snap=await adminDb.collection("crmProposals").doc(proposalId).get();
  if(!snap.exists||["uploading","upload_failed"].includes(snap.data().status))throw new AppRequestError("Proposal is not available.",404);
  const data=snap.data();await requireProposalLead(actor,accessProfile,data.leadId);assertProposalVisibility(actor,data);
  const expected=`crm-proposals/${data.leadId}/${proposalId}/proposal.pdf`;
  if(data.storagePath!==expected)throw new AppRequestError("File path integrity check failed.",409);
  const [contents]=await adminBucket.file(expected).download();
  if(contents.length>8*1024*1024)throw new AppRequestError("File exceeds download limit.",413);
  const filename=`GrowVest-Proposal-v${data.version}.pdf`;
  return new Response(contents,{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${filename}"`,"X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e),headers});}
}

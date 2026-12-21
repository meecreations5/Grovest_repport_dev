import { FieldPath } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction } from "@/lib/server/crmAccessServer";
import { PROPOSAL_STATUS } from "@/lib/crmProposalPolicy";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request){
 try{
  const {actor}=await verifyCrmAction(request,"proposals.read"),scope=new URL(request.url).searchParams.get("scope")||"mine";
  const admin=["admin","super_admin"].includes(actor.role);
  if(scope==="company"&&!admin)throw new AppRequestError("Company-wide proposal totals require Admin access.",403);
  if(!["mine","company"].includes(scope))throw new AppRequestError("Unsupported proposal overview scope.",400);
  const max=scope==="company"?2000:500;
  let query=adminDb.collection("crmProposals");
  if(scope==="mine")query=query.where("createdByUid","==",actor.uid);
  const snapshot=await query.orderBy(FieldPath.documentId()).limit(max+1).get();
  const visible=snapshot.docs.slice(0,max).map(d=>d.data()).filter(p=>p.status in PROPOSAL_STATUS);
  const byStatus=Object.fromEntries(Object.keys(PROPOSAL_STATUS).map(k=>[k,visible.filter(p=>p.status===k).length]));
  return Response.json({total:visible.length,byStatus,scope:scope==="company"?"company":"my_uploads",
   truncated:snapshot.docs.length>max,notice:scope==="mine"?"Own uploaded proposal versions only, not all team proposals.":"Company-wide proposal versions, up to the reporting limit."},{headers});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e),headers});}
}

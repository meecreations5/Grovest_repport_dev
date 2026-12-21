import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb, adminBucket, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { requireProposalLead,visibleProposals } from "@/lib/server/crmProposalServer";
import { validateProposalMeta,proposalPublicDTO } from "@/lib/crmProposalPolicy";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const MAX_BYTES=8*1024*1024;
const headers={"Cache-Control":"private, no-store"};
export async function GET(request,{params}){
 try{
  const {actor,accessProfile}=await verifyCrmAction(request,"proposals.read"),{leadId}=await params;
  await requireProposalLead(actor,accessProfile,leadId);
  const snap=await adminDb.collection("crmProposals").where("leadId","==",leadId).limit(100).get();
  return Response.json({proposals:visibleProposals(actor,snap.docs),truncated:snap.size===100},{headers});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e),headers});}
}
export async function POST(request,{params}){
 let uploaded=false,objectPath="",ref=null;
 try{
  const {actor,accessProfile}=await verifyCrmAction(request,"proposals.create"),{leadId}=await params;
  const {lead,ref:leadRef}=await requireProposalLead(actor,accessProfile,leadId,{write:true});
  const sizeHint=Number(request.headers.get("content-length")||0);
  if(sizeHint>MAX_BYTES+12000) throw new AppRequestError("File exceeds the 8 MB proposal limit.",413);
  const form=await request.formData();
  let meta;try{meta=validateProposalMeta({category:form.get("category"),title:form.get("title"),note:form.get("note"),nonce:form.get("nonce")});}
  catch(e){throw new AppRequestError(e.message,400);}
  const file=form.get("file");
  if(!file||typeof file.arrayBuffer!=="function"||file.size===0||file.size>MAX_BYTES)
    throw new AppRequestError("Select a PDF proposal no larger than 8 MB.",400);
  if(file.type!=="application/pdf"||!/\.pdf$/i.test(String(file.name||"")))
    throw new AppRequestError("Only PDF proposals are supported.",415);
  const bytes=Buffer.from(await file.arrayBuffer());
  if(bytes.length!==file.size||bytes.subarray(0,5).toString("ascii")!=="%PDF-")
    throw new AppRequestError("Invalid PDF document.",415);
  const fileHash=createHash("sha256").update(bytes).digest("hex");
  const docId=createHash("sha256").update([leadId,actor.uid,meta.nonce].join("|")).digest("hex");
  ref=adminDb.collection("crmProposals").doc(docId);
  objectPath=`crm-proposals/${leadId}/${docId}/proposal.pdf`;
  const seqRef=adminDb.collection("crmProposalSequences").doc(leadId);
  const reservation=await adminDb.runTransaction(async txn=>{
    const [existing,seq,latestLead]=await Promise.all([txn.get(ref),txn.get(seqRef),txn.get(leadRef)]);
    if(existing.exists){
      const prev=existing.data();
      if(prev.createdByUid!==actor.uid||prev.leadId!==leadId)throw new AppRequestError("Upload request conflict.",409);
      if(prev.sha256!==fileHash||prev.title!==meta.title||prev.category!==meta.category)throw new AppRequestError("Upload request ID was reused with different content.",409);
      if(prev.status==="uploading"||prev.status==="upload_failed")throw new AppRequestError("Previous upload was interrupted. Review it before retrying with a new request.",409);
      return {duplicate:true,data:prev};
    }
    if(!latestLead.exists||latestLead.data().isDeleted===true||latestLead.data().status==="CONVERTED"
      ||latestLead.data().salesOwnerUid!==lead.salesOwnerUid
      ||(actor.role==="business_consultant"&&!latestLead.data().consultantAssignedUids?.includes(actor.uid)))
      throw new AppRequestError("Lead access or status changed. Refresh before uploading.",409);
    const next=Number(seq.exists?seq.data()?.latestVersion||0:0)+1;
    txn.set(seqRef,{latestVersion:next,updatedAt:FieldValue.serverTimestamp()},{merge:true});
    txn.create(ref,{leadId,version:next,...meta,status:"uploading",createdByUid:actor.uid,
      createdByName:actor.fullName||"GrowVest",salesOwnerUid:lead.salesOwnerUid||"",originalFileName:String(file.name).slice(0,140),
      fileBytes:file.size,sha256:fileHash,storagePath:objectPath,createdAt:FieldValue.serverTimestamp(),
      updatedAt:FieldValue.serverTimestamp()});
    return {duplicate:false,version:next};
  });
  if(reservation.duplicate) return Response.json({success:true,duplicate:true,proposal:proposalPublicDTO(ref.id,reservation.data)},{headers});
  try{
    await adminBucket.file(objectPath).save(bytes,{resumable:false,metadata:{contentType:"application/pdf",cacheControl:"private,no-store",metadata:{leadId,proposalId:docId}}});
    uploaded=true;
    const batch=adminDb.batch();
    batch.update(ref,{status:"draft",updatedAt:FieldValue.serverTimestamp()});
    await auditCrmAccess(actor,{action:"crm_proposal_uploaded",recordId:leadId,
      description:"New proposal version uploaded for internal review.",metadata:{proposalId:docId,version:reservation.version,category:meta.category}},batch);
    await batch.commit();
  }catch(e){
    await ref.update({status:"upload_failed",updatedAt:FieldValue.serverTimestamp()}).catch(()=>{});
    if(uploaded)await adminBucket.file(objectPath).delete({ignoreNotFound:true}).catch(()=>{});
    throw e;
  }
  return Response.json({success:true,duplicate:false,proposal:{id:docId,version:reservation.version,status:"draft"}},{status:201,headers});
 }catch(e){return Response.json({error:e.message||"Unable to upload proposal."},{status:appRequestErrorStatus(e),headers});}
}

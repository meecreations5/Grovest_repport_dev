import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { mayCommentOnLead } from "@/lib/crmAccessPolicy";
import { readSalesOwner } from "@/lib/server/crmWorkspaceServer";
export const runtime="nodejs";
export async function POST(request,{params}){
 try{const {actor,accessProfile}=await verifyCrmAction(request,"leads.comment"),{leadId}=await params,b=await request.json();
  const note=String(b.note||"").trim(),nonce=String(b.nonce||"");
  if(note.length<3||note.length>1000||!/^[a-zA-Z0-9-]{12,80}$/.test(nonce)) throw new AppRequestError("Valid note and unique request ID required.",400);
  const leadRef=adminDb.collection("leads").doc(leadId),noteRef=adminDb.collection("leadConsultantNotes").doc(`${actor.uid}_${nonce}`);
  const leadBefore=await leadRef.get();
  const owner=leadBefore.exists?await readSalesOwner(leadBefore.data()?.salesOwnerUid||""):null;
  const result=await adminDb.runTransaction(async txn=>{
    const [snap,prior]=await Promise.all([txn.get(leadRef),txn.get(noteRef)]);
    if(!snap.exists||snap.data().isDeleted===true||!mayCommentOnLead(actor,snap.data(),accessProfile,owner)) throw new AppRequestError("Not assigned to this opportunity.",403);
    if(prior.exists){if(prior.data().leadId!==leadId) throw new AppRequestError("Request ID reused for a different lead.",409);return {duplicate:true};}
    txn.create(noteRef,{leadId,createdByUid:actor.uid,createdByName:actor.fullName||"GrowVest",note,
      createdAt:FieldValue.serverTimestamp()});
    await auditCrmAccess(actor,{action:"scoped_lead_note_created",recordId:leadId,description:"A restricted CRM note was added.",
      metadata:{noteId:noteRef.id}},txn);
    return {duplicate:false};
  });return Response.json({success:true,...result});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}
export async function GET(request,{params}){
 try{const {actor,accessProfile}=await verifyCrmAction(request,"leads.comment"),{leadId}=await params;
  const snap=await adminDb.collection("leads").doc(leadId).get();
  const owner=snap.exists?await readSalesOwner(snap.data()?.salesOwnerUid||""):null;
  if(!snap.exists||snap.data().isDeleted===true||!mayCommentOnLead(actor,snap.data(),accessProfile,owner)) throw new AppRequestError("Not assigned to this opportunity.",403);
  const notes=await adminDb.collection("leadConsultantNotes").where("leadId","==",leadId).where("createdByUid","==",actor.uid).limit(100).get();
  return Response.json({notes:notes.docs.map(d=>({id:d.id,...d.data()}))
    .filter(n=>n.leadId===leadId).map(n=>({id:n.id,note:n.note,createdAt:n.createdAt?.toDate?.().toISOString?.()||null}))},
    {headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

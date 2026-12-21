import { FieldPath } from "firebase-admin/firestore";
import { adminDb, AppRequestError } from "@/lib/server/firebaseAdmin";
import { maySeeTeamLead } from "@/lib/crmAccessPolicy";
import { salesMemberEligible } from "@/lib/leadOwnership";
export function parsePaging(request){
 const p=new URL(request.url).searchParams;
 const limit=Math.min(100,Math.max(1,Number.parseInt(p.get("limit")||"30",10)||30));
 const cursor=String(p.get("cursor")||"").slice(0,120);
 if(cursor&&!/^[a-zA-Z0-9_-]{1,120}$/.test(cursor)) throw new AppRequestError("Invalid cursor.",400);
 return {limit,cursor,searchParams:p};
}
export async function listByField(collectionName,field,value,{limit,cursor}){
 let query=adminDb.collection(collectionName).where(field,"==",value).orderBy(FieldPath.documentId()).limit(limit+1);
 if(cursor) query=query.startAfter(cursor);
 const snap=await query.get();
 const page=snap.docs.slice(0,limit);
 return {items:page.map(d=>({id:d.id,...d.data()})),nextCursor:snap.docs.length>limit?page.at(-1)?.id||null:null};
}
export async function readSalesOwner(uid){
 if(!String(uid||"").trim())return null;
 const snap=await adminDb.collection("users").doc(uid).get();
 return snap.exists?{uid:snap.id,...snap.data()}:null;
}
export async function authorisedOwnerForTeam(actor,uid,{allowSelf=true}={}){
 const owner=await readSalesOwner(uid);
 if(!owner||!salesMemberEligible(owner)||owner.salesEnabled!==true) throw new AppRequestError("Select an active employee with Sales responsibility.",400);
 if(["super_admin","admin"].includes(actor.role)) return owner;
 if(allowSelf&&uid===actor.uid) return owner;
 if(maySeeTeamLead(actor,owner)) return owner;
 throw new AppRequestError("Sales Owner is outside your reporting team.",403);
}
export function safeError(error,appRequestErrorStatus){return Response.json({error:error.message,code:error.code||"crm_request_failed"},{status:appRequestErrorStatus(error)});}

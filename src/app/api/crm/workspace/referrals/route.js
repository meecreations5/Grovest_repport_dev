import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { referralStatusDTO, referralReviewDTO } from "@/lib/crmAccessPolicy";
import { SERVICE_TYPES, BUSINESS_NATURES } from "@/lib/constants/lead";
import { listByField,parsePaging,readSalesOwner } from "@/lib/server/crmWorkspaceServer";
export const runtime="nodejs";
function validateReferral(b){
 const fullName=String(b.fullName||"").trim(), contactNo=String(b.contactNo||"").trim(), email=String(b.email||"").trim().toLowerCase();
 const leadType=String(b.leadType||"new_prospect"), serviceType=String(b.serviceType||"Other"), businessNature=String(b.businessNature||"new_requirement");
 const notes=String(b.notes||"").trim(), nonce=String(b.nonce||"").trim();
 if(!["new_prospect","existing_investor"].includes(leadType)||!SERVICE_TYPES.includes(serviceType)||!BUSINESS_NATURES.includes(businessNature)) throw new AppRequestError("Invalid referral classification.",400);
 if(fullName.length<2||fullName.length>120||!/^[+0-9()\- ]{10,20}$/.test(contactNo)||email.length>140||(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) throw new AppRequestError("Provide valid prospect identity and contact details.",400);
 if(notes.length>1000||!/^[a-zA-Z0-9-]{12,80}$/.test(nonce)) throw new AppRequestError("Invalid referral description or request ID.",400);
 if(b.communicationConsent!==true) throw new AppRequestError("Record confirmed communication consent before submitting a referral.",400);
 return {fullName,contactNo,email,leadType,serviceType,businessNature,notes,nonce,source:"Referral",communicationConsent:true};
}
export async function POST(request){
 try {const {actor}=await verifyCrmAction(request,"referrals.create"),body=await request.json(),r=validateReferral(body);
  const headUid=String(actor.reportsToUid||"").trim();
  if(!["super_admin","admin"].includes(actor.role)&&actor.salesDesignation!=="head"){
    const head=await readSalesOwner(headUid);
    if(!head||head.salesDesignation!=="head"||head.salesEnabled!==true||head.status!=="active") throw new AppRequestError("A valid active Sales Head is required to route referrals.",409);
  }
  const assignedHeadUid=actor.salesDesignation==="head"?actor.uid:(["super_admin","admin"].includes(actor.role)?actor.uid:headUid);
  const ref=adminDb.collection("consultantReferrals").doc(`${actor.uid}_${r.nonce}`);
  const outcome=await adminDb.runTransaction(async txn=>{
    const old=await txn.get(ref);if(old.exists){
      if(old.data()?.introducedByUid!==actor.uid) throw new AppRequestError("Referral request conflict.",409);
      return {id:ref.id,duplicate:true};
    }
    txn.create(ref,{...r,introducedByUid:actor.uid,introducedByName:actor.fullName||"GrowVest Consultant",
      assignedHeadUid,assignedHeadName:"",status:"pending",linkedLeadId:"",outcome:"",
      createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
    await auditCrmAccess(actor,{action:"consultant_referral_submitted",recordId:ref.id,
      description:`New referral submitted for ${r.serviceType}.`,metadata:{leadType:r.leadType,assignedHeadUid}},txn);
    return {id:ref.id,duplicate:false};
  });
  return Response.json({success:true,...outcome},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}
export async function GET(request){
 try {const {actor}=await verifyCrmAction(request,"referrals.read");const page=parsePaging(request);
  const forTeam=page.searchParams.get("scope")==="incoming";
  let field="introducedByUid",uid=actor.uid;
  if(forTeam){
    const canReview=["admin","super_admin"].includes(actor.role)||(actor.salesEnabled===true&&actor.salesDesignation==="head");
    if(!canReview) throw new AppRequestError("Incoming referrals are restricted to the Sales Head.",403);
    field="assignedHeadUid";uid=actor.uid;
  }
  if(forTeam && ["admin","super_admin"].includes(actor.role)){
    let query=adminDb.collection("consultantReferrals").orderBy("__name__").limit(page.limit+1);
    if(page.cursor)query=query.startAfter(page.cursor);
    const snap=await query.get(),docs=snap.docs.slice(0,page.limit);
    return Response.json({referrals:docs.map(d=>referralReviewDTO({id:d.id,...d.data()})),
      nextCursor:snap.docs.length>page.limit?docs.at(-1)?.id||null:null,scope:"all_for_admin"},
      {headers:{"Cache-Control":"private, no-store"}});
  }
  const results=await listByField("consultantReferrals",field,uid,page);
  return Response.json({referrals:results.items.map(forTeam?referralReviewDTO:referralStatusDTO),nextCursor:results.nextCursor},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

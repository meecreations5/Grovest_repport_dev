import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { requireSecurityOwner, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { RESTRICTED_ROLES } from "@/lib/crmAccessPolicy";
export const runtime = "nodejs";
function cleanName(value){return String(value||"").trim().slice(0,100);}
function safeStaffResponse(user){return {uid:user.uid,role:user.role,status:user.status,fullName:user.fullName,crmAccessProfileId:user.crmAccessProfileId||""};}
async function verifyManager(txn,uid){
  if(!uid) throw new AppRequestError("Choose an active Sales Head as reporting manager.",400);
  const managerSnap=await txn.get(adminDb.collection("users").doc(uid));
  const manager=managerSnap.exists?managerSnap.data():null;
  if(!manager||manager.status!=="active"||manager.salesEnabled!==true||manager.salesDesignation!=="head"||!["advisor","sales","admin","super_admin"].includes(manager.role)) throw new AppRequestError("Reporting manager must be an active authorised Sales Head.",400);
}
export async function POST(request){
  try{const actor=await requireSecurityOwner(request),b=await request.json();
    const email=String(b.email||"").trim().toLowerCase(),role=String(b.role||""),name=cleanName(b.fullName),designation=cleanName(b.designation);
    const managerUid=String(b.reportsToUid||"").trim(),profileId=String(b.crmAccessProfileId||"").trim(),reason=String(b.reason||"").trim();
    if(!RESTRICTED_ROLES.includes(role)||!name||name.length<2||!designation||reason.length<8||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AppRequestError("Valid staff identity and approval reason required.",400);
    const salesDesignation=role==="sales"?String(b.salesDesignation||"executive"):"";
    if(role==="sales"&&!['head','executive'].includes(salesDesignation)) throw new AppRequestError("Choose Sales Head or Executive.",400);
    const ref=adminDb.collection("staffInvitations").doc(email),pRef=profileId?adminDb.collection("crmAccessProfiles").doc(profileId):null;
    await adminDb.runTransaction(async txn=>{
      const existing=await txn.get(ref);
      if(existing.exists&&existing.data().status!=="cancelled") throw new AppRequestError("An invitation already exists; review it before creating another.",409);
      const profiles=await txn.get(adminDb.collection("users").where("email","==",email).limit(1));
      if(!profiles.empty) throw new AppRequestError("A staff account with this email already exists.",409);
      if(role==="business_consultant"||salesDesignation==="executive") await verifyManager(txn,managerUid);
      if(pRef){const pSnap=await txn.get(pRef),p=pSnap.exists?pSnap.data():null;
        if(!p||p.active!==true||p.baseRole!==role) throw new AppRequestError("Select an approved access profile matching this role.",403);}
      txn.set(ref,{email,fullName:name,role,designation,advisorProfileEnabled:false,advisorCode:"",salesEnabled:role==="sales",
        salesDesignation,reportsToUid:(role==="business_consultant"||salesDesignation==="executive")?managerUid:"",
        crmAccessProfileId:profileId,signatureEnabled:false,mobile:String(b.mobile||"").trim(),status:"pending",authMethod:"microsoft",
        invitedByUid:actor.uid,invitedByName:actor.fullName||"GrowVest",createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});
      await auditCrmAccess(actor,{action:"restricted_staff_invited",recordId:email,description:reason,metadata:{email,role,profileId,managerUid}},txn);
    });
    return Response.json({success:true,email},{status:201,headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

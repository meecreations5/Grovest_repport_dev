import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { requireSecurityOwner, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { RESTRICTED_ROLES } from "@/lib/crmAccessPolicy";
export const runtime = "nodejs";
export async function POST(request) {
  try {const actor=await requireSecurityOwner(request),b=await request.json(),uid=String(b.uid||"").trim(),profileId=String(b.profileId||"").trim();
    const reason=String(b.reason||"").trim();if(!uid||reason.length<8) throw new AppRequestError("User and documented access-change reason required.",400);
    const ref=adminDb.collection("users").doc(uid);
    const profileRef=profileId?adminDb.collection("crmAccessProfiles").doc(profileId):null;
    await adminDb.runTransaction(async txn=>{
      const userSnap=await txn.get(ref);
      if(!userSnap.exists||!RESTRICTED_ROLES.includes(userSnap.data()?.role)) throw new AppRequestError("Only restricted CRM identities may be assigned these profiles.",403);
      const user=userSnap.data();
      const profileSnap=profileRef?await txn.get(profileRef):null;
      const profile=profileSnap?.exists?profileSnap.data():null;
      if(profileId&&(!profile||profile.active!==true||profile.baseRole!==user.role)) throw new AppRequestError("Access profile is inactive or incompatible with identity role.",403);
      txn.update(ref,{crmAccessProfileId:profileId,accessRevision:Number(user.accessRevision||0)+1,
        updatedAt:FieldValue.serverTimestamp(),updatedByUid:actor.uid,updatedByName:actor.fullName||actor.email||"GrowVest"});
      await auditCrmAccess(actor,{action:"crm_access_profile_assigned",recordId:uid,description:reason,
        metadata:{beforeProfileId:user.crmAccessProfileId||"",afterProfileId:profileId,role:user.role,accessRevision:Number(user.accessRevision||0)+1}},txn);
    });
    return Response.json({success:true},{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

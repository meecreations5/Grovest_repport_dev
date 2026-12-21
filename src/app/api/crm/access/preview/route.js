import { adminDb, AppRequestError, appRequestErrorStatus, verifyAppRequest } from "@/lib/server/firebaseAdmin";
import { getCrmRoleProfile } from "@/lib/server/crmAccessServer";
import { effectiveCrmGrants, SENSITIVE_DATA_DENIALS, isRestrictedCrmRole } from "@/lib/crmAccessPolicy";
export const runtime = "nodejs";
export async function GET(request) {
  try {const actor=await verifyAppRequest(request);
    const uid=String(new URL(request.url).searchParams.get("uid")||actor.uid);
    if(uid!==actor.uid&&actor.role!=="super_admin") throw new AppRequestError("Access preview denied.",403);
    let target=actor;
    if(uid!==actor.uid){const snap=await adminDb.collection("users").doc(uid).get();if(!snap.exists) throw new AppRequestError("User not found.",404);target={uid,...snap.data()};}
    const profile=await getCrmRoleProfile(target);
    const actions=effectiveCrmGrants(target,profile);
    return Response.json({uid:target.uid,role:target.role,active:target.status==="active",profileId:target.crmAccessProfileId||"",
      profileActive:target.crmAccessProfileId?profile?.active===true:false,accessRevision:target.accessRevision||0,
      actions,denied:isRestrictedCrmRole(target.role)?SENSITIVE_DATA_DENIALS:[]},
      {headers:{"Cache-Control":"private, no-store"}});
  }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

import { adminDb, appRequestErrorStatus, AppRequestError } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction } from "@/lib/server/crmAccessServer";
import { salesMemberEligible } from "@/lib/leadOwnership";
export const runtime="nodejs";
export async function GET(request){
 try{const {actor}=await verifyCrmAction(request,"referrals.read");
  let users=[];
  if(["admin","super_admin"].includes(actor.role)){
    const snap=await adminDb.collection("users").where("status","==","active").get();
    users=snap.docs.map(d=>({uid:d.id,...d.data()})).filter(u=>salesMemberEligible(u)&&u.salesEnabled===true);
  }else if(actor.salesDesignation==="head"){
    const snap=await adminDb.collection("users").where("reportsToUid","==",actor.uid).get();
    users=[actor,...snap.docs.map(d=>({uid:d.id,...d.data()})).filter(u=>salesMemberEligible(u)&&u.salesEnabled===true)];
  }else{
    const bossId=String(actor.reportsToUid||"");
    const snap=bossId?await adminDb.collection("users").doc(bossId).get():null;
    users=[actor,...(snap?.exists?[{uid:snap.id,...snap.data()}]:[])];
  }
  return Response.json({staff:users.map(u=>({uid:u.uid,fullName:u.fullName||"GrowVest Staff",
    salesDesignation:u.salesDesignation||"",reportsToUid:u.reportsToUid||"",advisorEnabled:u.role==="advisor"||u.advisorProfileEnabled===true}))},
    {headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

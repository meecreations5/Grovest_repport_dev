import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction, auditCrmAccess } from "@/lib/server/crmAccessServer";
import { authorisedOwnerForTeam } from "@/lib/server/crmWorkspaceServer";
import { canLinkExistingInvestor } from "@/lib/leadOwnership";
export const runtime="nodejs";
export async function POST(request,{params}){
 try {const b=await request.json();
  const decision=String(b.decision||""),reason=String(b.reason||"").trim();
  const {actor}=await verifyCrmAction(request,decision==="reject"?"referrals.reject":"referrals.accept");
  const {referralId}=await params;
  if(!["accept","reject"].includes(decision)||reason.length<8) throw new AppRequestError("Decision and an explanatory reason are required.",400);
  const ref=adminDb.collection("consultantReferrals").doc(referralId);
  const beforeSnap=await ref.get();if(!beforeSnap.exists) throw new AppRequestError("Referral not found.",404);
  const before=beforeSnap.data();
  if(!["admin","super_admin"].includes(actor.role)&&before.assignedHeadUid!==actor.uid) throw new AppRequestError("Referral is outside your team.",403);
  const salesOwnerUid=String(b.salesOwnerUid||actor.uid).trim();
  const owner=decision==="accept"?await authorisedOwnerForTeam(actor,salesOwnerUid):null;
  const investorId=String(b.linkedInvestorId||"").trim();
  let investor=null,advisor=null,relationshipAdvisorUid=String(b.relationshipAdvisorUid||"").trim();
  if(decision==="accept"){
    if(before.leadType==="existing_investor"){
      const investorSnap=investorId?await adminDb.collection("investors").doc(investorId).get():null;
      investor=investorSnap?.exists?{id:investorSnap.id,...investorSnap.data()}:null;
      if(!investor||!canLinkExistingInvestor(actor,investor)) throw new AppRequestError("Existing-investor referrals require an authorised Relationship Advisor or Admin to verify the investor. Ask Admin to complete the linkage.",403);
      relationshipAdvisorUid=investor.assignedAdvisorUid||investor.advisorUid||"";
    } else if(investorId) throw new AppRequestError("New prospect cannot reference an existing investor.",400);
    if(!relationshipAdvisorUid) relationshipAdvisorUid=actor.advisorProfileEnabled===true||actor.role==="advisor"?actor.uid:"";
    const advisorSnap=relationshipAdvisorUid?await adminDb.collection("users").doc(relationshipAdvisorUid).get():null;
    advisor=advisorSnap?.exists?{uid:advisorSnap.id,...advisorSnap.data()}:null;
    if(!advisor||advisor.status!=="active"||!["super_admin","admin","advisor"].includes(advisor.role)
      ||!(advisor.role==="advisor"||advisor.advisorProfileEnabled===true)) throw new AppRequestError("Select an authorised Relationship Advisor.",400);
    if(!investor&&!['admin','super_admin','sales'].includes(actor.role)&&relationshipAdvisorUid!==actor.uid)
      throw new AppRequestError("Only the authorised Head/Advisor may choose the first Relationship Advisor.",403);
  }
  const result=await adminDb.runTransaction(async txn=>{
    const snapshot=await txn.get(ref),r=snapshot.exists?snapshot.data():null;
    if(!r) throw new AppRequestError("Referral no longer exists.",404);
    if(r.status!=="pending"){
      if(r.status==="accepted"&&decision==="accept") return {alreadyProcessed:true,leadId:r.linkedLeadId||""};
      throw new AppRequestError("Referral has already been reviewed.",409);
    }
    if(decision==="reject"){
      txn.update(ref,{status:"rejected",outcome:reason,updatedAt:FieldValue.serverTimestamp(),reviewedByUid:actor.uid});
      await auditCrmAccess(actor,{action:"consultant_referral_rejected",recordId:ref.id,description:reason},txn);
      return {alreadyProcessed:false,leadId:""};
    }
    const counterRef=adminDb.collection("counters").doc("leads");
    const counter=await txn.get(counterRef);
    const next=Number(counter.exists?counter.data()?.value||0:0)+1;
    const leadCode=`GV-LD-${new Date().getFullYear()}-${String(next).padStart(4,"0")}`;
    const leadRef=adminDb.collection("leads").doc();
    const now=FieldValue.serverTimestamp();
    const indiaDateTime=new Date(Date.now()+330*60000).toISOString();
    const lead={leadCode,fullName:investor?.fullName||r.fullName,contactNo:investor?.contactNo||r.contactNo,
      email:investor?.email||r.email,leadType:r.leadType,linkedInvestorId:investorId,
      businessNature:r.leadType==="existing_investor"?r.businessNature:"",serviceType:r.serviceType,
      leadSource:r.leadType==="existing_investor"?"Existing Client":"Referral",referrer:r.introducedByName||"Business Consultant",
      dateReceived:indiaDateTime.slice(0,10),timeReceived:indiaDateTime.slice(11,16),receivedAt:Timestamp.now(),
      assignedAdvisorUid:relationshipAdvisorUid,assignedAdvisorName:advisor?.fullName||"",
      relationshipAdvisorUid,relationshipAdvisorName:advisor?.fullName||"",
      salesOwnerUid:owner.uid,salesOwnerName:owner.fullName||"Sales owner",
      introducedByUid:r.introducedByUid,introducedByName:r.introducedByName,
      generatedByUid:r.introducedByUid,generatedByName:r.introducedByName,
      managerUidAtCreate:owner.reportsToUid||"",consultantAssignedUids:b.allowConsultantFollowUp&&r.introducedByUid!==owner.uid?[r.introducedByUid]:[],
      referralId:ref.id,sourceConsentConfirmed:r.communicationConsent===true,
      status:"NEW",fulfilmentStatus:"not_started",fulfilmentReferenceId:"",verifiedAt:null,actualBusinessAmount:null,actualBusinessMetric:"none",actualCurrency:"INR",
      convertedInvestorId:null,amount:null,estimatedBusinessAmount:null,estimatedBusinessMetric:"none",
      followUpDue:"",notes:"",nextAction:r.notes||"",isDeleted:false,
      createdByUid:actor.uid,createdByName:actor.fullName||"GrowVest",createdAt:now,updatedAt:now,statusChangedAt:now,stageEnteredAt:now};
    txn.set(counterRef,{value:next,updatedAt:now},{merge:true});
    txn.create(leadRef,lead);
    txn.update(ref,{status:"accepted",linkedLeadId:leadRef.id,outcome:reason,salesOwnerUid:owner.uid,
      reviewedByUid:actor.uid,updatedAt:now});
    await auditCrmAccess(actor,{action:"consultant_referral_accepted",recordId:ref.id,description:reason,
      metadata:{leadId:leadRef.id,salesOwnerUid:owner.uid,introducedByUid:r.introducedByUid,relationshipAdvisorUid}},txn);
    return {alreadyProcessed:false,leadId:leadRef.id};
  });
  return Response.json({success:true,...result},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, BriefcaseBusiness, CalendarClock, ClipboardList, FileText, Plus, Search } from "lucide-react";
import BusinessNavigation from "@/components/crm/BusinessNavigation";
import Link from "next/link";
import ProposalManager from "@/components/crm/ProposalManager";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";
import { useAuth } from "@/contexts/AuthContext";
import { SERVICE_TYPES, BUSINESS_NATURES, LEAD_STATUSES } from "@/lib/constants/lead";
import { USER_ROLES } from "@/lib/constants/roles";
const blue="rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const field="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800";
const baseReferral={fullName:"",contactNo:"",email:"",leadType:"new_prospect",businessNature:"new_requirement",serviceType:"Insurance Planning",notes:"",communicationConsent:false};
function nonce(){return typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2,16)}`;}
async function api(url,method="GET",body){
 const headers=await authenticatedApiHeaders(body?{"Content-Type":"application/json"}:{});
 const response=await fetch(url,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json();if(!response.ok) throw new Error(data.error||"Request failed.");return data;
}
function dateDisplay(value){if(!value)return "";try{return new Date(value).toLocaleDateString("en-IN");}catch{return "";}}
function isActiveLead(lead){return !["CONVERTED","DROPPED","NOT QUALIFIED","LAPSE — CLIENT SIDE","LAPSE — COMPANY SIDE"].includes(lead.status);}
export default function BusinessWorkspace(){
 const {profile}=useAuth();const isConsultant=profile?.role===USER_ROLES.BUSINESS_CONSULTANT;
 const canReview=!!profile&&(["super_admin","admin"].includes(profile.role)||(profile.salesEnabled===true&&profile.salesDesignation==="head"));
 const [referral,setReferral]=useState(baseReferral),[referrals,setReferrals]=useState([]),[refCursor,setRefCursor]=useState(null),
 [incoming,setIncoming]=useState([]),[inCursor,setInCursor]=useState(null),[leads,setLeads]=useState([]),[leadCursor,setLeadCursor]=useState(null),
 [members,setMembers]=useState([]),[ownerUid,setOwnerUid]=useState(""),[selectedLead,setSelectedLead]=useState(""),
 [reason,setReason]=useState(""),[newOwner,setNewOwner]=useState(""),[status,setStatus]=useState(""),
 [nextAction,setNextAction]=useState(""),[followUpDue,setFollowUpDue]=useState(""),[comment,setComment]=useState(""),
 [loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),
 [decisionFields,setDecisionFields]=useState({});
 const referralRequestRef=useRef(null);
 const noteRequestRef=useRef(null);
 const workflowRef=useRef({});
 const [timeline,setTimeline]=useState(null);
 const [leadSearch,setLeadSearch]=useState(""),[leadFilter,setLeadFilter]=useState("active"),[activeLeadTab,setActiveLeadTab]=useState("work"),[showIntroduction,setShowIntroduction]=useState(false);
 const [verificationQueue,setVerificationQueue]=useState([]),[queueCursor,setQueueCursor]=useState(null),[reviewReason,setReviewReason]=useState("");
 const [followForm,setFollowForm]=useState({summary:"",channel:"Call",contactDate:new Date(Date.now()+330*60*1000).toISOString().slice(0,10),nextAction:"",followUpDue:""});
 const [meetingForm,setMeetingForm]=useState({preferredDate:"",reason:""});
 const [fulfilForm,setFulfilForm]=useState({evidenceType:"investment_transaction",sourceReference:"",note:""});
 const [verifyForm,setVerifyForm]=useState({evidenceType:"investment_transaction",transactionId:"",scheduleId:"",policyId:"",endorsementId:"",actionId:"",allowHistorical:false,historicalReason:""});
 const [endorsementForm,setEndorsementForm]=useState({policyId:"",documentId:"",endorsementNumber:"",effectiveDate:"",newPremiumAmount:"",newCoverAmount:""});
 const adminView=["super_admin","admin"].includes(profile?.role);
 const currentLead=leads.find(l=>l.id===selectedLead)||verificationQueue.find(q=>q.leadId===selectedLead&&q.leadStatus!=="CONVERTED")?.lead||null;
 const todayKey=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
 const dueLeads=useMemo(()=>leads.filter(l=>isActiveLead(l)&&l.followUpDue&&String(l.followUpDue).slice(0,10)<=todayKey).sort((a,b)=>String(a.followUpDue).localeCompare(String(b.followUpDue))),[leads,todayKey]);
 const filteredLeads=useMemo(()=>leads.filter(l=>{
   if(leadFilter==="active"&&!isActiveLead(l))return false;
   if(leadFilter==="due"&&(!isActiveLead(l)||!l.followUpDue||String(l.followUpDue).slice(0,10)>todayKey))return false;
   const q=leadSearch.trim().toLowerCase();
   return !q||[l.fullName,l.leadCode,l.serviceType,l.salesOwnerName].some(v=>String(v||"").toLowerCase().includes(q));
 }),[leads,leadFilter,leadSearch,todayKey]);
 const pendingIncoming=incoming.filter(r=>r.status==="pending").length;
 async function runIdempotent(key,url,body){
   const signature=JSON.stringify({url,body});
   if(workflowRef.current[key]?.signature!==signature)workflowRef.current[key]={signature,nonce:nonce()};
   const result=await api(url,"POST",{...body,nonce:workflowRef.current[key].nonce});
   delete workflowRef.current[key];return result;
 }
 async function refreshQueue(extra=false){
  if(!adminView)return;
  try{const u="/api/crm/workspace/fulfilment-queue"+(extra&&queueCursor?`?cursor=${encodeURIComponent(queueCursor)}`:"");
   const d=await api(u);setVerificationQueue(v=>extra?[...v,...d.items]:d.items);setQueueCursor(d.nextCursor);
  }catch(e){setError(e.message)}
 }
 async function rejectVerification(item){if(!reviewReason.trim())return;setBusy(true);setError("");setNotice("");
  try{await api("/api/crm/workspace/fulfilment-queue","POST",{action:"reject",requestId:item.id,reason:reviewReason});
   setReviewReason("");setNotice("Request rejected with audit record. The Sales Owner can submit corrected evidence.");await refreshQueue();
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function refreshTimeline(id){
   if(!id||isConsultant)return;
   try{const d=await api(`/api/crm/workspace/leads/${encodeURIComponent(id)}/timeline`);if(id===selectedLead)setTimeline(d);}
   catch(e){setError(e.message)}
 }
 useEffect(()=>{if(!selectedLead||isConsultant){setTimeline(null);return;}
   let active=true;
   api(`/api/crm/workspace/leads/${encodeURIComponent(selectedLead)}/timeline`).then(d=>{if(active)setTimeline(d)}).catch(e=>{if(active)setError(e.message)});
   return()=>{active=false};
 },[selectedLead,isConsultant]);
 useEffect(()=>{if(!profile||!adminView)return;let active=true;
  api("/api/crm/workspace/fulfilment-queue").then(d=>{if(active){setVerificationQueue(d.items);setQueueCursor(d.nextCursor)}}).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[profile?.id,adminView]);
 const chosenOwner=ownerUid||(adminView?"all":profile?.id||"");
 const fetchReferrals=useCallback(async (extra=false)=>{
   const p=new URLSearchParams({limit:"30"});if(extra&&refCursor)p.set("cursor",refCursor);
   const data=await api(`/api/crm/workspace/referrals?${p}`);
   setReferrals(v=>extra?[...v,...data.referrals]:data.referrals);setRefCursor(data.nextCursor);
 },[refCursor]);
 const fetchIncoming=useCallback(async(extra=false)=>{
   const p=new URLSearchParams({scope:"incoming",limit:"30"});if(extra&&inCursor)p.set("cursor",inCursor);
   const data=await api(`/api/crm/workspace/referrals?${p}`);
   setIncoming(v=>extra?[...v,...data.referrals]:data.referrals);setInCursor(data.nextCursor);
 },[inCursor]);
 const fetchLeads=useCallback(async(extra=false)=>{
   const p=new URLSearchParams({limit:"30"});if(!isConsultant)p.set("ownerUid",chosenOwner);
   if(extra&&leadCursor)p.set("cursor",leadCursor);
   const data=await api(`/api/crm/workspace/leads?${p}`);
   setLeads(v=>extra?[...v,...data.leads]:data.leads);setLeadCursor(data.nextCursor);
 },[chosenOwner,isConsultant,leadCursor]);
 useEffect(()=>{
   if(!profile)return;
   let live=true;setLoading(true);setError("");
   Promise.all([
     api("/api/crm/workspace/staff").catch(()=>({staff:[]})),
     api("/api/crm/workspace/referrals?limit=30"),
     api("/api/crm/workspace/leads?limit=30"+(isConsultant?"":`&ownerUid=${encodeURIComponent(chosenOwner)}`)),
     canReview?api("/api/crm/workspace/referrals?scope=incoming&limit=30"):Promise.resolve({referrals:[]})
   ]).then(([team,own,lead,review])=>{
     if(!live)return;setMembers(team.staff||[]);setReferrals(own.referrals||[]);setRefCursor(own.nextCursor);
     setLeads(lead.leads||[]);setLeadCursor(lead.nextCursor);
     setIncoming(review.referrals||[]);setInCursor(review.nextCursor);
   }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false)});
   return ()=>{live=false};
 },[profile?.id,isConsultant,chosenOwner,canReview]);
 async function submitReferral(event){event.preventDefault();setBusy(true);setError("");setNotice("");
  try{const signature=JSON.stringify(referral);
    if(referralRequestRef.current?.signature!==signature) referralRequestRef.current={signature,nonce:nonce()};
    const data=await api("/api/crm/workspace/referrals","POST",{...referral,nonce:referralRequestRef.current.nonce});
    referralRequestRef.current=null; // Never duplicate a successful submission on network retry.
    setNotice(data.duplicate?"Referral already received.":"Referral submitted. The Sales Head can now review it.");
    setReferral(baseReferral);await fetchReferrals();
  }catch(e){setError(e.message);}finally{setBusy(false)}
 }
 async function decide(referralId,decision){
  const f=decisionFields[referralId]||{};setBusy(true);setError("");setNotice("");
  try{const body={decision,reason:f.reason||"",salesOwnerUid:f.salesOwnerUid||(adminView?members[0]?.uid||"":profile.id),
       relationshipAdvisorUid:f.relationshipAdvisorUid||"",linkedInvestorId:f.linkedInvestorId||"",allowConsultantFollowUp:f.allowConsultantFollowUp===true};
    const data=await api(`/api/crm/workspace/referrals/${encodeURIComponent(referralId)}/decide`,"POST",body);
    setNotice(decision==="accept"?`Referral accepted and lead created: ${data.leadId}`:"Referral rejected with an audit record.");
    await fetchIncoming();await fetchLeads();
  }catch(e){setError(e.message);}finally{setBusy(false)}
 }
 function updateDecision(id,key,value){setDecisionFields(v=>({...v,[id]:{...v[id],[key]:value}}));}
 async function updateLead(event){event.preventDefault();if(!currentLead)return;setBusy(true);setError("");
   try{await api(`/api/crm/workspace/leads/${encodeURIComponent(currentLead.id)}`,"PATCH",{
      status:status||currentLead.status,nextAction:nextAction||currentLead.nextAction,followUpDue,
      closureReason:reason});setNotice("Lead activity updated without changing the relationship advisor.");await fetchLeads();
   }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function reassign(){if(!currentLead)return;setBusy(true);setError("");
   try{await api(`/api/crm/workspace/leads/${encodeURIComponent(currentLead.id)}/assign`,"POST",{salesOwnerUid:newOwner,reason});
      setNotice("Sales Owner reassigned. The investor Relationship Advisor was not changed.");setSelectedLead("");await fetchLeads();
   }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function submitFollowUp(){if(!currentLead)return;setBusy(true);setError("");setNotice("");
  try{const id=currentLead.id;
    await runIdempotent("followUp",`/api/crm/workspace/leads/${encodeURIComponent(id)}/followups`,followForm);
    setNotice("Contact and next action recorded. The Lead and Investor ownership remain unchanged.");
    setFollowForm(v=>({...v,summary:"",nextAction:""}));await fetchLeads();await refreshTimeline(id);
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function requestMeeting(){if(!currentLead)return;setBusy(true);setError("");setNotice("");
  try{await runIdempotent("meeting",`/api/crm/workspace/leads/${encodeURIComponent(currentLead.id)}/meeting-requests`,meetingForm);
    setNotice("Meeting coordination sent to the relationship Advisor. This is not yet a scheduled meeting.");await refreshTimeline(currentLead.id);
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function requestFulfilment(){if(!currentLead)return;setBusy(true);setError("");setNotice("");
  try{await runIdempotent("fulfilment",`/api/crm/workspace/leads/${encodeURIComponent(currentLead.id)}/fulfilment-requests`,fulfilForm);
    setNotice("Business evidence sent for review; no investment, policy or financial value has been changed.");await refreshTimeline(currentLead.id);
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function verifyBusiness(){if(!currentLead)return;setBusy(true);setError("");setNotice("");
  try{const body=verifyForm.evidenceType==="insurance_policy"?{policyId:verifyForm.policyId}:verifyForm;
    const d=await api(`/api/crm/leads/${encodeURIComponent(currentLead.id)}/verify`,"POST",body);
    setNotice(d.alreadyVerified?"Already verified. No duplicate business was recorded.":"Confirmed source evidence linked. Business is now verified.");await fetchLeads();await refreshQueue();await refreshTimeline(currentLead.id);
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function submitEndorsement(){setBusy(true);setError("");setNotice("");
  try{const result=await runIdempotent("endorsement","/api/crm/workspace/endorsements",endorsementForm);
    setNotice(`Proposed endorsement ${result.id}. A different Admin must verify this change against the correct pending insurance upsell lead.`);
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function submitNote(){if(!currentLead)return;setBusy(true);setError("");
   try{const signature=`${currentLead.id}:${comment}`;
     if(noteRequestRef.current?.signature!==signature) noteRequestRef.current={signature,nonce:nonce()};
     await api(`/api/crm/workspace/leads/${encodeURIComponent(currentLead.id)}/notes`,"POST",{note:comment,nonce:noteRequestRef.current.nonce});
     noteRequestRef.current=null;
     setNotice("Note recorded with staff identity and timestamp.");setComment("");
   }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <div className="grid gap-6 pb-12">
   <BusinessNavigation />
   <header className="rounded-2xl border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-7 sm:py-6">
     <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
       <div><p className="text-xs font-extrabold uppercase tracking-[0.14em] text-cyan-700">Business operations</p>
         <h1 className="mt-1 font-heading text-2xl font-black text-slate-950 sm:text-3xl">My Business Workspace</h1>
         <p className="mt-2 max-w-2xl text-sm text-slate-600">Your daily actions: follow-ups, proposals, meetings and business verification. Performance reports live in Business Overview.</p></div>
       <div className="flex flex-wrap gap-2">{!isConsultant&&profile?.role!=="sales"?<Link href="/leads/create" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white"><Plus size={16}/> New lead</Link>:<button type="button" onClick={()=>{setShowIntroduction(true);document.getElementById("new-business-introduction")?.scrollIntoView({behavior:"smooth",block:"center"});}} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white"><Plus size={16}/> Introduce business</button>}{!isConsultant?<Link href="/sales" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">Business Overview <ArrowRight size={15}/></Link>:null}</div>
     </div>
   </header>
   {loading?<p className="text-sm text-slate-500">Loading authorised business records…</p>:null}
   {error?<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>:null}
   {notice?<p role="status" className="rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-800">{notice}</p>:null}
   <section aria-label="My day" className="gv-card p-4 sm:p-5">
     <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-heading text-xl font-bold text-slate-950">My Day</h2><p className="mt-1 text-xs text-slate-500">Action counts reflect the {leads.length} leads currently loaded{leadCursor?"; more records are available":""}.</p></div>
       {!isConsultant&&profile?.role!=="sales"?<Link href="/meetings" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700">Meetings <ArrowRight size={15}/></Link>:null}</div>
     <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
       {[["Visible leads",leads.length,BriefcaseBusiness],["Active opportunities",leads.filter(isActiveLead).length,ClipboardList],["Due / overdue follow-ups",dueLeads.length,CalendarClock],[(adminView?"Pending verification":"Business introductions"),(adminView?verificationQueue.length:referrals.length),FileText]].map(([label,value,Icon])=><div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4"><Icon size={17} className="text-blue-700"/><p className="mt-2 text-xs font-semibold text-slate-600">{label}</p><p className="mt-1 font-heading text-2xl font-bold text-slate-950">{value}</p></div>)}
     </div>
     {dueLeads.length?<div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-4"><p className="text-sm font-bold text-amber-950">Follow-ups needing attention</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{dueLeads.slice(0,4).map(l=><button key={l.id} type="button" onClick={()=>{setSelectedLead(l.id);setActiveLeadTab(isConsultant?"notes":"work");setStatus(l.status);setNextAction(l.nextAction||"");setFollowUpDue(l.followUpDue||"");}} className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white p-3 text-left text-sm"><span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{l.leadCode||"Lead"} · {l.fullName||l.serviceType}</span><span className="block text-xs text-amber-800">Due {l.followUpDue}</span></span><ArrowRight size={15} className="shrink-0 text-amber-700"/></button>)}</div></div>:<p className="mt-3 text-sm text-slate-500">No due follow-ups identified in the loaded leads.</p>}
   </section>
   {adminView?<details className="gv-card p-4 sm:p-5"><summary className="cursor-pointer text-base font-bold text-slate-950">Approvals & verification <span className="ml-2 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{verificationQueue.length} pending on loaded page</span></summary>
     <p className="text-xs text-slate-500">Source-based verification only. No lead becomes Won simply because a request was submitted.</p>
     <div className="mt-3 grid gap-2">{verificationQueue.length?verificationQueue.map(item=><div key={item.id} className="grid gap-2 rounded-xl border p-3 text-sm">
       <div><strong>{item.leadCode||item.leadId}</strong> · {item.evidenceType.replaceAll("_"," ")} · {item.leadStatus||"Unknown lead"}</div>
       <p className="text-xs text-slate-500">Source: {item.sourceReference||"Not provided"} · Review ID: {item.id}</p>
       <div className="flex flex-wrap gap-2"><button type="button" className={blue} onClick={()=>{
        setSelectedLead(item.leadId);setActiveLeadTab("fulfilment");setStatus(item.leadStatus);setReviewReason("");
        setVerifyForm(v=>({...v,requestId:item.id,evidenceType:item.evidenceType==="other_service"?"completed_service":item.evidenceType,
         policyId:item.evidenceType==="insurance_policy"?item.sourceReference:"",transactionId:["investment_transaction","sip_registration"].includes(item.evidenceType)?item.sourceReference:"",endorsementId:item.evidenceType==="insurance_upgrade"?item.sourceReference:"",actionId:item.evidenceType==="other_service"?item.sourceReference:""}));
       }}>Select for source verification</button></div>
       <input className={field} placeholder="Reason for rejection (at least 15 characters)" value={reviewReason} onChange={e=>setReviewReason(e.target.value)}/>
       <button type="button" className="self-start rounded-lg border border-red-300 px-3 py-2 text-xs font-semibold text-red-700" disabled={busy||reviewReason.trim().length<15} onClick={()=>rejectVerification(item)}>Reject evidence request</button>
     </div>):<p className="text-sm text-slate-500">No pending fulfilment reviews.</p>}</div>
     {queueCursor?<button type="button" className="mt-3 rounded-lg border px-3 py-2 text-sm" onClick={()=>refreshQueue(true)}>Load more reviews</button>:null}
   </details>:null}
   <details id="new-business-introduction" open={showIntroduction} onToggle={e=>setShowIntroduction(e.currentTarget.open)} className="gv-card p-5"><summary className="cursor-pointer font-heading text-xl font-bold">+ Record a new business introduction</summary>
     <p className="mt-1 text-sm text-slate-600">For an existing investor, submit a requirement. An authorised Advisor links their investor record after reviewing the referral.</p>
     <form onSubmit={submitReferral} className="mt-4 grid gap-3 md:grid-cols-2">
     <label className="grid gap-1 text-sm font-semibold">Client / prospect name<input className={field} required minLength={2} value={referral.fullName} onChange={e=>setReferral(v=>({...v,fullName:e.target.value}))}/></label>
     <label className="grid gap-1 text-sm font-semibold">Contact number<input className={field} required value={referral.contactNo} onChange={e=>setReferral(v=>({...v,contactNo:e.target.value}))}/></label>
     <label className="grid gap-1 text-sm font-semibold">Email (optional)<input className={field} type="email" value={referral.email} onChange={e=>setReferral(v=>({...v,email:e.target.value}))}/></label>
     <label className="grid gap-1 text-sm font-semibold">Lead classification<select className={field} value={referral.leadType} onChange={e=>setReferral(v=>({...v,leadType:e.target.value}))}><option value="new_prospect">New prospect</option><option value="existing_investor">Existing investor requirement (verification required)</option></select></label>
     <label className="grid gap-1 text-sm font-semibold">Business type<select className={field} value={referral.businessNature} onChange={e=>setReferral(v=>({...v,businessNature:e.target.value}))}>{BUSINESS_NATURES.map(x=><option key={x} value={x}>{x.replaceAll("_"," ")}</option>)}</select></label>
     <label className="grid gap-1 text-sm font-semibold">Service<select className={field} value={referral.serviceType} onChange={e=>setReferral(v=>({...v,serviceType:e.target.value}))}>{SERVICE_TYPES.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
     <label className="grid gap-1 text-sm font-semibold md:col-span-2">Reason / requirement<textarea className={field} maxLength={1000} value={referral.notes} onChange={e=>setReferral(v=>({...v,notes:e.target.value}))}/></label>
     <label className="flex items-start gap-2 text-sm md:col-span-2"><input type="checkbox" checked={referral.communicationConsent} onChange={e=>setReferral(v=>({...v,communicationConsent:e.target.checked}))} className="mt-1"/>
       <span>Confirmed consent to contact this person has been captured. Do not include PAN, bank, KYC, or portfolio details.</span></label>
     <button type="submit" className={blue} disabled={busy||!referral.communicationConsent}>Submit referral</button></form>
   </details>
   <details className="gv-card p-4 sm:p-5"><summary className="cursor-pointer font-heading text-lg font-bold text-slate-950">Business introductions <span className="ml-2 text-xs font-medium text-slate-500">{referrals.length} loaded</span></summary>
     <p className="mt-1 text-xs text-slate-500">Internal staff introductions and verified outcomes are tracked separately. Counts cover the loaded page, not the entire history. Sensitive investor financial records remain protected.</p>
     <div className="mt-3 grid grid-cols-3 gap-2">{[["Submitted",referrals.length],["Accepted",referrals.filter(r=>r.status==="accepted").length],["Business verified",referrals.filter(r=>r.businessOutcome==="verified").length]].map(([label,value])=><div key={label} className="rounded-lg border p-2"><p className="text-xs text-slate-500">{label}</p><p className="font-bold text-xl">{value}</p></div>)}</div>
     <div className="mt-3 grid gap-2">{referrals.length?referrals.map(x=><div key={x.id} className="rounded-xl border border-slate-200 p-3 text-sm"><p className="font-semibold">{x.serviceType} · {x.businessNature.replaceAll("_"," ")}</p><p className="text-slate-500">{x.status}{x.businessOutcome==="verified"?" · Verified business":""} · {dateDisplay(x.createdAt)} · Reference {x.reference}</p></div>):<p className="text-sm text-slate-500">No business introductions recorded yet.</p>}</div>
     {refCursor?<button type="button" className="mt-3 rounded-lg border px-3 py-2 text-sm" onClick={()=>fetchReferrals(true)}>Load more referrals</button>:null}
   </details>
   {canReview?<details className="gv-card p-4 sm:p-5"><summary className="cursor-pointer font-heading text-lg font-bold text-slate-950">Introductions to review <span className="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{pendingIncoming} pending</span></summary>
     <p className="mt-1 text-sm text-slate-500">Accept only after identity and Advisor scope checks. Existing investors require a verified Investor ID. Each decision is audited.</p>
     <div className="mt-3 grid gap-3">{incoming.filter(x=>x.status==="pending").map(x=>{
       const f=decisionFields[x.id]||{};
       return <div key={x.id} className="grid gap-3 rounded-xl border border-slate-200 p-4"><p className="font-semibold text-sm">{x.fullName} · {x.serviceType} · {x.leadType.replaceAll("_"," ")} · {x.reference}</p><p className="text-sm text-slate-600">{x.contactNo} · {x.email||"No email"} · {x.notes||"No notes"}</p>
         <div className="grid gap-2 md:grid-cols-2"><label className="grid gap-1 text-xs font-semibold">Sales owner<select className={field} value={f.salesOwnerUid||(adminView?members[0]?.uid||"":profile.id)} onChange={e=>updateDecision(x.id,"salesOwnerUid",e.target.value)}>
           {members.map(m=><option value={m.uid} key={m.uid}>{m.fullName}</option>)}</select></label>
           <label className="grid gap-1 text-xs font-semibold">Relationship Advisor UID (if needed)<input className={field} value={f.relationshipAdvisorUid||""} onChange={e=>updateDecision(x.id,"relationshipAdvisorUid",e.target.value)} placeholder="Authorised advisor UID" /></label>
           {x.leadType==="existing_investor"?<label className="grid gap-1 text-xs font-semibold">Verified existing Investor ID<input className={field} value={f.linkedInvestorId||""} onChange={e=>updateDecision(x.id,"linkedInvestorId",e.target.value)} placeholder="Investor record ID" /></label>:null}
           <label className="flex gap-2 items-center text-xs"><input type="checkbox" checked={f.allowConsultantFollowUp===true} onChange={e=>updateDecision(x.id,"allowConsultantFollowUp",e.target.checked)}/>Delegate limited follow-up to original introducer</label></div>
         <label className="grid gap-1 text-xs font-semibold">Reason for decision<input className={field} value={f.reason||""} onChange={e=>updateDecision(x.id,"reason",e.target.value)} placeholder="Minimum 8 characters"/></label>
         <div className="flex gap-2"><button type="button" disabled={busy||(f.reason||"").trim().length<8} onClick={()=>decide(x.id,"accept")} className={blue}>Accept and create Lead</button>
         <button type="button" disabled={busy||(f.reason||"").trim().length<8} onClick={()=>decide(x.id,"reject")} className="rounded-xl border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Reject</button></div>
       </div>;
     })}</div>
     {inCursor?<button type="button" className="mt-3 rounded-lg border px-3 py-2 text-sm" onClick={()=>fetchIncoming(true)}>Load more incoming referrals</button>:null}
   </details>:null}
   <section className="gv-card p-4 sm:p-5" id="business-leads"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-heading text-xl font-bold text-slate-950">Assigned business</h2><p className="mt-1 text-xs text-slate-500">Choose a lead to update its work, proposal or fulfilment. Search covers loaded records only.</p></div>{!isConsultant&&profile?.role!=="sales"?<Link href="/leads/create" className="text-sm font-semibold text-blue-700">+ New lead</Link>:null}</div>
     <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px]"><label className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3"><Search size={16} className="text-slate-400"/><input aria-label="Search loaded leads" className="w-full min-w-0 bg-transparent text-sm outline-none" value={leadSearch} onChange={e=>setLeadSearch(e.target.value)} placeholder="Search lead, investor or service" /></label><select className={field} aria-label="Filter assigned leads" value={leadFilter} onChange={e=>setLeadFilter(e.target.value)}><option value="active">Active</option><option value="due">Due / overdue</option><option value="all">All statuses</option></select></div>
     {!isConsultant?<label className="my-3 flex items-center gap-3 text-sm font-semibold">View owner<select className={field} value={chosenOwner} onChange={e=>{setOwnerUid(e.target.value);setSelectedLead("");}}>
        {adminView?<option value="all">All assigned leads</option>:null}{(members.length?members:[{uid:profile?.id,fullName:"My Leads"}]).map(m=><option key={m.uid} value={m.uid}>{m.fullName}{m.uid===profile?.id?" (me)":""}</option>)}</select></label>:null}
     <div className="mt-3 grid max-h-[420px] gap-2 overflow-y-auto pr-1">{filteredLeads.length?filteredLeads.map(x=><button type="button" key={x.id} onClick={()=>{setSelectedLead(x.id);setActiveLeadTab(isConsultant?"notes":"work");setStatus(x.status);setNextAction(x.nextAction||"");setFollowUpDue(x.followUpDue||"");setVerifyForm(v=>({...v,requestId:""}));}}
       className={`rounded-xl border px-4 py-3 text-left text-sm transition hover:shadow-sm ${selectedLead===x.id?"border-blue-600 bg-blue-50 shadow-sm":"border-slate-200 hover:border-blue-200"}`}>
       <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-slate-950">{x.leadCode} {x.fullName?`· ${x.fullName}`:""}</p><span className="text-xs font-medium text-slate-600">{x.serviceType}</span></div>
       <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500"><span className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">{x.status}</span><span>{x.salesOwnerName||"Assigned owner"}</span><span>· {x.leadType.replaceAll("_"," ")}</span>{x.followUpDue?<span className="font-semibold text-amber-700">· Follow-up {x.followUpDue}</span>:null}</div>
     </button>):<p className="text-sm text-slate-500">No leads match this view or filter.</p>}</div>
     {leadCursor?<button type="button" className="mt-3 rounded-lg border px-3 py-2 text-sm" onClick={()=>fetchLeads(true)}>Load more leads</button>:null}
     {currentLead?<div id="lead-actions" className="mt-5 grid min-w-0 scroll-mt-5 gap-3 rounded-xl border border-blue-200 bg-blue-50/30 p-3 sm:p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-950">{currentLead.leadCode} · {currentLead.fullName||"Selected lead"}</h3>{!isConsultant&&profile?.role!=="sales"?<Link href={`/leads/${currentLead.id}`} className="text-xs font-semibold text-blue-700">Lead details →</Link>:null}</div>
       <div role="tablist" aria-label="Lead actions" className="flex flex-wrap gap-2 border-b border-blue-100 pb-3">{[...(!isConsultant?[["work","Work & follow-ups"]]:[]),["proposals","Proposals"],["notes","Notes & history"],...(!isConsultant?[["fulfilment","Business verification"]]:[])].map(([value,label])=><button key={value} type="button" role="tab" aria-selected={activeLeadTab===value} onClick={()=>setActiveLeadTab(value)} className={`min-h-9 rounded-lg px-3 py-2 text-xs font-semibold ${activeLeadTab===value?"bg-blue-700 text-white":"bg-white text-slate-700 ring-1 ring-blue-100 hover:bg-blue-50"}`}>{label}</button>)}</div>
       {activeLeadTab==="proposals"?<ProposalManager key={currentLead.id} leadId={currentLead.id} readOnly={currentLead.status==="CONVERTED"||currentLead.fulfilmentStatus==="verified"}/>:null}
       {!isConsultant&&activeLeadTab==="work"?<form onSubmit={updateLead} className="grid gap-2 md:grid-cols-2"><label className="grid gap-1 text-sm">Stage<select className={field} value={status} onChange={e=>setStatus(e.target.value)}>{LEAD_STATUSES.filter(s=>s!=="CONVERTED").map(s=><option value={s} key={s}>{s}</option>)}</select></label>
         <label className="grid gap-1 text-sm">Follow-up date<input type="date" className={field} value={followUpDue} onChange={e=>setFollowUpDue(e.target.value)}/></label>
         <label className="grid gap-1 text-sm md:col-span-2">Next action<input className={field} value={nextAction} onChange={e=>setNextAction(e.target.value)} maxLength={500}/></label>
         <label className="grid gap-1 text-sm md:col-span-2">Closure / change reason<input className={field} value={reason} onChange={e=>setReason(e.target.value)}/></label>
         <button className={blue} type="submit" disabled={busy}>Save lead progress</button></form>:null}
       {!isConsultant&&activeLeadTab==="work"?<div className="grid gap-3 border-t border-slate-200 pt-4">
         <h4 className="font-bold text-sm">Stage 2C · Follow-up and meeting coordination</h4>
         <div className="grid gap-2 md:grid-cols-2">
           <label className="grid gap-1 text-xs font-semibold">Contact date<input type="date" className={field} value={followForm.contactDate} onChange={e=>setFollowForm(v=>({...v,contactDate:e.target.value}))}/></label>
           <label className="grid gap-1 text-xs font-semibold">Contact channel<select className={field} value={followForm.channel} onChange={e=>setFollowForm(v=>({...v,channel:e.target.value}))}>{["Call","WhatsApp","Email","In Person","Google Meet","Microsoft Teams","Zoom","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
           <label className="grid gap-1 text-xs font-semibold md:col-span-2">Contact summary<input className={field} value={followForm.summary} onChange={e=>setFollowForm(v=>({...v,summary:e.target.value}))} maxLength={1200}/></label>
           <label className="grid gap-1 text-xs font-semibold">Next action<input className={field} value={followForm.nextAction} onChange={e=>setFollowForm(v=>({...v,nextAction:e.target.value}))} maxLength={500}/></label>
           <label className="grid gap-1 text-xs font-semibold">Follow-up due<input type="date" className={field} value={followForm.followUpDue} onChange={e=>setFollowForm(v=>({...v,followUpDue:e.target.value}))}/></label>
         </div><button type="button" className={blue} onClick={submitFollowUp} disabled={busy||followForm.summary.trim().length<5||followForm.nextAction.trim().length<3}>Record follow-up</button>
         <div className="grid gap-2 md:grid-cols-2"><label className="grid gap-1 text-xs font-semibold">Preferred meeting date<input type="date" className={field} value={meetingForm.preferredDate} onChange={e=>setMeetingForm(v=>({...v,preferredDate:e.target.value}))}/></label><label className="grid gap-1 text-xs font-semibold">Meeting purpose<input className={field} value={meetingForm.reason} onChange={e=>setMeetingForm(v=>({...v,reason:e.target.value}))} maxLength={500}/></label></div>
         <div className="flex flex-wrap gap-2"><button type="button" onClick={requestMeeting} className={blue} disabled={busy||meetingForm.reason.trim().length<8||!meetingForm.preferredDate}>Request meeting</button>{["super_admin","admin","advisor"].includes(profile?.role)?<Link className="rounded-xl border px-4 py-2 text-sm" href={`/meetings/create?leadId=${encodeURIComponent(currentLead.id)}`}>Schedule meeting as Advisor</Link>:null}</div>
         <p className="text-xs text-slate-500">Meeting requests are internal coordination. Only an authorised Advisor can create and publish a meeting or MOM.</p>
       </div>:null}
       {!isConsultant&&activeLeadTab==="fulfilment"?<div className="grid gap-3 border-t border-slate-200 pt-4">
         <h4 className="font-bold text-sm">Stage 2B · Business fulfilment evidence</h4>
         <div className="grid gap-2 md:grid-cols-2"><label className="grid gap-1 text-xs font-semibold">Evidence category<select className={field} value={fulfilForm.evidenceType} onChange={e=>setFulfilForm(v=>({...v,evidenceType:e.target.value}))}>{[["investment_transaction","Investment purchase"],["sip_registration","Confirmed SIP registration"],["insurance_policy","Issued insurance policy"],["insurance_upgrade","Insurance upgrade / endorsement"],["other_service","Other service fulfilment"]].map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label><label className="grid gap-1 text-xs font-semibold">Source record reference (if available)<input className={field} value={fulfilForm.sourceReference} maxLength={160} onChange={e=>setFulfilForm(v=>({...v,sourceReference:e.target.value}))}/></label><label className="grid gap-1 text-xs font-semibold md:col-span-2">Evidence note<input className={field} value={fulfilForm.note} maxLength={1000} onChange={e=>setFulfilForm(v=>({...v,note:e.target.value}))}/></label></div>
         <button className={blue} type="button" disabled={busy||fulfilForm.note.trim().length<8} onClick={requestFulfilment}>Request verification (no financial change)</button>
         {adminView?<div className="grid gap-2 border-t pt-3"><p className="text-sm font-bold">Admin source verification</p><label className="grid gap-1 text-xs font-semibold">Verification type<select className={field} value={verifyForm.evidenceType} onChange={e=>setVerifyForm(v=>({...v,evidenceType:e.target.value}))}><option value="investment_transaction">Confirmed investment transaction</option><option value="sip_registration">SIP schedule + confirmed SIP purchase</option><option value="insurance_policy">Issued insurance policy</option><option value="insurance_upgrade">Approved insurer endorsement (second Admin)</option><option value="completed_service">Completed non-financial service</option></select></label>
           {verifyForm.evidenceType==="insurance_upgrade"?<input className={field} placeholder="Pending CRM endorsement ID" value={verifyForm.endorsementId} onChange={e=>setVerifyForm(v=>({...v,endorsementId:e.target.value}))}/>:verifyForm.evidenceType==="completed_service"?<input className={field} placeholder="Completed investor action ID" value={verifyForm.actionId} onChange={e=>setVerifyForm(v=>({...v,actionId:e.target.value}))}/>:verifyForm.evidenceType==="insurance_policy"?<input className={field} placeholder="Issued policy record ID" value={verifyForm.policyId} onChange={e=>setVerifyForm(v=>({...v,policyId:e.target.value}))}/>:<><input className={field} placeholder="Confirmed investment transaction ID" value={verifyForm.transactionId} onChange={e=>setVerifyForm(v=>({...v,transactionId:e.target.value}))}/>{verifyForm.evidenceType==="sip_registration"?<input className={field} placeholder="SIP schedule ID" value={verifyForm.scheduleId} onChange={e=>setVerifyForm(v=>({...v,scheduleId:e.target.value}))}/>:null}</>}
           {["investment_transaction","sip_registration"].includes(verifyForm.evidenceType)?<div className="grid gap-2"><label className="flex gap-2 text-xs"><input type="checkbox" checked={verifyForm.allowHistorical} onChange={e=>setVerifyForm(v=>({...v,allowHistorical:e.target.checked}))}/> Late-created lead: transaction happened before the lead was recorded</label>{verifyForm.allowHistorical?<textarea className={field} placeholder="Admin exception reason (at least 30 characters, auditable)" value={verifyForm.historicalReason} onChange={e=>setVerifyForm(v=>({...v,historicalReason:e.target.value}))}/>:null}</div>:null}
           <button className={blue} type="button" onClick={verifyBusiness} disabled={busy||currentLead.status!=="COMMITTED — PENDING"}>Verify from source record</button><p className="text-xs text-slate-500">Source records are required. Investment values are not written here. A service completion does not create financial revenue.</p>
           <div className="mt-3 grid gap-2 border-t pt-3"><h5 className="text-sm font-semibold">Propose insurance upgrade endorsement</h5>
             <p className="text-xs text-slate-500">Requires an active insurance policy and an already verified insurer endorsement document linked to the same investor and policy. A different Admin verifies the upsell.</p>
             <div className="grid gap-2 md:grid-cols-2">
               {[['policyId','Policy record ID'],['documentId','Verified endorsement document ID'],['endorsementNumber','Insurer endorsement number']].map(([name,label])=><label key={name} className="grid gap-1 text-xs font-semibold">{label}<input className={field} value={endorsementForm[name]} onChange={e=>setEndorsementForm(v=>({...v,[name]:e.target.value}))}/></label>)}
               <label className="grid gap-1 text-xs font-semibold">Effective date<input type="date" className={field} value={endorsementForm.effectiveDate} onChange={e=>setEndorsementForm(v=>({...v,effectiveDate:e.target.value}))}/></label>
               <label className="grid gap-1 text-xs font-semibold">Updated premium amount (INR)<input type="number" step="0.01" min="0" className={field} value={endorsementForm.newPremiumAmount} onChange={e=>setEndorsementForm(v=>({...v,newPremiumAmount:e.target.value}))}/></label>
               <label className="grid gap-1 text-xs font-semibold">Updated cover (INR)<input type="number" step="0.01" min="0" className={field} value={endorsementForm.newCoverAmount} onChange={e=>setEndorsementForm(v=>({...v,newCoverAmount:e.target.value}))}/></label>
             </div><button type="button" className={blue} disabled={busy||!endorsementForm.policyId||!endorsementForm.documentId||!endorsementForm.endorsementNumber||!endorsementForm.newPremiumAmount||!endorsementForm.newCoverAmount||!endorsementForm.effectiveDate} onClick={submitEndorsement}>Submit endorsement for second Admin approval</button>
           </div>
         </div>:null}
       </div>:null}
       {!isConsultant&&activeLeadTab==="notes"&&timeline?<div className="grid gap-2 border-t pt-4"><h4 className="font-bold text-sm">Linked activity timeline</h4><p className="text-xs text-slate-500">{timeline.meetings.length} meeting(s), {timeline.followUps.length} follow-up(s), {timeline.meetingRequests.length} meeting request(s), {timeline.fulfilmentRequests.length} verification request(s). No confidential MOM content is shown here.</p>{timeline.meetings.slice(0,6).map(m=><p key={m.id} className="text-xs">{m.date} · {m.title} · {m.status} {m.hasMom?"· MOM recorded":""}</p>)}{timeline.followUps.slice(0,5).map(f=><p key={f.id} className="text-xs">{f.date} · {f.channel} · Next: {f.nextAction}</p>)}{timeline.truncated?<p className="text-amber-700 text-xs">Timeline limit reached. Some history may be omitted.</p>:null}</div>:null}
       {activeLeadTab==="notes"?<><label className="grid gap-1 text-sm">Assigned-lead note<textarea className={field} value={comment} onChange={e=>setComment(e.target.value)} maxLength={1000} /></label>
       <button className={blue} type="button" disabled={busy||comment.trim().length<3} onClick={submitNote}>Add note</button></>:null}
       {canReview&&!isConsultant&&activeLeadTab==="work"?<div className="grid gap-2 border-t pt-3"><p className="font-semibold text-sm">Sales Head reassignment (relationship advisor stays unchanged)</p>
         <select className={field} value={newOwner} onChange={e=>setNewOwner(e.target.value)}><option value="">Choose eligible owner</option>{members.map(m=><option key={m.uid} value={m.uid}>{m.fullName}</option>)}</select>
         <button type="button" onClick={reassign} disabled={!newOwner||reason.trim().length<8||busy} className={blue}>Reassign Sales Owner</button></div>:null}
     </div>:null}
   </section>
   <p className="text-xs text-slate-500">CRM coordination does not execute investments, issue insurance policies, create investors, or generate Monthly Wealth Reviews. Those require the existing authorised verification workflows.</p>
 </div>;
}

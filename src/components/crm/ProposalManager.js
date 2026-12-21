"use client";
import { useEffect, useState } from "react";
import { FileText, UploadCloud, Download, CheckCircle2, Clock3, ShieldCheck, RefreshCw } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";
import { PROPOSAL_CATEGORIES, PROPOSAL_STATUS } from "@/lib/crmProposalPolicy";

const field="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none";
const btn="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
async function request(url,method="GET",body,form=false){
 const headers=await authenticatedApiHeaders(form?{}:body?{"Content-Type":"application/json"}:{});
 const res=await fetch(url,{method,headers,body:form?body:body?JSON.stringify(body):undefined});
 const data=await res.json();if(!res.ok)throw new Error(data.error||"Request failed.");return data;
}
const transitions={draft:["in_review","superseded"],in_review:["approved","rejected","superseded"],approved:["sent","superseded"],sent:["accepted","rejected","expired","superseded"]};
export default function ProposalManager({leadId,readOnly=false}){
 const {profile}=useAuth();const [rows,setRows]=useState([]),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),
 [error,setError]=useState(""),[notice,setNotice]=useState(""),[title,setTitle]=useState(""),[category,setCategory]=useState("insurance"),
 [note,setNote]=useState(""),[file,setFile]=useState(null),[fileKey,setFileKey]=useState(0),[statusItem,setStatusItem]=useState(""),
 [target,setTarget]=useState(""),[reference,setReference]=useState(""),[reason,setReason]=useState(""),[channel,setChannel]=useState("Email"),
 [consent,setConsent]=useState(false);
 const admin=["super_admin","admin"].includes(profile?.role);
 async function reload(){if(!leadId)return;setLoading(true);try{const data=await request(`/api/crm/workspace/leads/${encodeURIComponent(leadId)}/proposals`);setRows(data.proposals||[]);}
 catch(e){setError(e.message);}finally{setLoading(false);}}
 useEffect(()=>{let active=true;setRows([]);setError("");if(leadId){
  setLoading(true);request(`/api/crm/workspace/leads/${encodeURIComponent(leadId)}/proposals`).then(d=>{if(active)setRows(d.proposals||[])}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
 }return()=>{active=false}},[leadId]);
 async function upload(e){e.preventDefault();if(!file)return;setBusy(true);setError("");setNotice("");try{
   const data=new FormData();data.append("file",file);data.append("title",title);data.append("category",category);data.append("note",note);
   data.append("nonce",crypto.randomUUID());
   const result=await request(`/api/crm/workspace/leads/${encodeURIComponent(leadId)}/proposals`,"POST",data,true);
   setTitle("");setNote("");setFile(null);setFileKey(v=>v+1);
   setNotice(`Proposal v${result.proposal.version} saved privately. Send it for review before sharing.`);await reload();
  }catch(e){setError(e.message)}finally{setBusy(false)} }
 async function download(id){setBusy(true);setError("");try{
   const headers=await authenticatedApiHeaders();const res=await fetch(`/api/crm/workspace/proposals/${id}/file`,{headers});
   if(!res.ok){const d=await res.json();throw new Error(d.error||"Unable to download.")}
   const blob=await res.blob(),url=URL.createObjectURL(blob),anchor=document.createElement("a");
   anchor.href=url;anchor.download=`GrowVest-Proposal-${id.slice(0,8)}.pdf`;document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
  }catch(e){setError(e.message)}finally{setBusy(false)} }
 async function advance(){if(!statusItem||!target)return;setBusy(true);setError("");setNotice("");try{
  const result=await request(`/api/crm/workspace/proposals/${statusItem}/status`,"POST",{status:target,reference,reason,channel,consentConfirmed:consent});
  setNotice(result.status==="sent"?"External sharing recorded. This screen did not send a message.":"Proposal status recorded in the audit log.");
  setStatusItem("");setTarget("");setReason("");setReference("");setConsent(false);await reload();
 }catch(e){setError(e.message)}finally{setBusy(false)} }
 function allowedNext(row){return (transitions[row.status]||[]).filter(next=>admin||!["approved","rejected"].includes(next)||row.status!=="in_review");}
 return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Lead proposals">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><div className="flex items-center gap-2"><FileText size={19} className="text-blue-700"/><h3 className="font-heading text-lg font-bold text-slate-950">Proposals & Documents</h3></div>
   <p className="mt-1 text-xs leading-5 text-slate-500">Private, versioned PDF proposals. Approvals and manual sharing are audited. This does not place investments or close a lead.</p></div>
   <button type="button" className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold text-slate-700" disabled={busy||loading} onClick={reload}><RefreshCw size={14}/> Refresh</button>
  </div>
  {error?<p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>:null}
  {notice?<p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>:null}
  <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.9fr)]">
   <div className="min-w-0">
    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Proposal versions {loading?"· Loading…":`· ${rows.length}`}</p>
    <div className="mt-2 grid gap-2">{rows.length?rows.map(row=><div key={row.id} className="rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="break-words text-sm font-bold text-slate-900">v{row.version} · {row.title}</p>
       <p className="mt-1 text-xs text-slate-500">{PROPOSAL_CATEGORIES.find(([key])=>key===row.category)?.[1]||row.category} · {row.createdByName}</p></div>
       <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">{PROPOSAL_STATUS[row.status]||row.status}</span></div>
      <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={()=>download(row.id)} disabled={busy} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700"><Download size={14}/> Download PDF</button>
      {allowedNext(row).length?<button type="button" className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold" onClick={()=>{setStatusItem(row.id);setTarget(allowedNext(row)[0]);setReference("");setReason("")}}>Update status</button>:null}</div>
      {statusItem===row.id?<div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3"><label className="grid gap-1 text-xs font-semibold">Next step<select className={field} value={target} onChange={e=>setTarget(e.target.value)}>{allowedNext(row).map(x=><option key={x} value={x}>{PROPOSAL_STATUS[x]}</option>)}</select></label>
       {target==="sent"?<><label className="grid gap-1 text-xs font-semibold">Channel used<select className={field} value={channel} onChange={e=>setChannel(e.target.value)}>{["Email","WhatsApp","In person"].map(c=><option key={c}>{c}</option>)}</select></label><label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-1" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I confirmed the investor's communication consent</label></>:null}
       {["sent","accepted","rejected"].includes(target)?<label className="grid gap-1 text-xs font-semibold">{target==="sent"?"Delivery/log reference":"Investor decision reference"}<input className={field} value={reference} onChange={e=>setReference(e.target.value)} placeholder="Reference in approved communication / record"/></label>:null}
       {target==="rejected"?<label className="grid gap-1 text-xs font-semibold">Reason<input className={field} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason for rejection"/></label>:null}
       <div className="flex gap-2"><button type="button" className={btn} disabled={busy} onClick={advance}>Save status</button><button type="button" className="text-xs font-semibold text-slate-500" onClick={()=>setStatusItem("")}>Cancel</button></div></div>:null}
    </div>):<div className="rounded-xl border border-dashed border-slate-200 p-5 text-center"><Clock3 className="mx-auto text-slate-400" size={20}/><p className="mt-2 text-sm font-semibold text-slate-600">No proposals uploaded</p><p className="text-xs text-slate-500">Create a version when a proposal is ready for review.</p></div>}</div>
   </div>
   <div className="rounded-xl bg-slate-50 p-4"><div className="flex items-center gap-2"><UploadCloud size={18} className="text-blue-700"/><h4 className="text-sm font-bold">Upload a new version</h4></div>
    <p className="mt-1 text-xs text-slate-500">PDF only · up to 8 MB. Do not upload KYC, PAN, bank statements or full investor portfolio records.</p>
    <form onSubmit={upload} className="mt-3 grid gap-3"><label className="grid gap-1 text-xs font-semibold">Proposal title<input className={field} required minLength={5} maxLength={140} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Health cover comparison" disabled={readOnly||busy}/></label>
     <label className="grid gap-1 text-xs font-semibold">Category<select className={field} value={category} onChange={e=>setCategory(e.target.value)} disabled={readOnly||busy}>{PROPOSAL_CATEGORIES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
     <label className="grid gap-1 text-xs font-semibold">PDF file<input key={fileKey} type="file" accept=".pdf,application/pdf" required className="block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:font-semibold file:text-blue-700" onChange={e=>setFile(e.target.files?.[0]||null)} disabled={readOnly||busy}/></label>
     <label className="grid gap-1 text-xs font-semibold">Internal note (optional)<textarea rows={2} className={field} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)} disabled={readOnly||busy}/></label>
     <button className={btn} type="submit" disabled={readOnly||busy||!file||file.size>8*1024*1024||!title.trim()}><UploadCloud size={15}/>{busy?"Saving…":"Save proposal version"}</button></form>
     <div className="mt-3 flex items-start gap-2 text-xs text-slate-500"><ShieldCheck size={16} className="shrink-0 text-emerald-700"/><p>Private storage. Sharing is recorded manually; no WhatsApp/email is sent from this module.</p></div>
   </div>
  </div>
 </section>;
}

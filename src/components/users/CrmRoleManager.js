"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { UserPlus, ShieldCheck, UserRoundCog, Settings2, Eye, CheckCircle2, ChevronDown } from "lucide-react";
import { authenticatedApiHeaders } from "@/lib/firebase/apiAuth";
import { crmRoleCeiling } from "@/lib/crmAccessPolicy";

const types=[{value:"business_consultant",label:"Business Consultant",description:"Internal GrowVest employee · own introductions, assigned work and proposal uploads. No investor financial access."},
 {value:"sales",label:"Sales Only",description:"Manage authorised Sales leads, follow-ups and proposals, without investor portfolio or KYC access."}];
const labels={"referrals.create":"Introduce new business","referrals.read":"View my introductions","referrals.accept":"Approve introductions","referrals.reject":"Reject introductions",
 "leads.read":"View assigned leads","leads.create":"Create leads","leads.update":"Update lead progress","leads.assign":"Assign leads","leads.comment":"Add lead notes",
 "team.read":"View reporting team","proposals.create":"Upload proposals","proposals.read":"View authorised proposals","proposals.transition":"Track proposal progress"};
const defaultDraft={id:"",name:"",description:"",baseRole:"business_consultant",active:false,version:0,grants:{}};
const input="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none";
const primary="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";
async function api(path,method="GET",body){const headers=await authenticatedApiHeaders(body?{"Content-Type":"application/json"}:{});
 const response=await fetch(path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});const json=await response.json();
 if(!response.ok)throw new Error(json.error||"Unable to update access.");return json;}
export default function CrmRoleManager({users=[],profile}){
 const [profiles,setProfiles]=useState([]),[draft,setDraft]=useState(defaultDraft),[selectedUid,setSelectedUid]=useState(""),
 [selectedProfileId,setSelectedProfileId]=useState(""),[preview,setPreview]=useState(null),[reason,setReason]=useState(""),
 [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[advanced,setAdvanced]=useState(false),
 [editing,setEditing]=useState(false),[showCustom,setShowCustom]=useState(false);
 const employees=useMemo(()=>users.filter(u=>["sales","business_consultant"].includes(u.role)),[users]);
 const employee=employees.find(u=>u.id===selectedUid),available=profiles.filter(p=>p.active===true&&p.baseRole===employee?.role);
 const ceiling=crmRoleCeiling({role:draft.baseRole,status:"active",salesEnabled:true,salesDesignation:"head"});
 async function reload(){const data=await api("/api/crm/access/profiles");setProfiles(data.profiles||[]);}
 useEffect(()=>{if(profile?.role==="super_admin")reload().catch(e=>setError(e.message));},[profile?.role]);
 function preset(role){const obj=types.find(t=>t.value===role)||types[0];setDraft({...defaultDraft,baseRole:role,
  name:`${obj.label} · Standard`,description:obj.description,
  grants:Object.fromEntries(crmRoleCeiling({role,status:"active",salesEnabled:true,salesDesignation:"head"}).map(k=>[k,true]))});
  setEditing(true);setShowCustom(true);setAdvanced(false);setError("");setNotice("");}
 function edit(p){setDraft({id:p.id,name:p.name||"",description:p.description||"",baseRole:p.baseRole,
  active:p.active===true,version:p.version,grants:p.grants||{}});setEditing(true);setShowCustom(true);setAdvanced(false);setError("");setNotice("");}
 async function save(){setBusy(true);setError("");setNotice("");try{
  const body={name:draft.name,description:draft.description,baseRole:draft.baseRole,active:draft.active,
   grants:draft.grants,reason,expectedVersion:draft.version};
  if(draft.id)await api(`/api/crm/access/profiles/${encodeURIComponent(draft.id)}`,"PATCH",body);
  else await api("/api/crm/access/profiles","POST",body);
  await reload();setEditing(false);setAdvanced(false);setReason("");
  setNotice(draft.id?"Changes saved and recorded in access history.":"Draft created. Open it to review and publish before assigning.");
 }catch(e){setError(e.message)}finally{setBusy(false)}}
 async function previewAccess(uid){if(!uid)return;setError("");try{const data=await api(`/api/crm/access/preview?uid=${encodeURIComponent(uid)}`);setPreview(data);}catch(e){setError(e.message)}}
 async function assign(){setBusy(true);setError("");setNotice("");try{await api("/api/crm/access/assign","POST",{uid:selectedUid,profileId:selectedProfileId,reason});
  setNotice("Employee access updated. The permission change is recorded in the audit trail.");setReason("");await previewAccess(selectedUid);
 }catch(e){setError(e.message)}finally{setBusy(false)}}
 if(profile?.role!=="super_admin")return <p className="rounded-xl border p-5 text-sm">Only Super Admin can manage restricted CRM roles.</p>;
 return <div className="grid gap-4 pb-4">
  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-heading text-xl font-black text-slate-950">Team roles made simple</h2>
   <p className="mt-1 max-w-2xl text-sm text-slate-600">Choose a standard employee role, assign them to the right team and review their access. Only Super Admin can make a custom role.</p></div>
   <Link href="/users/create" className={primary}><UserPlus size={17}/> Add employee</Link></div>
   <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-sm text-emerald-950"><ShieldCheck size={17} className="mr-2 inline"/> Standard Sales Only and Business Consultant roles are ready to assign. Custom permissions are optional and require approval.</div>
   <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><ShieldCheck size={15} className="text-emerald-700"/> Restricted employee roles cannot gain investor portfolio, KYC, banking, monthly report or user administration access.</p>
  </section>
  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
   <div className="flex items-center gap-2"><UserPlus size={18} className="text-blue-700"/><h3 className="font-heading text-lg font-bold">Assign an employee</h3></div>
   <p className="mt-1 text-xs text-slate-500">Start with an existing employee. Built-in access works without creating a custom profile.</p>
   <div className="mt-4 grid gap-3 md:grid-cols-2"><label className="grid gap-1 text-sm font-semibold">Employee
      <select className={input} value={selectedUid} onChange={e=>{setSelectedUid(e.target.value);setSelectedProfileId("");setPreview(null);}}><option value="">Choose an employee</option>
       {employees.map(u=><option key={u.id} value={u.id}>{u.fullName||u.email} · {types.find(t=>t.value===u.role)?.label||u.role}</option>)}</select></label>
     <label className="grid gap-1 text-sm font-semibold">Access profile<select className={input} disabled={!employee} value={selectedProfileId} onChange={e=>setSelectedProfileId(e.target.value)}>
       <option value="">Standard access for this role</option>{available.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
   <p className="mt-3 text-xs text-slate-500">Reporting manager and primary employee role are set under Staff Access. Changing the profile does not change team ownership or Microsoft login.</p>
   {employee?<div className="mt-3 rounded-xl bg-slate-50 p-4 text-sm"><p className="font-semibold">Employee: {employee.fullName||employee.email}</p><p className="mt-1 text-xs text-slate-600">Primary role: {types.find(t=>t.value===employee.role)?.label||employee.role} · Account: {employee.status||"unknown"}</p></div>:null}
   {employee?<label className="mt-3 grid gap-1 text-sm font-semibold">Reason for access change (required)
     <textarea className={input} rows={2} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Example: Approved Sales responsibility change"/></label>:null}
   <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={()=>previewAccess(selectedUid)} disabled={!selectedUid||busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold"><Eye size={16}/> Preview existing access</button>
   <button type="button" onClick={assign} disabled={busy||!selectedUid||reason.trim().length<8} className={primary}><CheckCircle2 size={16}/> Apply employee access</button></div>
   {preview?<div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/40 p-4"><p className="text-sm font-bold">Current server permissions · v{preview.accessRevision||0}</p>
    <div className="mt-2 flex flex-wrap gap-2">{preview.actions.length?preview.actions.map(a=><span key={a} className="rounded-full border border-blue-100 bg-white px-2 py-1 text-xs text-slate-800">{labels[a]||a}</span>):<span className="text-xs">No CRM actions enabled</span>}</div>
    <p className="mt-3 text-xs text-slate-500">After saving, select Preview again to verify the new effective access.</p></div>:null}
  </section>
  <button type="button" className="flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left text-sm font-bold text-slate-800 shadow-sm" aria-expanded={showCustom} onClick={()=>setShowCustom(v=>!v)}><span className="inline-flex items-center gap-2"><Settings2 size={18} className="text-blue-700"/> Advanced: custom role profiles (optional)</span><ChevronDown size={17} className={showCustom?"rotate-180":""}/></button>
  {showCustom?<section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
   <div className="flex items-center gap-2"><Settings2 size={18} className="text-blue-700"/><h3 className="font-heading text-lg font-bold">Advanced: custom role profiles</h3></div>
   <div className="mt-3 flex flex-wrap gap-2">{types.map(t=><button key={t.value} type="button" onClick={()=>preset(t.value)} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-blue-700">+ Custom {t.label}</button>)}</div>
   <p className="mt-1 text-xs text-slate-500">Only needed when standard permissions are too broad. All changes require a reason and are audited.</p>
   <div className="mt-4 grid gap-2 md:grid-cols-2 lg:grid-cols-3">{profiles.map(p=><button key={p.id} type="button" className={`rounded-xl border p-3 text-left ${editing&&draft.id===p.id?"border-blue-500 bg-blue-50":"border-slate-200"}`} onClick={()=>edit(p)}>
     <p className="text-sm font-semibold">{p.name}</p><p className="mt-1 text-xs text-slate-500">{types.find(t=>t.value===p.baseRole)?.label||p.baseRole} · Version {p.version} · {p.active?"Active":"Draft / Inactive"}</p>
   </button>)}</div>
   {!profiles.length?<p className="mt-3 text-xs text-slate-500">No custom roles yet. Built-in access remains available.</p>:null}
   {editing?<div className="mt-4 grid gap-3 rounded-xl border border-blue-100 bg-blue-50/30 p-4">
     <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">{draft.id?"Edit restricted profile":"Create custom profile"}</h4><button type="button" className="text-xs font-semibold text-slate-500" onClick={()=>setEditing(false)}>Close</button></div>
     <div className="grid gap-3 md:grid-cols-2"><label className="grid gap-1 text-xs font-semibold">Employee role<input className={input} value={types.find(t=>t.value===draft.baseRole)?.label||""} readOnly/></label>
      <label className="grid gap-1 text-xs font-semibold">Profile name<input className={input} maxLength={64} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></label></div>
     <label className="grid gap-1 text-xs font-semibold">Purpose / description<textarea className={input} rows={2} maxLength={500} value={draft.description} onChange={e=>setDraft(d=>({...d,description:e.target.value}))}/></label>
     <button type="button" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)} className="flex items-center gap-2 text-left text-sm font-bold text-blue-700"><ChevronDown size={17} className={advanced?"rotate-180":""}/> {advanced?"Hide":"Customize"} access permissions</button>
     {advanced?<div className="grid gap-2 md:grid-cols-2">{ceiling.map(k=><label key={k} className="flex items-center gap-2 rounded-lg border bg-white p-3 text-xs"><input type="checkbox" checked={draft.grants[k]===true} onChange={e=>setDraft(d=>({...d,grants:{...d.grants,[k]:e.target.checked}}))}/><span>{labels[k]||k}</span></label>)}</div>:null}
     {draft.id?<label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.active} onChange={e=>setDraft(d=>({...d,active:e.target.checked}))}/> Publish this role (available for assignment)</label>:<p className="text-xs text-slate-500">New roles always begin as inactive drafts. Review before publishing.</p>}
     <label className="grid gap-1 text-xs font-semibold">Why is this role change needed?<textarea className={input} rows={2} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Approval reason (at least 8 characters)"/></label>
     <button type="button" className={primary} disabled={busy||reason.trim().length<8||draft.name.trim().length<3} onClick={save}>{draft.id?"Save audited revision":"Create draft"}</button>
   </div>:null}
  </section>:null}
  {error?<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>:null}
  {notice?<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>:null}
 </div>;
}

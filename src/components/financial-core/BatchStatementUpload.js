'use client';
import {useEffect,useRef,useState} from 'react';
import {authenticatedApiHeaders} from '@/lib/firebase/apiAuth';
import Button from '@/components/ui/Button';
import StatusBadge from '@/components/ui/StatusBadge';
import {UploadCloud,FileSpreadsheet,X,Download,ChevronRight,CheckCircle2} from 'lucide-react';
import {inputClassName} from '@/components/ui/Field';
import {isUploadReady as ready} from '@/lib/financial-core/upload-review.mjs';
import {queueStatus,queueCounts,queueFilter,uploadTerminal,eligibleUploads,uploadResult,resetUploadPreview,uploadFormFields,applyDateSuggestion,combinedUploadSummary} from '@/lib/financial-core/daily-upload-experience.mjs';
import {chartDate} from '@/lib/financial-core/valuation-chart.mjs';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const statusTone={Selected:'neutral','Review matches':'info','Mapping required':'warning','Ready to confirm':'success','Review warnings':'warning',Saved:'info',Duplicate:'neutral',Failed:'danger',Processing:'info'};
const money=n=>Number(n).toLocaleString('en-IN',{style:'currency',currency:'INR'});
function FinancialValidation({validation}){
 if(!validation||!validation.errorCount&&!validation.warningCount&&!validation.infoCount)return null;
 return <div className="grid gap-2 text-sm">{[[validation.errors,'Corrections required','border-red-200 bg-red-50 text-red-900'],[validation.warnings,'Verify these values','border-amber-200 bg-amber-50 text-amber-900'],[validation.infos,'Calculated values','border-slate-200 bg-slate-50 text-slate-700']].map(([items,label,style])=>items?.length>0&&<div className={'rounded-lg border p-3 grid gap-2 '+style} key={label}><strong>{label} ({items.length})</strong>{items.map((entry,i)=><div key={i} className="border-t border-current/10 pt-2"><strong>{entry.location}{entry.holding?' · '+entry.holding:''}</strong><p>{entry.detail}</p>{entry.suggestion&&<p className="mt-1">{entry.suggestion}</p>}</div>)}</div>)}</div>;
}
function FileDetails({x,data,busy,patch,onClose,onValidate}){
 const ref=useRef(null);
 useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[]);
 const terminal=uploadTerminal(x),status=queueStatus(x);
 return <dialog ref={ref} aria-label="File upload details" onCancel={e=>{e.preventDefault();onClose();}} className="gv-financial-workspace fixed inset-y-0 left-auto right-0 m-0 h-[100dvh] max-h-none w-full max-w-[700px] overflow-y-auto rounded-none border-l border-[var(--gv-border)] bg-[var(--gv-surface-raised)] p-4 text-[var(--gv-text)] backdrop:bg-black/40 sm:p-5">
  <div className="mb-4 flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="font-heading text-xl">File details</h2><p className="mt-1 break-all text-xs text-[var(--gv-muted)]">{x.file.name}</p><StatusBadge className="mt-2" tone={statusTone[status]}>{status}</StatusBadge></div><Button type="button" variant="secondary" size="sm" autoFocus onClick={onClose}><X size={15}/> Close</Button></div>
  <fieldset disabled={busy} className="grid gap-3">
   <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Source<select className={inputClassName} disabled={terminal} value={x.source} onChange={e=>patch(x.id,resetUploadPreview({source:e.target.value,matches:[],rowCount:null,dates:[],suggestDate:e.target.value==='manual',dateChecked:false,dateSuggestion:null}))}><option value="fundbazaar">Fundbazaar</option><option value="manual">Manual</option></select></label>{x.source==='manual'&&<label className="text-sm">Actual valuation date<input className={inputClassName} type="date" value={x.valuation} disabled={terminal} onChange={e=>patch(x.id,resetUploadPreview({valuation:e.target.value,rowCount:null,dates:[],dateChecked:true,dateSuggestion:null}))}/></label>}</div>
   {x.source==='manual'&&x.dateSuggestion?.status==='suggested'&&<p className="text-xs text-[var(--gv-muted)]">Valuation date suggested from Excel. Verify the date above; editing it requires a fresh preview.</p>}
   {x.source==='manual'&&x.dateSuggestion?.status==='unclear'&&<p className="gv-financial-warning">Excel valuation dates are unclear, incomplete or conflicting. Verify the selected date against the statement before confirming.</p>}
   {x.matches.length>0&&<div className="grid gap-2"><h3 className="font-heading text-lg">Investor matches</h3>{x.matches.map(m=><label key={m.id} className="grid gap-1 text-sm rounded-lg border border-[var(--gv-border)] p-3"><span className="font-semibold">{m.name}{m.panHint&&<span className="font-normal text-xs text-[var(--gv-muted)]"> · {m.panHint}</span>}</span>{m.suggestedName&&<span className="text-xs text-[var(--gv-muted)]">Suggested: {m.suggestedName}</span>}<span className={m.reason==='pan'&&m.investorId?'text-xs text-[var(--gv-success)]':'text-xs text-[var(--gv-muted)]'}>{m.message}</span><select aria-label={'Investor for '+m.name} className={inputClassName} disabled={terminal||m.allowedInvestorIds?.length===0} value={m.investorId} onChange={e=>patch(x.id,resetUploadPreview({matches:x.matches.map(y=>y.id===m.id?{...y,investorId:e.target.value}:y),status:'Review matches',rowCount:null,dates:[]}))}><option value="">Select investor</option>{data.investors.filter(i=>m.allowedInvestorIds==null||m.allowedInvestorIds.includes(i.id)).map(i=><option key={i.id} value={i.id}>{i.name} ({i.id})</option>)}</select></label>)}</div>}
   {x.error&&<p role="alert" className="gv-financial-alert">{x.error}</p>}
   <FinancialValidation validation={x.validation}/>
   {x.preview?.validation?.warningCount>0&&<label className="flex gap-2 items-start text-sm rounded-lg border border-[var(--gv-border)] p-3"><input type="checkbox" checked={x.reviewed===true} onChange={e=>patch(x.id,{reviewed:e.target.checked})}/><span>I have verified these warnings against the actual investment records and confirm the displayed values are correct.</span></label>}
   {x.preview&&<div className="grid gap-2"><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[['Holdings',x.preview.rows.length],['New holdings',x.preview.rows.filter(r=>['opening','new confirmed purchases'].includes(r.operation)).length],['Confirmed purchases',x.preview.transactions?.length||0]].map(([k,v])=><div className="rounded-lg bg-[var(--gv-surface-subtle)] p-3" key={k}><p className="text-xs text-[var(--gv-muted)]">{k}</p><p className="font-heading text-xl">{v}</p></div>)}</div><details open><summary className="gv-financial-disclosure cursor-pointer">Financial preview</summary><div className="gv-financial-table overflow-x-auto"><table className="text-sm w-full text-left"><thead><tr>{['Investor','Holding','Product','Operation','Date','Invested','Value'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{x.preview.rows.map(r=><tr key={r.id}>{[data.investors.find(i=>i.id===r.investorId)?.name||r.investorId,r.name,[r.product,r.productSubcategory,r.managementModel].filter(Boolean).join(' / '),({opening:'New holding',valuation:'Valuation update','confirmed purchases':'Confirmed purchases','new confirmed purchases':'New holding / confirmed purchases'})[r.operation]||r.operation,chartDate(r.date),money(r.cost),money(r.value)].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div></details></div>}
   {!terminal&&<div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" disabled={!data.commencement||busy} onClick={()=>onValidate(x)}>Validate this file</Button><Button type="button" onClick={onClose}>{ready(x)?'Done — ready to confirm':'Done'}</Button></div>}
  </fieldset>
 </dialog>;
}
export default function BatchStatementUpload({data,onSaved,onDownloadTemplate,embedded=false}){
 const [files,F]=useState([]),[dragging,Drag]=useState(false),[selectionNote,Notice]=useState(''),[source,S]=useState('fundbazaar'),[valuation,V]=useState(today),[busy,B]=useState(false),[working,W]=useState(''),[selected,Select]=useState(''),[filter,Filter]=useState('all');
 const busyRef=useRef(false);
 useEffect(()=>{try{const v=localStorage.getItem('gv-financial-upload-source');if(['manual','fundbazaar'].includes(v))S(v);}catch{}},[]);
 const setSource=v=>{S(v);try{localStorage.setItem('gv-financial-upload-source',v);}catch{}};
 const patch=(id,change)=>F(old=>old.map(x=>x.id===id?{...x,...change}:x));
 async function request(x,action){
  const form=new FormData();
  for(const [k,v] of Object.entries(uploadFormFields(x,action,data.commencement)))form.append(k,v);
  const r=await fetch('/api/financial-core',{method:'POST',headers:await authenticatedApiHeaders(),body:form});const result=await r.json();
  if(!r.ok){const e=Error(result.error||'Upload failed');e.validation=result.validation;e.dateSuggestion=result.dateSuggestion;throw e;}return result;
 }
 async function process(action,targets=files){
  if(busyRef.current||!data.commencement)return;
  const work=eligibleUploads(targets,action);if(!work.length)return;
  busyRef.current=true;B(true);
  try{for(const x of work){W(x.id);try{const r=await request(x,action),next=uploadResult(r,action,x);patch(x.id,{...next,...applyDateSuggestion(x,r.dateSuggestion),...(next.preview?{rowCount:next.preview.rows.length,dates:[...new Set(next.preview.rows.map(r=>r.date))].sort()}:{})});}catch(e){patch(x.id,{status:'Failed',error:e.message,validation:e.validation||null,reviewed:false,preview:null,rowCount:null,dates:[],...applyDateSuggestion(x,e.dateSuggestion)});}}if(action==='confirm')try{await onSaved?.();}catch(e){Notice('Portfolio refresh failed after the confirmation attempt. Check each file status and refresh.');}}
  finally{W('');B(false);busyRef.current=false;}
 }
 function add(list){
  if(busyRef.current)return;
  const incoming=Array.from(list),remaining=Math.max(0,30-files.length);
  const added=incoming.slice(0,remaining).map(file=>({id:crypto.randomUUID(),file,source,valuation,matches:[],status:'Ready',suggestDate:source==='manual',dateChecked:false}));
  Notice(incoming.length>remaining?'Maximum 30 queued files. '+(incoming.length-remaining)+' file(s) not added. Remove completed or queued files first.':'');
  if(!added.length)return;F(old=>[...old,...added].slice(0,30));Filter('all');if(data.commencement)void process('preview',added);
 }
 const totals=queueCounts(files),combinedReady=combinedUploadSummary(files,'ready'),combinedSaved=combinedUploadSummary(files,'saved'),shown=queueFilter(files,filter),current=files.find(x=>x.id===selected);
 const name=x=>[...new Set(x.matches.map(m=>data.investors.find(i=>i.id===m.investorId)?.name||m.suggestedName||m.name))].join(', ');
 const matchLabel=x=>x.matches.length===1&&x.matches[0].investorId?(x.matches[0].reason==='pan'?'PAN matched':x.matches[0].reason==='name'?'Exact name match':'Investor selected'):x.matches.length>1?x.matches.length+' investor identities':'';
 return <div className={"gv-financial-workspace gv-upload-workspace min-w-0 "+(embedded?"":"gv-card")}>
  {!embedded&&<h2 className="gv-upload-standalone-title font-heading text-lg">Multiple statement upload</h2>}
  <fieldset disabled={busy} className="gv-upload-fieldset">
   <div className="gv-upload-entry">
    <div className="gv-upload-settings">
     <div className="gv-upload-setting">
      <span className="gv-upload-label">Statement source</span>
      <div className="gv-upload-source" role="group" aria-label="Statement source for new files">
       {[['manual','Manual'],['fundbazaar','Fundbazaar']].map(([id,label])=><button key={id} type="button" aria-pressed={source===id} onClick={()=>setSource(id)}>{label}</button>)}
      </div>
     </div>
     {source==='manual'?<label className="gv-upload-setting"><span className="gv-upload-label">Actual valuation date</span><input aria-label="Actual valuation date for new files" title="Actual valuation date for new files" type="date" className={inputClassName+' gv-upload-date !min-h-10'} value={valuation} onChange={e=>V(e.target.value)}/></label>:<div className="gv-upload-setting"><span className="gv-upload-label">Actual valuation date</span><div className="gv-upload-statement-date">Read from Fundbazaar statement</div></div>}
     {onDownloadTemplate&&<button type="button" className="gv-upload-template" onClick={onDownloadTemplate}><Download size={16} aria-hidden="true"/> Download Manual Excel Template</button>}
    </div>
    <label className={'gv-financial-dropzone gv-refined-dropzone '+(dragging?'is-dragging':'')} onDragOver={e=>{e.preventDefault();if(!busy)Drag(true);}} onDragLeave={()=>Drag(false)} onDrop={e=>{e.preventDefault();Drag(false);if(!busy)add(e.dataTransfer.files);}}>
     <span className="gv-upload-icon"><UploadCloud size={26} aria-hidden="true"/></span>
     <span className="gv-upload-drop-title">{files.length?'Add more Excel files':'Drag and drop Excel files here'}</span>
     <span className="gv-upload-drop-hint">XLS or XLSX · Up to 30 files · 5 MB each</span>
     <span className="gv-upload-choose"><UploadCloud size={16} aria-hidden="true"/> Choose files</span>
     <input aria-label="Choose Excel files" className="sr-only" type="file" multiple accept=".xls,.xlsx" onChange={e=>{add(e.target.files);e.target.value='';}}/>
    </label>
   </div>
   {selectionNote&&<p role="status" className="gv-financial-warning mx-4 mb-3">{selectionNote}</p>}
   {files.length>0&&<>
   <div className="gv-upload-queue-bar">
    <div className="gv-upload-queue-filters" role="group" aria-label="Filter upload files">
     <h2 className="font-heading gv-upload-queue-title">Selected files ({totals.total})</h2>
     {filter!=='all'&&<button type="button" className="gv-upload-filter" onClick={()=>Filter('all')}>Show all</button>}
     {[['ready','ready',totals.ready],['review','review',totals.review],['failed','failed',totals.failed],['completed','completed',totals.saved+totals.duplicate]].filter(([id,,count])=>count>0||filter===id).map(([id,label,count])=><button type="button" key={id} className={'gv-upload-filter gv-upload-filter-'+id} aria-pressed={filter===id} onClick={()=>Filter(filter===id?'all':id)}>{count} {label}</button>)}
    </div>
    {files.some(uploadTerminal)&&<button type="button" className="gv-upload-template" onClick={()=>{F(old=>old.filter(x=>!uploadTerminal(x)));Select('');Filter('all');}}>Clear completed</button>}
   </div>
   <div className="gv-upload-list min-w-0 overflow-y-auto" tabIndex={0} aria-label="Upload file queue">
    <div className="gv-upload-grid gv-upload-head sticky top-0 z-[1] bg-[var(--gv-surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--gv-muted)]"><span>File / investor</span><span>Source</span><span>Valuation date</span><span>Holdings</span><span>Validation status</span><span>Actions</span></div>
    {shown.map(x=>{const status=working===x.id?'Processing':queueStatus(x);return <div className={"gv-upload-grid grid min-w-0 items-center gap-2 border-t border-[var(--gv-border)] px-3 py-2 text-sm "+(status==="Failed"?"bg-[var(--gv-danger-soft)]":status==="Review warnings"||status==="Mapping required"||status==="Review matches"?"bg-[var(--gv-warning-soft)]":"")} key={x.id}><button type="button" onClick={()=>Select(x.id)} className="flex min-w-0 items-start gap-2 text-left"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[var(--gv-success-soft)] text-[var(--gv-success)]"><FileSpreadsheet size={16}/></span><span className="min-w-0"><span className="block break-words font-semibold">{x.file.name}</span>{name(x)&&<span className="block break-words text-xs text-[var(--gv-muted)]">{name(x)}{matchLabel(x)?' · '+matchLabel(x):''}</span>}</span></button><span className="text-xs text-[var(--gv-muted)]">{x.source==='manual'?'Manual':'Fundbazaar'}</span><span className="text-xs text-[var(--gv-muted)]">{x.source==='manual'?chartDate(x.valuation):x.dates?.length?(x.dates.length>1?chartDate(x.dates[0])+' – '+chartDate(x.dates.at(-1)):chartDate(x.dates[0])):'Statement date'}{x.source==='manual'&&x.dateSuggestion?.status==='suggested'&&<span className="block text-[11px] text-[var(--gv-success)]">From Excel (suggested)</span>}{x.source==='manual'&&x.dateSuggestion?.status==='unclear'&&<span className="block text-[11px] text-amber-700">Verify date</span>}</span><span className="text-xs tabular-nums">{x.preview?.rows?.length??x.rowCount??'—'}<span className="gv-upload-mobile-label"> holdings</span></span><div className="min-w-0"><StatusBadge tone={statusTone[status]}>{status==="Failed"?"Failed validation":status}</StatusBadge>{!x.error&&x.validation?.warningCount>0&&<p className="text-[11px] text-[var(--gv-muted)]">{x.validation.warningCount} warning(s)</p>}{x.error&&<p className="truncate text-[11px] text-[var(--gv-danger)]" title={x.error}>{x.error}</p>}</div><div className="gv-upload-row-actions"><Button size="sm" variant="secondary" onClick={()=>Select(x.id)}><ChevronRight size={13}/>{["Failed","Review warnings","Mapping required","Review matches"].includes(status)?"Review":"Details"}</Button><Button size="sm" className="gv-upload-remove" variant="quiet" aria-label={'Remove '+x.file.name} onClick={()=>{F(old=>old.filter(y=>y.id!==x.id));if(selected===x.id)Select('');Notice('');}}><X size={15}/></Button></div></div>;})}
    {!shown.length&&<p className="p-4 text-center text-sm text-[var(--gv-muted)]">No files in this status.</p>}
   </div></>}
  </fieldset>
  {files.length>0&&<div className="gv-upload-confirm-bar" aria-live="polite"><div className="min-w-0 text-xs text-[var(--gv-muted)]"><p>{busy?'Processing files…':totals.total+' files · '+totals.ready+' ready · '+totals.review+' review · '+totals.failed+' failed · '+totals.saved+' saved'+(totals.duplicate?' · '+totals.duplicate+' duplicate':'')}</p>{!busy&&combinedReady.rows>0&&<p className="mt-1 text-[var(--gv-text)]"><strong>Ready preview:</strong> {combinedReady.rows} holding rows · {combinedReady.newHoldings} new holdings · {combinedReady.valuations} valuation updates · {combinedReady.additionalHoldings} existing holdings with additional purchases{combinedReady.purchases>0?' · '+combinedReady.purchases+' purchase transactions':''}</p>}{!busy&&combinedSaved.rows>0&&<p className="mt-1 text-[var(--gv-text)]"><strong>Saved:</strong> {combinedSaved.rows} holding rows · {combinedSaved.newHoldings} new · {combinedSaved.valuations} valuation updates · {combinedSaved.additionalHoldings} with additional purchases</p>}</div><div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={busy||!data.commencement||!files.some(x=>!uploadTerminal(x)&&!ready(x))} onClick={()=>process('preview',files.filter(x=>!ready(x)))}>Validate pending files</Button><Button size="sm" disabled={busy||!data.commencement||!totals.ready} onClick={()=>process('confirm')}><CheckCircle2 size={15} aria-hidden="true"/> Confirm {totals.ready} valid {totals.ready===1?'file':'files'}</Button></div></div>}
  {current&&<FileDetails key={current.id} x={current} data={data} busy={busy} patch={patch} onClose={()=>Select('')} onValidate={x=>process('preview',[x])}/>}
 </div>;
}

'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {UploadCloud,History,LineChart,Edit3,RefreshCw,Download,UserRound,CheckCircle2,Clock3,FileSpreadsheet,X,ChevronRight} from 'lucide-react';
import {authenticatedApiHeaders} from '@/lib/firebase/apiAuth';
import {dailyCoverage,pendingValuationInvestors} from '@/lib/financial-core/daily-upload-experience.mjs';
import {chartDate} from '@/lib/financial-core/valuation-chart.mjs';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedTabs from '@/components/ui/SegmentedTabs';
import {inputClassName} from '@/components/ui/Field';
import Skeleton from '@/components/ui/Skeleton';
import BatchStatementUpload from './BatchStatementUpload';
import SimpleInvestments from './SimpleInvestments';
import InvestmentDrawer from './InvestmentDrawer';
import {HistoricalValuations,UploadHistory} from './DataCentreHistory';
import {downloadManualTemplate} from './manual-template-download';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const tabs=[{value:'upload',label:'Upload statements',icon:UploadCloud},{value:'manual',label:'Manual update',icon:Edit3},{value:'history',label:'Upload history',icon:History},{value:'valuation',label:'Historical valuations',icon:LineChart}];
function PendingValuationDrawer({data,date,onClose}){
 const ref=useRef(null);useEffect(()=>{const el=ref.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[]);
 const names=new Map((data.investors||[]).map(i=>[i.id,i.name]));
 const pending=pendingValuationInvestors(data.rows,date).sort((a,b)=>(names.get(a.investorId)||a.investorId).localeCompare(names.get(b.investorId)||b.investorId));
 return <dialog ref={ref} aria-label="Pending portfolio valuations" onCancel={e=>{e.preventDefault();onClose();}} className="gv-financial-workspace fixed inset-y-0 left-auto right-0 m-0 h-[100dvh] max-h-none w-full max-w-[640px] overflow-y-auto rounded-none border-l border-[var(--gv-border)] bg-[var(--gv-surface-raised)] p-4 text-[var(--gv-text)] backdrop:bg-black/40 sm:p-5">
 <div className="flex items-start justify-between gap-3"><div><h2 className="font-heading text-xl">Pending valuations</h2><p className="text-xs text-[var(--gv-muted)]">Coverage date: {chartDate(date)} · {pending.length} investors</p></div><Button autoFocus size="sm" variant="secondary" onClick={onClose}><X size={14}/> Close</Button></div>
 <p className="my-3 text-xs text-[var(--gv-muted)]">Only active holdings with a date earlier than the selected coverage date, or no recorded valuation date. This is a current-portfolio coverage check, not historical reconstruction.</p>
 {!pending.length?<div className="gv-financial-empty">All active investor holdings meet this coverage date.</div>:<div className="grid gap-2">{pending.map(p=><details key={p.investorId} className="gv-card-flat p-3"><summary className="cursor-pointer list-none"><div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="break-words font-semibold">{names.get(p.investorId)||p.investorId}</p><p className="text-xs text-[var(--gv-muted)]">{p.holdings.length} of {p.total} holdings pending{p.manual?' · '+p.manual+' Manual':''}{p.fundbazaar?' · '+p.fundbazaar+' Fundbazaar':''}</p></div><ChevronRight size={15} className="shrink-0"/></div></summary><div className="mt-3 grid gap-2 border-t border-[var(--gv-border)] pt-3">{p.holdings.map((h,i)=><div key={h.id||i} className="flex flex-wrap justify-between gap-1 text-sm"><div className="min-w-0"><p className="break-words font-medium">{h.name||'Investment'}</p><p className="text-xs text-[var(--gv-muted)]">{[h.product,h.source==='manual'?'Manual':h.source==='fundbazaar'?'Fundbazaar':h.source,h.account].filter(Boolean).join(' · ')}</p></div><span className="text-xs text-amber-700">{h.date?chartDate(h.date):'No recorded date'}</span></div>)}{names.has(p.investorId)&&<Link href={'/investors/'+encodeURIComponent(p.investorId)+'?tab=portfolio'} className="text-xs font-semibold text-[var(--gv-blue)] hover:underline">View investor portfolio →</Link>}</div></details>)}</div>}
 </dialog>;
}
export default function DailyPortfolioWorkspace(){
 const [data,D]=useState(null),[tab,T]=useState('upload'),[date,F]=useState(today),[busy,B]=useState(true),[error,E]=useState(''),[operation,O]=useState(null),[pendingOpen,PendingOpen]=useState(false);
 const load=useCallback(async()=>{B(true);E('');try{const r=await fetch('/api/financial-core',{headers:await authenticatedApiHeaders(),cache:'no-store'});const v=await r.json();if(!r.ok)throw Error(v.error||'Unable to load portfolio updates');D(v);}catch(e){E(e.message);}finally{B(false);}},[]);
 useEffect(()=>{load();},[load]);
 const cov=dailyCoverage(data?.rows,date),last=data?.uploads?.find(x=>x.archive);
 const latest=last?.valuationDate;const uploaded=last?.createdAt?new Date(last.createdAt):null;const uploadedLabel=uploaded&&Number.isFinite(uploaded.getTime())?uploaded.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
 async function template(){try{await downloadManualTemplate(data?.catalog);}catch(e){E('Template download failed: '+e.message);}}
 return <section className="gv-financial-workspace gv-daily-workspace grid min-w-0 gap-3 p-3 sm:p-5">
  <PageHeader title="Portfolio Updates" description="Daily portfolio valuations and statement management" action={<><label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--gv-muted)]">Coverage date <input type="date" aria-label="Valuation coverage as of" title="Every active holding must have a valuation on or after this coverage date. It does not change the valuation date." aria-describedby="gv-daily-coverage-explanation" className={inputClassName+' !min-h-9 !w-auto'} value={date} max={today()} onChange={e=>{if(e.target.value)F(e.target.value);}}/></label><Button variant="secondary" size="sm" disabled={busy} onClick={load}><RefreshCw size={15}/> Refresh</Button></>}/>
  {error&&<p className="gv-financial-alert" role="alert">{error}</p>}
  {!data?busy?<div role="status" aria-label="Loading portfolio updates"><Skeleton className="h-24 w-full"/></div>:null:<>
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Daily valuation coverage">
  {[[ 'Investors with active holdings',cov.investors,'text-[var(--gv-blue)] bg-[var(--gv-blue-soft)]',UserRound],['Fully updated',cov.updated,'text-[var(--gv-success)] bg-[var(--gv-success-soft)]',CheckCircle2],['Pending valuation',cov.pending,'text-amber-700 bg-[var(--gv-warning-soft)]',Clock3],['Manual holdings updated',cov.manualUpdated+' / '+cov.manual,'text-[var(--gv-muted)] bg-[var(--gv-surface-subtle)]',FileSpreadsheet]].map(([label,value,tone,Icon])=><Card key={label} as={label==='Pending valuation'?'button':'section'} {...(label==='Pending valuation'?{type:'button',onClick:()=>PendingOpen(true),'aria-label':'View pending investor valuations','aria-haspopup':'dialog'}:{})} className={"gv-daily-metric flex min-w-0 items-center justify-between gap-2 text-left "+(label==='Pending valuation'?'cursor-pointer hover:border-[var(--gv-blue)] focus-visible:outline-2 focus-visible:outline-[var(--gv-blue)]':'')}><span className="block min-w-0"><span className="block text-xs font-semibold text-[var(--gv-muted)]">{label}</span><span className={"gv-daily-metric-value font-heading tabular-nums "+(label==='Fully updated'?'gv-daily-metric-success':label==='Pending valuation'?'gv-daily-metric-pending':'')}>{value}</span>{label==='Pending valuation'&&<span className="gv-daily-pending-link">View pending →</span>}</span><span className={'hidden h-9 w-9 shrink-0 place-items-center rounded-lg sm:grid '+tone}><Icon size={17}/></span></Card>)}
  </div>
  <p id="gv-daily-coverage-explanation" className="sr-only">Coverage checks active holdings valued on or after the selected date. It does not change the valuation date.</p>
  {!data.commencement&&<p className="gv-financial-warning">Set the one-time opening valuation date in <Link href="/settings/financial" className="font-semibold underline">Financial Settings</Link> before uploading.</p>}
  <Card className="min-w-0 overflow-hidden"><SegmentedTabs items={tabs} value={tab} onChange={T} ariaLabel="Portfolio update sections" className="gv-daily-tabs"/>
  <div hidden={tab!=='upload'}><BatchStatementUpload data={data} onSaved={load} onDownloadTemplate={template} embedded/></div>
  {tab==='manual'&&<div className="grid gap-2 p-3"><div className="flex flex-wrap justify-end gap-2"><Button size="sm" onClick={()=>O({action:'add'})}>Add Investment</Button><Button size="sm" variant="secondary" onClick={template}><Download size={14}/> Excel template</Button></div><SimpleInvestments initialAction="daily" lockedAction onSaved={load}/></div>}
  {tab==='history'&&<div className="p-3"><UploadHistory/></div>}
  {tab==='valuation'&&<div className="p-3"><HistoricalValuations investors={data.investors||[]}/></div>}
  <div className="gv-daily-archive"><div className="gv-daily-archive-meta">{last?<><strong>Last archived statement</strong><span>Valuation: {latest?chartDate(latest):'Not recorded'}</span><span>Uploaded: {uploadedLabel||'Not recorded'}</span></>:<span>No archived statement yet</span>}</div><button type="button" className="gv-upload-template" onClick={()=>T('history')}>Upload history →</button></div>
  </Card>
  </>}
  {pendingOpen&&data&&<PendingValuationDrawer data={data} date={date} onClose={()=>PendingOpen(false)}/>}
  {operation&&<InvestmentDrawer operation={operation} onClose={()=>O(null)} onSaved={load}/>}
 </section>;
}

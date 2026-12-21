'use client';
import {useEffect,useRef,useState} from 'react';
import {Plus,CalendarPlus,CalendarDays,Wallet,TrendingUp,IndianRupee,Clock3} from 'lucide-react';
import Link from 'next/link';
import {useAuth} from '@/contexts/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import {Field,inputClassName} from '@/components/ui/Field';
import {authenticatedApiHeaders} from '@/lib/firebase/apiAuth';
import {withdrawalTotals} from '@/lib/financial-core/withdrawal-planning.mjs';
import {inr,today,linesOf} from '@/lib/financial-core/withdrawal-experience.mjs';
import WithdrawalOperations from './WithdrawalOperations';
import DirectWithdrawal from './DirectWithdrawal';
import WithdrawalPlanDrawer from './WithdrawalPlanDrawer';
import WithdrawalPlanDetails from './WithdrawalPlanDetails';
async function call(path,body){const r=await fetch('/api/financial-core'+path,{headers:await authenticatedApiHeaders(body?{'Content-Type':'application/json'}:{}),cache:'no-store',...(body?{method:'POST',body:JSON.stringify(body)}:{})});const result=await r.json();if(!r.ok)throw Error(result.error||'Withdrawal request failed');return result;}
export default function WithdrawalWorkspace({investorId='',onSaved}={}){
 const {profile}=useAuth();const [directory,D]=useState([]),[id,I]=useState(investorId),[search,S]=useState(''),[data,V]=useState(null),[catalog,C]=useState(null),[commencement,H]=useState(''),[error,E]=useState(''),[message,M]=useState(''),[loading,L]=useState(false),[drawer,Drawer]=useState(''),[selected,P]=useState('');
 const generation=useRef(0);
 useEffect(()=>{let active=true;call('').then(x=>{if(active){D(x.investors||[]);C(x.catalog);H(x.commencement);}}).catch(e=>{if(active)E(e.message);});return()=>{active=false;};},[]);
 async function load(i){const q='?'+new URLSearchParams({investorId:i});const [a,b]=await Promise.all([call('/manage'+q),call('/withdrawals'+q)]);return {...a,...b};}
 useEffect(()=>{let active=true;generation.current++;V(null);P('');Drawer('');M('');E('');if(id){L(true);load(id).then(v=>{if(active)V(v);}).catch(e=>{if(active)E(e.message);}).finally(()=>{if(active)L(false);});}else L(false);return()=>{active=false;};},[id]);
 const refresh=async(msg,close=false)=>{const g=generation.current;M(msg||'Withdrawal records updated.');if(close)Drawer('');try{const v=await load(id);if(g===generation.current){V(v);onSaved?.();}}catch(e){if(g===generation.current)E('Operation recorded. Refresh withdrawal records to see the updated portfolio.');}};
 const plan=data?.rows.find(p=>p.id===selected),stats=withdrawalTotals(data?.rows||[]),name=directory.find(x=>x.id===id)?.name||'Selected investor',purposes=catalog?.withdrawalPurposes||[];
 const choose=pid=>{P(pid);Drawer('details');};
 const enabled=!!data&&!!commencement&&!loading;
 return <section className="gv-financial-workspace gv-withdraw-workspace grid min-w-0 gap-3 p-3 sm:p-5">
  <PageHeader title="Withdrawals & Reallocation" description="Manage confirmed withdrawals, upcoming plans and pending reinvestments." action={<><Button size="sm" variant="secondary" disabled={!enabled} onClick={()=>Drawer('plan')}><CalendarPlus size={16}/> Plan withdrawal / reallocation</Button><Button size="sm" disabled={!enabled} onClick={()=>Drawer('direct')}><Plus size={16}/> Record withdrawal</Button></>}/>
  {!investorId&&<Card className="gv-withdraw-investor"><Field label="Investor"><input className={inputClassName+' !min-h-10'} placeholder="Search investor" value={search} onChange={e=>S(e.target.value)}/></Field><select aria-label="Select investor" className={inputClassName+' !min-h-10'} value={id} onChange={e=>I(e.target.value)}><option value="">Select investor</option>{directory.filter(i=>i.id===id||i.name.toLowerCase().includes(search.toLowerCase())).map(i=><option key={i.id} value={i.id}>{i.name}{directory.filter(j=>j.name===i.name).length>1?' ('+i.id.slice(-8)+')':''}</option>)}</select>{id&&<Link href={'/investors/'+encodeURIComponent(id)+'?tab=portfolio'} className="text-xs font-semibold text-[var(--gv-blue)]">View investor profile →</Link>}</Card>}
  {error&&<p role="alert" className="gv-financial-alert">{error}</p>}{message&&<p role="status" className="text-sm text-[var(--gv-success)]">{message}</p>}
  {!id?<p className="gv-financial-empty">Select an investor to manage withdrawals.</p>:loading?<p className="gv-financial-empty" role="status">Loading withdrawal records…</p>:data&&<>
   {!commencement&&<p className="gv-financial-warning">Register opening balances in Financial Settings before recording withdrawals.</p>}
   <div className="gv-withdraw-dashboard-metrics">{[['Open plans',stats.open,CalendarDays,''],['Planned remaining',inr(stats.remaining),Wallet,''],['Planned reinvestment',inr(stats.plannedInternal),TrendingUp,''],['Confirmed external',inr(stats.executedExternal),IndianRupee,'success'],['Pending reinvestment',inr(stats.pendingReinvestment),Clock3,'warning']].map(([k,v,Icon,t])=><Card key={k} className="gv-withdraw-metric"><div><span className="text-xs text-[var(--gv-muted)] font-semibold">{k}</span><strong className={'font-heading text-2xl block '+(t==='success'?'text-[var(--gv-success)]':t==='warning'?'text-amber-700 dark:text-amber-300':'')}>{v}</strong></div><span className={'gv-withdraw-metric-icon '+(t==='success'?'bg-[var(--gv-success-soft)] text-[var(--gv-success)]':t==='warning'?'bg-[var(--gv-warning-soft)] text-amber-700':'bg-[var(--gv-blue-soft)] text-[var(--gv-blue)]')}><Icon size={17}/></span></Card>)}</div>
   <WithdrawalOperations plans={data.rows} activity={data.activity} holdings={data.holdings} redemptions={data.redemptions||[]} onSelect={choose}/>
   {drawer==='direct'&&<DirectWithdrawal key={id} investorId={id} investorName={name} holdings={data.holdings} goals={data.goals} purposes={purposes} commencement={commencement} onClose={()=>Drawer('')} onSaved={refresh}/>}
   {drawer==='correct'&&plan&&<DirectWithdrawal key={plan.id} investorId={id} investorName={name} holdings={data.holdings} goals={data.goals} purposes={purposes} commencement={commencement} initialHoldingId={plan.investmentId} correctionPlan={plan} onClose={()=>Drawer('details')} onSaved={refresh}/>}
   {drawer==='plan'&&<WithdrawalPlanDrawer key={id} investorId={id} investorName={name} data={data} purposes={purposes} onClose={()=>Drawer('')} onCreate={async form=>{const r=await call('/withdrawals',{...form,action:'create',investorId:id,planId:crypto.randomUUID()});await refresh('Withdrawal plan saved. No portfolio change.');choose(r.id);}}/>}
   {drawer==='details'&&plan&&<WithdrawalPlanDetails key={plan.id+'-'+plan.updatedAt} investorName={name} plan={plan} data={data} purposes={purposes} catalog={catalog} commencement={commencement} superAdmin={profile?.role==='super_admin'} call={call} onCorrect={()=>Drawer('correct')} onClose={()=>Drawer('')} onSaved={refresh}/>}
  </>}
 </section>;
}

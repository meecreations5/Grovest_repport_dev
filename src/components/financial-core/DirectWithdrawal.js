'use client';
import {useRef,useState} from 'react';
import {Plus,CheckCircle2,X} from 'lucide-react';
import Button from '@/components/ui/Button';
import StatusBadge from '@/components/ui/StatusBadge';
import {Field,inputClassName} from '@/components/ui/Field';
import {authenticatedApiHeaders} from '@/lib/firebase/apiAuth';
import {directFields,directReady,directPayload,summaryOfPreviews,inr,today,targetAllocation,directAllocationAmount,selectDirectInvestment} from '@/lib/financial-core/withdrawal-experience.mjs';
import WithdrawalDrawer from './WithdrawalDrawer';
const initialLine=(key='first',holdingId='')=>({key,investmentId:holdingId,mode:'amount',date:today(),amount:'',units:'',nav:'',value:'',costReleased:'',reference:'',status:'draft',preview:null,error:''});
const initialShared=()=>({purposeId:'',goalId:'',remarks:'',consentMethod:'email',consentDate:'',evidence:'',attested:false,providerConfirmed:false});
async function request(body){const r=await fetch('/api/financial-core',{method:'POST',headers:await authenticatedApiHeaders({'Content-Type':'application/json'}),body:JSON.stringify(body)});const v=await r.json();if(!r.ok)throw Error(v.error||'Unable to record withdrawal');return v;}
const statusLabel={draft:'Pending review',ready:'Validated',failed:'Review required',saved:'Recorded',duplicate:'Already recorded'};
const terminal=r=>['saved','duplicate'].includes(r.status);
export default function DirectWithdrawal({investorId,investorName,holdings,goals,purposes,commencement,onClose,onSaved,initialHoldingId='',correctionPlan=null}){
 const [rows,R]=useState(()=>[{...initialLine('first',initialHoldingId),...(correctionPlan?{reference:correctionPlan.providerReference||'',date:correctionPlan.plannedDate}:{})}]),[shared,S]=useState(initialShared),[active,A]=useState('first'),[busy,B]=useState(false),[notice,N]=useState(''),[target,T]=useState(''),[picker,P]=useState(false),[search,Q]=useState('');
 const lock=useRef(false),counter=useRef(1);
 const f=rows.find(r=>r.key===active)||rows[0],h=holdings.find(x=>x.id===f.investmentId),d=directFields(h,f),completed=rows.filter(terminal).length,readyRows=rows.filter(r=>r.status==='ready'),allReady=readyRows.length>0&&rows.every(r=>terminal(r)||r.status==='ready');
 const summary=summaryOfPreviews(rows);
 const allocation=targetAllocation(target,rows.map(r=>directAllocationAmount(holdings.find(h=>h.id===r.investmentId),r)));
 const showAllocation=!correctionPlan&&(allocation.entered||rows.length>1);
 const balanced=correctionPlan||allocation.balanced;
 const selectedCount=rows.filter(r=>r.investmentId).length;
 const filtered=holdings.filter(x=>x.value>0||x.cost>0||x.units>0).filter(x=>[x.name,x.account,x.provider,x.product].join(' ').toLowerCase().includes(search.toLowerCase()));

 const patch=(key,change)=>R(old=>old.map(r=>r.key===key?{...r,...change}:r));
 const invalidate={status:'draft',preview:null,error:''};
 function setRow(key,k,v){
  const row=rows.find(r=>r.key===key);if(!row||terminal(row)||lock.current||correctionPlan&&['reference','investmentId'].includes(k))return;
  if(k==='investmentId'&&rows.some(r=>r.key!==key&&r.investmentId===v&&v))return;
  const change={...invalidate,[k]:v,...(k==='investmentId'?{mode:'amount',amount:'',units:'',nav:'',value:'',costReleased:'',reference:''}:{}),...(k==='mode'?{amount:'',units:'',value:'',costReleased:''}:{}),...(k==='date'?{nav:''}:{})};
  R(old=>old.map(r=>terminal(r)?r:{...r,...invalidate,...(r.key===key?change:{})}));S(old=>({...old,providerConfirmed:false}));N('');
 }
 const set=(k,v)=>setRow(f.key,k,v);
 function setTarget(v){if(lock.current||completed||correctionPlan)return;T(v);N('');}
 function setShared(k,v){if(lock.current||rows.every(terminal))return;S(old=>({...old,[k]:v,...(k==='purposeId'?{goalId:''}:{})}));R(old=>old.map(r=>terminal(r)?r:{...r,...invalidate}));N('');}
 const field=(label,k,type='text',hint)=><Field label={label} hint={hint}><input className={inputClassName+' !min-h-10'} type={type} {...(type==='number'?{step:'any',min:'0'}:type==='date'?{max:today()}:{})} disabled={!!correctionPlan&&k==='reference'} value={f[k]} onChange={e=>set(k,e.target.value)}/></Field>;
 const sf=(label,k,type='text')=><Field label={label}><input className={inputClassName+' !min-h-10'} type={type} {...(type==='date'?{max:today()}:{})} value={shared[k]} onChange={e=>setShared(k,e.target.value)}/></Field>;
 const ss=(label,k,options)=><Field label={label}><select className={inputClassName+' !min-h-10'} value={shared[k]} onChange={e=>setShared(k,e.target.value)}>{options.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></Field>;
 const selectable=holdings.filter(x=>(x.value>0||x.cost>0||x.units>0)&&(!rows.some(r=>r.key!==f.key&&r.investmentId===x.id)||x.id===f.investmentId));
 const canReview=new Set(rows.map(r=>r.investmentId)).size===rows.length&&rows.some(r=>!terminal(r))&&rows.filter(r=>!terminal(r)).every(r=>directReady(holdings.find(h=>h.id===r.investmentId),r,shared,commencement));
 async function run(confirm=false){
  if(lock.current||!balanced||confirm&&!allReady||!confirm&&!canReview)return;lock.current=true;B(true);N('');
  const work=rows.filter(r=>!terminal(r));const result=[];let recorded=0;
  try{for(const r of work){const hold=holdings.find(x=>x.id===r.investmentId);try{
    const payload=directPayload(hold,r,shared,investorId,commencement);if(correctionPlan)payload.directWithdrawal.correctionOf=correctionPlan.id;
    const v=await request({...payload,...(confirm?{previewId:r.preview.previewId}:{preview:true})});
    if(v.duplicate&&!confirm&&allocation.entered&&!correctionPlan)throw Error('This transaction is already recorded. Remove it from this new allocation or use a different confirmed transaction reference.');
    const status=v.duplicate?'duplicate':confirm?'saved':'ready';if(confirm&&(status==='saved'||status==='duplicate'))recorded++;
    const update={status,preview:confirm?r.preview:v,error:''};patch(r.key,update);result.push({...r,...update});
   }catch(e){const update={status:'failed',preview:null,error:e.message};patch(r.key,update);result.push({...r,...update});}}
   const failed=result.filter(r=>r.status==='failed');if(failed.length)A(failed[0].key);
   if(confirm){const allDone=result.every(terminal);N(recorded+' recorded / already recorded · '+failed.length+' require review.');if(recorded)await onSaved?.(allDone?'Withdrawal recorded. Portfolio and history updated.':'Some withdrawals recorded; review the remaining items.',allDone);}
   else N(failed.length?failed.length+' investment(s) require review. Correct them before confirming.':result.every(terminal)?'These withdrawals are already recorded. No further deduction.':'Review the validated amounts before confirming.');
  }finally{B(false);lock.current=false;}
 }
 const p=f.preview?.withdrawal,next=f.preview?.rows?.[0];
 const chooseHolding=id=>{
  if(lock.current||completed||correctionPlan||rows.some(r=>r.investmentId===id))return;
  const key='line-'+counter.current++;const line=initialLine(key,id),next=selectDirectInvestment(rows,line);
  if(next===rows)return;
  R(old=>selectDirectInvestment(old,line).map(r=>terminal(r)?r:{...r,...invalidate}));A(key);S(old=>({...old,providerConfirmed:false}));N('');
 };
 const remove=key=>{const row=rows.find(r=>r.key===key);if(!row||lock.current||rows.length<=1||terminal(row))return;const remain=rows.filter(r=>r.key!==key).map(r=>terminal(r)?r:{...r,...invalidate});R(remain);if(active===key)A(remain[0].key);S(old=>({...old,providerConfirmed:false}));N('');};
 return <WithdrawalDrawer title={correctionPlan?'Record corrected withdrawal':'Record withdrawal'} subtitle={(investorName||'Selected investor')+' · Confirmed external redemption'} busy={busy} onClose={onClose} footer={<><span className="text-xs text-[var(--gv-muted)]">{rows.length>1?completed+' of '+rows.length+' recorded · each holding is saved independently':'Actual confirmed transactions only'}</span><Button disabled={busy||!balanced||(!allReady&&!canReview)} onClick={()=>run(allReady)}><CheckCircle2 size={16}/>{busy?'Processing…':allReady?'Confirm '+(readyRows.length>1?readyRows.length+' withdrawals':'withdrawal'):'Review withdrawal'+(rows.length>1?'s':'')}</Button></>}>
  {notice&&<p role="status" className="gv-financial-warning mb-3">{notice}</p>}
  <div className="gv-withdraw-split"><div className="grid content-start gap-4 min-w-0">
   {!correctionPlan&&<div className="gv-card-flat grid gap-3 p-3">
    <Field label="Total withdrawal amount (₹)" hint="Optional. Enter the gross amount required, then allocate it across investments."><input type="number" min="0.01" step="0.01" className={inputClassName+' !min-h-10'} value={target} disabled={busy||completed>0} onChange={e=>setTarget(e.target.value)} placeholder="Enter total amount"/></Field>
    {allocation.entered&&<><div className="gv-withdraw-metrics" aria-live="polite"><div><p>Required</p><strong>{allocation.valid?inr(target):'—'}</strong></div><div><p>Allocated</p><strong>{inr(allocation.allocated)}</strong></div><div><p>{allocation.difference!=null&&allocation.difference<0?'Excess allocation':'Remaining to allocate'}</p><strong>{allocation.difference==null?'—':inr(Math.abs(allocation.difference))}</strong></div></div>
     <p className={'text-xs font-semibold '+(allocation.balanced?'text-[var(--gv-success)]':'text-amber-700 dark:text-amber-300')}>{!allocation.valid?'Enter a positive amount with up to two decimal places.':allocation.balanced?'Allocation complete.':allocation.unknown?'Enter amounts or confirmed execution details for all selected investments.':allocation.difference<0?'Reduce the excess allocation before review.':'Allocate the remaining amount before review.'}</p></>}
   </div>}
   <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{selectedCount>0?'Investments ('+selectedCount+')':'Investments'}</h3>{!correctionPlan&&<Button size="sm" variant="secondary" onClick={()=>P(!picker)} disabled={busy||!picker&&(selectedCount>=20||completed>0)}><Plus size={15}/> {picker?'Hide investment selector':'Select investments'}</Button>}</div>
   {picker&&!correctionPlan&&<div className="gv-card-flat grid gap-2 p-3"><Field label="Search investments"><input className={inputClassName+' !min-h-10'} value={search} onChange={e=>Q(e.target.value)} placeholder="Fund name or folio"/></Field><div className="grid gap-1 max-h-52 overflow-y-auto">{filtered.map(x=>{const checked=rows.some(r=>r.investmentId===x.id);return <label key={x.id} className="flex items-start gap-2 border-b border-[var(--gv-border)] p-2 text-sm"><input type="checkbox" checked={checked} disabled={busy||checked||selectedCount>=20||completed>0} onChange={e=>{if(e.target.checked)chooseHolding(x.id);}}/><span className="flex-1 min-w-0 break-words"><strong>{x.name}</strong><span className="block text-xs text-[var(--gv-muted)]">{x.account} · {x.source==='manual'?'Manual':'Fundbazaar'} · Current value {inr(x.value)}</span></span></label>;})}{!filtered.length&&<p className="text-sm text-[var(--gv-muted)]">No matching investments.</p>}</div><Button size="sm" variant="secondary" onClick={()=>P(false)}>Done ({selectedCount} selected)</Button></div>}
   {showAllocation&&selectedCount>0&&<div className="grid gap-2">{rows.map((r,i)=>{const hold=holdings.find(h=>h.id===r.investmentId),fields=directFields(hold,r),gross=directAllocationAmount(hold,r);return <div key={r.key} className={'gv-withdraw-allocation-line rounded-lg border p-2 '+(f.key===r.key?'border-[var(--gv-blue)]':'border-[var(--gv-border)]')}><button type="button" onClick={()=>A(r.key)} aria-pressed={f.key===r.key} className="text-left min-w-0 text-sm font-semibold break-words">{hold?.name||'Select investment '+(i+1)}<span className="block text-xs font-normal text-[var(--gv-muted)]">{hold?'Current value '+inr(hold.value)+' · '+hold.account:'Choose a holding'}</span></button>{hold&&fields.needsAmount&&!terminal(r)?<label className="grid gap-1 text-xs text-[var(--gv-muted)]">Gross amount (₹)<input aria-label={'Gross amount for '+hold.name} type="number" min="0.01" step="0.01" className={inputClassName+' !min-h-10'} value={r.amount} disabled={busy} onChange={e=>setRow(r.key,'amount',e.target.value)}/></label>:<span className="text-sm font-semibold">{gross==null?'—':inr(gross)}</span>}<div className="flex items-center gap-1 justify-end"><StatusBadge tone={r.status==='ready'||r.status==='saved'?'success':r.status==='failed'?'danger':'neutral'}>{statusLabel[r.status]}</StatusBadge>{rows.length>1&&!terminal(r)&&<Button size="sm" variant="quiet" disabled={busy} aria-label="Remove investment" onClick={()=>remove(r.key)}><X size={14}/></Button>}</div></div>;})}</div>}
   <fieldset disabled={busy||terminal(f)} className="grid gap-3">{showAllocation&&h&&<h3 className="font-semibold text-sm">Transaction details · {h.name}</h3>}
    {(!showAllocation||!h)&&<Field label="Investment"><select className={inputClassName+' !min-h-10'} disabled={!!correctionPlan} value={f.investmentId} onChange={e=>set('investmentId',e.target.value)}><option value="">Select investment</option>{terminal(f)&&h&&<option value={h.id}>{h.name} · {h.account}</option>}{selectable.filter(x=>!terminal(f)||x.id!==f.investmentId).map(x=><option key={x.id} value={x.id}>{x.name} · {x.account} · {x.source==='manual'?'Manual':'Fundbazaar'} · {inr(x.value)}</option>)}</select></Field>}
    {h&&<><div className="gv-withdraw-metrics">{[['Current value',inr(h.value)],['Invested balance',inr(h.cost)],['Units / NAV',d.unitBased?(h.units+' / '+inr(h.nav)):'Value only']].map(([k,v])=><div key={k}><p>{k}</p><strong>{v}</strong></div>)}</div>
    <div><div className="gv-withdraw-label">Withdrawal type</div><div className="flex flex-wrap items-center gap-2"><div className="gv-withdraw-segment flex-1" role="group" aria-label="Withdrawal type">{[['amount','Partial amount'],['full','Full withdrawal'],...(d.unitBased?[['units','Use units']]:[])].map(([v,l])=><button type="button" key={v} aria-pressed={f.mode===v} onClick={()=>set('mode',v)}>{l}</button>)}</div></div></div>
    <div className="gv-withdraw-fields">{d.needsAmount&&!showAllocation&&field('Gross withdrawal amount (₹)','amount','number')}{d.unitBased&&f.mode==='units'&&field('Confirmed redeemed units','units','number')}{field('Actual withdrawal date','date','date')}{d.unitBased&&field('Actual redemption NAV / rate','nav','number',d.sameDateNav?'Leave blank to use verified same-date NAV '+d.sameDateNav+'.':'Enter provider-confirmed NAV / price.')}{d.needsValue&&field('Confirmed remaining value (₹)','value','number')}{d.needsCost&&field('Provider-confirmed released capital (₹)','costReleased','number','Complete verified mutual fund purchase lots are unavailable.')}</div>
    {d.full&&<p className="text-xs text-[var(--gv-muted)]">Full closure requires confirmed proceeds and zero remaining balance. {d.unitBased?'Units and gross amount use actual NAV.':''}</p>}
    {field('Provider transaction reference','reference')}
    </>}
   </fieldset>
   {f.error&&<p role="alert" className="gv-financial-alert">{f.error}</p>}
   {h&&<fieldset disabled={busy||rows.every(terminal)} className="grid gap-3 border-t border-[var(--gv-border)] pt-3">
    <div className="gv-withdraw-fields">{ss('Purpose','purposeId',[['','Select purpose'],...purposes.filter(p=>p.enabled&&!['purpose-4','purpose-5','purpose-6','purpose-9'].includes(p.id)).map(p=>[p.id,p.label])])}{shared.purposeId==='purpose-2'&&ss('Related Bucket List','goalId',[['','Select goal'],...goals.map(g=>[g.id,g.name])])}{shared.purposeId==='purpose-12'&&sf('Purpose details','remarks')}</div>
    <h3 className="font-semibold">Consent & execution evidence</h3><div className="gv-withdraw-fields">{ss('Consent method','consentMethod',['email','whatsapp','phone','meeting','other'].map(v=>[v,v]))}{sf('Actual consent date','consentDate','date')}</div>{sf('Consent evidence / reference','evidence')}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={shared.attested} onChange={e=>setShared('attested',e.target.checked)}/> Actual investor consent documented for all selected investments.</label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={shared.providerConfirmed} onChange={e=>setShared('providerConfirmed',e.target.checked)}/> Actual provider execution details verified for all selected investments.</label>
   </fieldset>}
  </div><aside className="gv-withdraw-summary">
   <div className="flex justify-between items-center gap-2"><h3 className="font-heading text-xl">Withdrawal preview</h3><StatusBadge tone={f.status==='ready'||f.status==='saved'?'success':f.status==='failed'?'danger':'neutral'}>{statusLabel[f.status]}</StatusBadge></div>
   {p&&next?<><div><p className="text-xs text-[var(--gv-muted)]">Gross redemption</p><p className="font-heading text-3xl">{inr(p.amount)}</p></div>{[['Redeemed units',p.units??'Not applicable'],['Released capital',inr(p.costDelta)],['Realised gain / loss before charges',inr(p.realisedGainBeforeCharges)],['Remaining invested balance',inr(next.cost)],['Remaining units',next.units??'Not applicable']].map(([k,v])=><div className="gv-withdraw-summary-row" key={k}><span>{k}</span><strong>{v}</strong></div>)}<div className="gv-withdraw-result"><p className="text-xs text-[var(--gv-muted)]">Remaining holding value</p><strong className="font-heading text-2xl">{inr(next.value)}</strong></div>{d.verifiedLots&&<p className="rounded-lg bg-[var(--gv-success-soft)] p-3 text-sm text-[var(--gv-success)]">Verified purchase lots; released cost calculated by Financial Core.</p>}</>:<p className="text-sm text-[var(--gv-muted)]">Enter actual transaction details and review. Calculations are shown only after server validation.</p>}
   {rows.length>1&&<div className="border-t border-[var(--gv-border)] pt-3"><h3 className="font-semibold">Combined ready preview</h3><div className="gv-withdraw-summary-row"><span>Gross redemption</span><strong>{inr(summary.amount)}</strong></div><div className="gv-withdraw-summary-row"><span>Released capital</span><strong>{inr(summary.costDelta)}</strong></div><div className="gv-withdraw-summary-row"><span>Gain / loss before charges</span><strong>{inr(summary.realisedGainBeforeCharges)}</strong></div></div>}
   <p className="text-xs text-[var(--gv-muted)]">Gross redemption only. Charges are not assumed. Existing SIP instructions remain unchanged.</p>
  </aside></div>
 </WithdrawalDrawer>;
}

// Presentation and request construction only. All actual financial arithmetic
// and execution remain in the server's confirmed movement engine.
export const inr=v=>Number(v||0).toLocaleString('en-IN',{style:'currency',currency:'INR'});
export const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const linesOf=p=>p.lines||[{investmentId:p.investmentId,amount:p.amount,executedAmount:p.executedAmount||0}];
export const isActive=p=>['requested','approved','partially_executed','awaiting_reinvestment'].includes(p.status);
export const statusText=s=>({requested:'Awaiting approval',approved:'Approved',partially_executed:'Partially executed',awaiting_reinvestment:'Awaiting reinvestment',completed:'Completed',cancelled:'Cancelled',partially_executed_closed:'Closed (partial)',reversed:'Reversed',corrected:'Corrected'})[s]||String(s||'').replaceAll('_',' ');
export const toneFor=s=>s==='completed'?'success':s==='approved'?'info':['requested','awaiting_reinvestment','partially_executed'].includes(s)?'warning':'neutral';
export const nextAction=p=>p.status==='requested'?'Approve':p.status==='awaiting_reinvestment'?'Continue':isActive(p)?'Record':'Details';
export const pendingAmount=p=>Math.round((Math.max(0,(p.amount||0)-(p.executedAmount||0))+Math.max(0,(p.internalReceived||0)-(p.reinvested||0)))*100)/100;
export function selectPlans(plans,holdings,tab,search='',status=''){
 const q=search.trim().toLowerCase();
 return plans.filter(p=>(tab==='open'?isActive(p):!isActive(p))&&(!status||p.status===status)&&(!q||[p.purpose,p.id,p.plannedDate,p.remarks,...linesOf(p).map(l=>holdings.find(h=>h.id===l.investmentId)?.name)].join(' ').toLowerCase().includes(q))).sort((a,b)=>tab==='open'?String(a.plannedDate).localeCompare(String(b.plannedDate)):String(b.updatedAt||b.plannedDate).localeCompare(String(a.updatedAt||a.plannedDate)));
}
export function directFields(h,form){
 const unitBased=h?.units!=null,full=form.mode==='full';
 const lots=h?.remainingLots===undefined?h?.entries:h?.remainingLots;
 // Mirror only eligibility for hiding the cost input; the server checks and
 // calculates the authoritative cost, even if the client believes it is known.
 const verifiedLots=unitBased&&h.product==='Mutual Fund'&&Array.isArray(lots)&&lots.length>0&&lots.every(l=>Number.isFinite(l.units)&&l.units>0&&Number.isFinite(l.amount)&&l.amount>=0&&l.date&&Number.isFinite(l.purchaseNav)&&l.purchaseNav>0)&&Math.abs(lots.reduce((n,l)=>n+l.units,0)-h.units)<=1e-7&&Math.abs(lots.reduce((n,l)=>n+l.amount,0)-h.cost)<=.01;
 const sameDateNav=unitBased&&h.product==='Mutual Fund'&&h.date===form.date&&Number(h.nav)>0?h.nav:null;
 return {unitBased,full,verifiedLots,sameDateNav,needsCost:!!h&&!full&&!verifiedLots,needsValue:!!h&&!unitBased&&!full,needsAmount:!!h&&(!unitBased||form.mode==='amount')};
}
export function directReady(h,f,shared,commencement){
 if(!h||!commencement||!f.date||!f.reference.trim()||!shared.purposeId||!shared.evidence.trim()||!shared.consentDate||!shared.attested||!shared.providerConfirmed)return false;
 if(shared.purposeId==='purpose-2'&&!shared.goalId||shared.purposeId==='purpose-12'&&!shared.remarks.trim())return false;
 const d=directFields(h,f);
 return (!d.needsAmount||Number(f.amount)>0)&&(!d.unitBased||f.mode!=='units'||Number(f.units)>0)&&(!d.unitBased||Number(f.nav)>0||d.sameDateNav!=null)&&(!d.needsValue||f.value!=='')&&(!d.needsCost||f.costReleased!=='');
}
export function directPayload(h,f,shared,investorId,commencement){
 const d=directFields(h,f);
 return {kind:'movement',commencement,movement:{type:'redemption',investmentId:h.id,date:f.date,externalRef:f.reference.trim(),...(d.needsAmount?{amount:f.amount}:{}),...(d.unitBased&&f.mode==='units'?{units:f.units}:{}),...(d.unitBased&&f.nav!==''?{nav:f.nav}:{}),...(!d.unitBased?{value:d.full?0:f.value}:{}),...(d.needsCost&&f.costReleased!==''?{costReleased:f.costReleased}:{})},directWithdrawal:{investorId,mode:f.mode,...shared}};
}
export function summaryOfPreviews(rows){return rows.reduce((s,r)=>{const w=r.preview?.withdrawal;if(r.status==='ready'&&w){for(const k of ['amount','costDelta','realisedGainBeforeCharges'])s[k]=Math.round((s[k]+Number(w[k]||0))*100)/100;}return s;},{amount:0,costDelta:0,realisedGainBeforeCharges:0});}

// Target tracking is a UI-only gross-proceeds check. Do not estimate proceeds
// from a prior NAV; only explicit amounts, same-date evidence or a server
// preview participate. Integer paise avoids false under/over allocation.
function allocationPaise(v){
 const s=String(v??'').trim();if(!/^\d+(\.\d+)?$/.test(s))return null;
 const n=Number(s),p=Math.round(n*100);return Number.isFinite(n)&&n>0&&n<=1e12&&p>0&&Number.isSafeInteger(p)?p:null;
}
export function targetAllocation(target,amounts){
 const entered=String(target??'').trim()!=='';
 const targetPaise=allocationPaise(target),valid=targetPaise!==null&&/^\d+(\.\d{1,2})?$/.test(String(target).trim());
 let allocatedPaise=0,unknown=0;for(const amount of amounts){const p=allocationPaise(amount);if(p===null)unknown++;else allocatedPaise+=p;}
 const difference=valid?targetPaise-allocatedPaise:null;
 return {entered,valid,allocated:allocatedPaise/100,unknown,difference:difference===null?null:difference/100,balanced:!entered||(valid&&amounts.length>0&&unknown===0&&difference===0)};
}
export function directAllocationAmount(holding,row){
 if(!row.investmentId)return null;
 const gross=row.preview?.withdrawal?.amount;
 if(['ready','saved','duplicate'].includes(row.status)&&gross!=null)return allocationPaise(gross)===null?null:Number(gross);
 if(!holding||['saved','duplicate'].includes(row.status))return null;
 const d=directFields(holding,row);
 if(d.needsAmount)return allocationPaise(row.amount)===null?null:Number(row.amount);
 const nav=row.nav!==''&&row.nav!=null?Number(row.nav):d.sameDateNav;
 const units=d.full?holding.units:Number(row.units);
 return d.unitBased&&Number.isFinite(nav)&&nav>0&&Number.isFinite(units)&&units>0?Math.round(units*nav*100)/100:null;
}
export function selectDirectInvestment(rows,line){
 if(!line.investmentId||rows.some(r=>r.investmentId===line.investmentId))return rows;
 const i=rows.findIndex(r=>!r.investmentId&&!['saved','duplicate'].includes(r.status));
 if(i>=0)return rows.map((r,j)=>j===i?line:r);
 return rows.length<20?[...rows,line]:rows;
}

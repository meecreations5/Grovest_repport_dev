// Monthly reporting derives financial facts exclusively from dated confirmed FC evidence.
import {date,money,hash} from './engine.mjs';
import {cashBalance} from './reallocation.mjs';
export const monthBounds=month=>{
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||''))throw Error('Select a valid reporting month');
 const first=date(month+'-01'),end=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
 return {first,end,previous:new Date(Date.parse(first)-86400000).toISOString().slice(0,10)};
};
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const sum=(rows,key)=>money(rows.reduce((n,r)=>n+(r[key]||0),0));
const validNumber=n=>Number.isFinite(n)&&n>=0;
const order=(a,b)=>a.date.localeCompare(b.date)||String(a.recordedAt||'').localeCompare(String(b.recordedAt||''));
export function validateClosePolicy(month,entries=[]){
 const {first,end}=monthBounds(month);
 if(!Array.isArray(entries)||entries.length>60)throw Error('Invalid closing evidence');
 const seen=new Set();
 return entries.map(e=>{
  const source=String(e.source||'').trim(),product=String(e.product||'').trim(),closingDate=date(e.closingDate),reference=String(e.reference||'').trim();
  if(!['manual','fundbazaar'].includes(source)||!product||product.length>100||closingDate<first||closingDate>end||!reference||reference.length>500)throw Error('Each alternative closing date requires source, product, actual date and provider evidence');
  const key=source+'|'+product;if(seen.has(key))throw Error('Duplicate closing-date policy');seen.add(key);
  return {source,product,closingDate,reference};
 });
}
export function modifiedDietz(opening,closing,flows,base,end){
 const duration=days(base,end);
 if(duration<=0||opening==null||closing==null)return null;
 const net=flows.reduce((s,t)=>s+t.net,0),weighted=flows.reduce((s,t)=>s+t.net*days(t.date,end)/duration,0),den=opening+weighted;
 return den>0?(closing-opening-net)/den*100:null;
}
export function monthlyReviewV2({month,commencement,investorId,holdings=[],valuations=[],transactions=[],policies={},today,plans=[],allocations=[],trades=[]}){
 const {first,end:monthEnd,previous}=monthBounds(month);date(today);date(commencement);
 const start=commencement>first?commencement:first,end=today<monthEnd?today:monthEnd;
 // A newly onboarded investor after global commencement may have explicitly
 // registered opening positions, but an existing investor with missing prior
 // evidence must not be silently treated as new.
 const ownHoldings=holdings.filter(h=>h.investorId===investorId&&h.openingDate<=end);
 const ownEvidence=[...valuations,...transactions].filter(x=>x.investorId===investorId&&!x.voidedAt&&x.date<=end);
 const newRegistration=ownHoldings.length>0&&ownHoldings.every(h=>h.openingDate>=start)&&!ownEvidence.some(x=>x.date<start)&&valuations.some(x=>x.investorId===investorId&&!x.voidedAt&&x.kind==='opening'&&x.date>=start&&x.date<=end);
 const openingPeriod=commencement>previous||newRegistration,base=openingPeriod?start:previous;
 const issues=[],positions=[],flows=[];const issue=(code,message,investmentId=null,severity='block')=>issues.push({code,message,investmentId,severity});
 if(start>end){issue('period','Month is before commencement or in the future');return {month,start,end,monthEnd,issues,ready:false,positions:[],flows:[]};}
 if(today<=monthEnd)issue('open_month','Month is not closed; preview only');
 const vs=valuations.filter(v=>!v.voidedAt&&v.investorId===investorId&&v.date<=end).sort(order),ts=transactions.filter(t=>!t.voidedAt&&t.investorId===investorId&&t.date<=end).sort((a,b)=>a.date.localeCompare(b.date)||String(a.createdAt||'').localeCompare(String(b.createdAt||''))||String(a.externalRef||'').localeCompare(String(b.externalRef||'')));
 const hs=new Map(holdings.filter(h=>h.investorId===investorId).map(h=>[h.id,h]));
 const ids=[...new Set([...vs,...ts].map(r=>r.investmentId))].sort();
 const expected=(h,d)=>{const p=policies[d.slice(0,7)]||[];return p.find(x=>x.source===h.source&&x.product===h.product)?.closingDate||d;};
 const openingExcluded=new Set();let staggeredOpening=false;
 for(const id of ids){
  const h=hs.get(id)||{},v=vs.filter(r=>r.investmentId===id),t=ts.filter(r=>r.investmentId===id),name=h.name||id;
  if(!hs.has(id))issue('missing_holding','Holding identity missing: '+name,id);
  if(v.some((x,i)=>i&&x.date===v[i-1].date&&x.recordedAt===v[i-1].recordedAt&&['value','cost','units','nav'].some(k=>x[k]!==v[i-1][k])))issue('ambiguous','Conflicting same-date valuations: '+name,id);
  let a=v.filter(x=>x.date<=previous).at(-1),baselineDate=previous;
  // Only an explicitly registered opening position on commencement is an opening balance.
  if(openingPeriod){
   a=v.find(x=>x.date===start&&x.kind==='opening');baselineDate=start;
   // The first Financial Core month can start with staggered opening registrations.
   // Never backdate these as if they were previous month-end valuations or purchases.
   if(!a&&v[0]?.kind==='opening'&&v[0].date>=start&&!t.some(x=>x.date<=v[0].date)){
    a=v[0];baselineDate=a.date;staggeredOpening ||= a.date>start;
    if(a.date>start)issue('late_initial_opening','First recorded opening balance on '+a.date+': '+name+'; earlier value not assumed',id,'info');
   }
  }
  const movements=t.filter(x=>x.date>=start&&!(openingPeriod&&a&&x.date===start&&String(x.createdAt||'')<=String(a.recordedAt||'')));
  if(openingPeriod&&a)for(const x of t.filter(x=>x.date===start&&!movements.includes(x)))openingExcluded.add(x);
  const close=v.at(-1);
  if(a&&a.value===0&&a.cost===0&&!movements.length&&(!close||close.value===0))continue;
  if(!a&&!movements.some(x=>x.type==='purchase'))issue('opening_missing','Missing opening valuation or confirmed new purchase: '+name,id);
  if(a&&!openingPeriod&&a.value!==0&&a.date<expected(h,previous))issue('opening_stale','Opening valuation is older than verified prior-month close: '+name,id);
  
  if(!close)issue('closing_missing','Closing valuation missing: '+name,id);
  if(close&&close.value!==0&&close.date<expected(h,end))issue('closing_stale','Closing valuation required on '+expected(h,end)+' or later: '+name,id);
  if(close&&movements.some(x=>x.date>close.date||(x.date===close.date&&x.createdAt&&close.recordedAt&&x.createdAt>close.recordedAt)))issue('movement_after_close','Valuation precedes a confirmed transaction: '+name,id);
  if([a,close].filter(Boolean).some(x=>!validNumber(x.value)||!validNumber(x.cost)||x.units!=null&&!validNumber(x.units)))issue('invalid_valuation','Invalid valuation: '+name,id);
  let c=0,w=0,ic=0,iw=0,capital=0,unitDelta=0,unitsKnown=true;
  for(const x of movements){
   if(!['purchase','redemption'].includes(x.type)||!validNumber(x.amount)||x.amount<=0||!validNumber(x.costDelta)){issue('invalid_transaction','Invalid or unsupported confirmed movement: '+name,id);continue;}
   const purchase=x.type==='purchase',sign=purchase?1:-1,internal=x.cashFlow==='reallocation'?x.internalAmount:0,external=x.cashFlow==='reallocation'?x.externalAmount:x.amount;
   if(!validNumber(internal)||!validNumber(external)||money(internal+external)!==money(x.amount)||purchase&&x.cashFlow==='reallocation'&&external!==0){issue('invalid_split','Invalid reinvestment split: '+name,id);continue;}
   if(purchase){c+=external;ic+=internal;}else{w+=external;iw+=internal;}
   capital+=sign*x.costDelta;if(x.units==null)unitsKnown=false;else unitDelta+=sign*x.units;
   flows.push({investmentId:id,date:x.date,type:x.type,mode:x.investmentMode||'Unknown',amount:x.amount,external,internal,net:sign*external,reference:x.externalRef||''});
  }
  if(close&&Math.abs(close.cost-((a?.cost||0)+capital))>.011)issue('capital_mismatch','Opening invested balance plus confirmed movements does not match closing invested balance: '+name,id);
  if(close?.units!=null&&(a==null||a.units!=null)&&unitsKnown&&Math.abs(close.units-(a?.units||0)-unitDelta)>.00001)issue('unit_mismatch','Confirmed units do not reconcile: '+name,id);
  const opening=a?.value??0,closing=close?.value??0;
  positions.push({investmentId:id,name,source:h.source||'unknown',product:h.product||'Unknown',account:h.account||'',opening,closing,openingDate:a?.date??null,closingDate:close?.date??null,invested:close?.cost??0,units:close?.units??null,nav:close?.nav??null,contributions:money(c),withdrawals:money(w),internalIn:money(ic),internalOut:money(iw),gain:money(closing-opening-c-ic+w+iw)});
 }
 // A registered position not represented in history is not evidence of zero.
 for(const [id,h] of hs)if(!ids.includes(id)&&h.openingDate<=end)issue('missing_history','Holding has no dated evidence: '+h.name,id);
 let pendingOpening=0,pendingClosing=0;
 try{pendingOpening=cashBalance(ts.filter(t=>t.date<start||openingExcluded.has(t)));pendingClosing=cashBalance(ts);if(pendingOpening<0||pendingClosing<0)throw Error('Negative cash');}catch{issue('cash_mismatch','Pending reinvestment cash does not reconcile');}
 if(!ids.length&&pendingOpening===0&&pendingClosing===0)issue('no_evidence','No recorded financial evidence in this period');
 const opening=money(sum(positions,'opening')+pendingOpening),closing=money(sum(positions,'closing')+pendingClosing),contributions=sum(positions,'contributions'),withdrawals=sum(positions,'withdrawals');
 const ready=!issues.some(i=>i.severity==='block');
 if(positions.length)issue('classification','Fund names and product labels use the available Financial Core classification; prior classification versions are not inferred.',null,'info');
 const gain=ready?money(closing-opening-contributions+withdrawals):null;
 const monthlyReturn=ready&&!staggeredOpening?modifiedDietz(opening,closing,flows,base,end):null;
 if(openingPeriod)issue('partial_history','Opening registration period from '+start+'; no earlier performance is inferred',null,'info');
 if(monthlyReturn===null&&ready)issue('return_unavailable',staggeredOpening?'Return unavailable: opening balances were registered on different dates. Gain reflects recorded movement, not full-month performance.':'Return unavailable because there is no positive time-weighted invested base',null,'info');
 for(const p of positions)p.monthlyReturn=ready&&!staggeredOpening?modifiedDietz(p.opening,p.closing,flows.filter(t=>t.investmentId===p.investmentId).map(t=>({...t,net:(t.type==='purchase'?1:-1)*t.amount})),base,end):null;
 const products=Object.values(positions.reduce((map,p)=>{const o=map[p.product]??={product:p.product,opening:0,closing:0,contributions:0,withdrawals:0,internalIn:0,internalOut:0,gain:0};for(const k of ['opening','closing','contributions','withdrawals','internalIn','internalOut','gain'])o[k]=money(o[k]+p[k]);return map;},Object.create(null)));
 for(const p of products){const ids=new Set(positions.filter(x=>x.product===p.product).map(x=>x.investmentId));p.monthlyReturn=ready&&!staggeredOpening?modifiedDietz(p.opening,p.closing,flows.filter(t=>ids.has(t.investmentId)).map(t=>({...t,net:(t.type==='purchase'?1:-1)*t.amount})),base,end):null;}
 // Current instructions are not historical evidence. Only dated SIP actuals are counted.
 const sipContributions=sum(flows.filter(t=>t.type==='purchase'&&t.mode==='SIP'),'external');
 const dated=x=>typeof x.updatedAt==='string'&&Number.isFinite(Date.parse(x.updatedAt))&&new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x.updatedAt))<=end;
 const investorPlans=plans.filter(p=>p.investorId===investorId&&p.startDate<=end);
 const activeMonthlySip=investorPlans.length&&investorPlans.every(dated)?sum(investorPlans.filter(p=>p.status==='active'),'amount'):null;
 const goalAmounts=new Map();let goalVerifiedValue=0;
 for(const p of positions){const a=allocations.find(x=>x.investorId===investorId&&x.investmentId===p.investmentId&&dated(x));if(!a||!Array.isArray(a.allocations))continue;
  let left=p.closing,percentage=0;if(a.allocations.some(x=>!validNumber(x.percentage))||a.allocations.reduce((n,x)=>n+x.percentage,0)>100.00001)continue;
  for(const x of a.allocations){percentage+=x.percentage;const value=money(Math.min(left,p.closing*x.percentage/100));left=money(left-value);const key=x.goalId||'general',old=goalAmounts.get(key)||{goalId:key,name:x.goalName||'General Wealth',value:0};old.value=money(old.value+value);goalAmounts.set(key,old);}
  if(percentage<100){const old=goalAmounts.get('general')||{goalId:'general',name:'General Wealth',value:0};old.value=money(old.value+left);goalAmounts.set('general',old);}goalVerifiedValue=money(goalVerifiedValue+p.closing);
 }
 const tradeRows=trades.filter(t=>t.investorId===investorId&&!t.voidedAt&&t.date>=start&&t.date<=end&&t.segment==='intraday');
 const trading=tradeRows.length&&tradeRows.every(t=>Number.isFinite(t.grossPnl)&&validNumber(t.charges)&&validNumber(t.turnover))?{count:tradeRows.length,turnover:sum(tradeRows,'turnover'),grossPnl:sum(tradeRows,'grossPnl'),charges:sum(tradeRows,'charges'),netPnl:money(sum(tradeRows,'grossPnl')-sum(tradeRows,'charges'))}:null;
 const goalAllocations=[...goalAmounts.values()].sort((a,b)=>a.goalId.localeCompare(b.goalId));
 const goalUnverifiedValue=money(sum(positions,'closing')-goalVerifiedValue);

 return {investorId,month,start,end,monthEnd,base,openingPeriod,staggeredOpening,opening,closing,pendingOpening,pendingClosing,contributions,withdrawals,gain,monthlyReturn,sipContributions,activeMonthlySip,goalAllocations,goalUnverifiedValue,trading,invested:sum(positions,'invested'),positions,products,flows,issues,ready,closingEvidence:policies[month]||[],openingEvidence:policies[previous.slice(0,7)]||[]};
}
export function annualReturn(input,review){
 const year=review.month.slice(0,4);if(input.commencement>year+'-01-01'||!review.ready)return null;
 let factor=1;for(let m=1;m<=+review.month.slice(5);m++){
  const month=year+'-'+String(m).padStart(2,'0'),r=month===review.month?review:monthlyReviewV2({...input,month});
  if(!r.ready||r.monthlyReturn==null)return null;factor*=1+r.monthlyReturn/100;
 }
 return (factor-1)*100;
}
export function financialFingerprint(review){return hash(review);}
export function reportIdentity(investorId,month){return 'fc150_'+hash([investorId,month]);}
export function buildMonthlyReport(review,investor,reportId,version,advisorNote=''){
 if(!review.ready)throw Error('Financial evidence must be ready before creating a report');
 const holdings=review.positions.filter(p=>p.closing!==0||p.invested!==0).map(p=>({instrumentName:p.name,name:p.name,product:p.product,source:p.source,folio:p.account,totalInvested:p.invested,currentValue:p.closing,monthlySip:null,percentage:review.closing?p.closing/review.closing*100:0,goalName:'Not historically verified',bucketLabel:'Not historically verified',valuationDate:p.closingDate}));
 return {id:reportId,financialCoreVersion:'1.5.0',reportCode:'GV-MWR-'+review.month+'-'+reportId.slice(-8)+'-V'+version,investorId:review.investorId,investorName:investor.name||investor.fullName||investor.investorName||'Investor',reportMonth:+review.month.slice(5),reportYear:+review.month.slice(0,4),reportMonthKey:review.month,month:review.month,reportType:'monthly',statementDate:review.end,portfolioAsOfDate:review.end,periodStart:review.start,periodEnd:review.end,valuationDate:review.end,summary:{totalCorpus:review.closing,totalInvested:review.invested,portfolioGainLoss:money(sum(review.positions,'closing')-review.invested),monthlySip:review.activeMonthlySip??null,openingValue:review.opening,newMoneyAdded:review.contributions,totalWithdrawals:review.withdrawals,netContribution:money(review.contributions-review.withdrawals),investmentGain:review.gain,monthlyGainVerified:true,monthlyReturn:review.monthlyReturn,ytdReturn:review.ytdReturn??null,pendingReinvestment:review.pendingClosing},holdings,goals:[],transactions:review.flows,advisorNote:{content:advisorNote},fcMonthly:review,disclaimer:'Financial Core recorded valuations and confirmed transactions only. Returns are Modified Dietz estimates, not guaranteed performance. Historical goal and SIP instruction data are included only when dated evidence is available. Past performance is not a guarantee of future results.'};
}

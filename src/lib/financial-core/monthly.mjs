import {cashBalance} from './reallocation.mjs';
import {date,money,text} from './engine.mjs';
// Read-only financial review. Never consult old snapshots or reports.
export function monthlyReview({month,commencement,investorId,valuations,transactions}) {
 valuations=valuations.filter(v=>!v.voidedAt);transactions=transactions.filter(t=>!t.voidedAt);
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Invalid reporting month');
 const first=date(month+'-01'), end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).toISOString().slice(0,10);
 const start=commencement>first?date(commencement):first;
 if(start>end) throw Error('Reporting month precedes commencement');
 const v=valuations.filter(r=>r.investorId===investorId&&date(r.date)<=end), t=transactions.filter(r=>r.investorId===investorId&&date(r.date)>=start&&r.date<=end);
 const issues=[], positions=[]; let opening=0,closing=0,contributions=0,withdrawals=0;
 const ids=new Set([...v,...t].map(r=>r.investmentId));
 for(const id of ids){
  const vs=v.filter(r=>r.investmentId===id).sort((a,b)=>a.date.localeCompare(b.date)||text(a.recordedAt).localeCompare(text(b.recordedAt)));
  const ts=t.filter(r=>r.investmentId===id);
  const prior=vs.filter(r=>r.date<start).at(-1);
  const baseline=prior||vs.find(r=>r.kind==='opening');
  if(baseline&&baseline.date>start)issues.push({investmentId:id,reason:'Opening registration is later than period start',openingDate:baseline.date});
  const close=vs.at(-1);
  if(!baseline&&!ts.some(r=>r.type==='purchase')) issues.push({investmentId:id,reason:'Missing opening balance or confirmed purchase'});
  if(!close||close.date<start) issues.push({investmentId:id,reason:'No valuation in reporting period'});
  if(close&&ts.some(r=>r.date>close.date)) issues.push({investmentId:id,reason:'Closing valuation predates transaction'});
  if(close&&close.date!==end&&close.value!==0) issues.push({investmentId:id,reason:'Closing valuation date requires review',valuationDate:close.date});
  if(vs.some((r,i)=>i>0&&r.date===vs[i-1].date&&r.recordedAt===vs[i-1].recordedAt&&r.value!==vs[i-1].value)) issues.push({investmentId:id,reason:'Ambiguous valuation order'});
  const a=baseline?.value??0,b=close?.value??0;
  if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<0) throw Error('Invalid valuation evidence');
  opening+=a; closing+=b; positions.push({investmentId:id,opening:a,closing:b,closingDate:close?.date??null});
 }
 for(const r of t){if(!Number.isFinite(r.amount)||r.amount<=0)throw Error('Invalid confirmed transaction');if(r.cashFlow==='reallocation'){if(r.type==='redemption')withdrawals+=r.externalAmount||0;}else if(r.type==='purchase')contributions+=r.amount;else if(r.type==='redemption')withdrawals+=r.amount;else issues.push({investmentId:r.investmentId,reason:'Unsupported transaction type'});}
 if(!ids.size)issues.push({reason:'No financial evidence for reporting period'});
 const all=transactions.filter(r=>r.investorId===investorId);const pendingOpening=cashBalance(all.filter(r=>r.date<start)),pendingClosing=cashBalance(all.filter(r=>r.date<=end));if(pendingOpening<0||pendingClosing<0)throw Error('Negative pending reinvestment balance');opening+=pendingOpening;closing+=pendingClosing;return {investorId,month,start,end,pendingOpening,pendingClosing,opening:money(opening),closing:money(closing),contributions:money(contributions),withdrawals:money(withdrawals),valueMovement:money(closing-opening-contributions+withdrawals),positions,issues,status:'preview',publishable:false};
}

import {normalizeClassification} from './classification.mjs';
import {date,money} from './engine.mjs';
import {cashBalance} from './reallocation.mjs';
// Latest actual record on or before the requested date; no forward filling from the future.
export function historicalValuations(holdings,valuations,transactions,from,to){
 valuations=valuations.filter(v=>!v.voidedAt);transactions=transactions.filter(t=>!t.voidedAt);
 from=date(from);to=date(to);if(from>to)throw Error('Start date must precede end date');
 const days=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;if(days>366)throw Error('Select up to 366 days per request');
 const dates=Array.from({length:days},(_,i)=>new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10));
 return aggregateValuations(holdings,valuations,transactions,dates);
}
// The profile uses only actual observation days, across the full retained history.
// Shares the historical data centre's as-of aggregation and never projects future values.
export function historicalValuationObservations(holdings,valuations,transactions=[]){
 valuations=valuations.filter(v=>!v.voidedAt);transactions=transactions.filter(t=>!t.voidedAt);
 const eligible=new Map(holdings.map(h=>[h.id,h.investorId]));
 const actualDate=d=>{try{return typeof d==='string'&&date(d)===d;}catch{return false;}};
 const dates=[...new Set([...valuations.filter(v=>eligible.has(v.investmentId)&&eligible.get(v.investmentId)===v.investorId&&Number.isFinite(v.cost)&&Number.isFinite(v.value)),...transactions].map(v=>v.date).filter(actualDate))].sort();
 if(!dates.length)return [];
 return aggregateValuations(holdings,valuations,transactions,dates).series;
}
function aggregateValuations(holdings,valuations,transactions,dates){
 const from=dates[0],to=dates.at(-1);
 const byId=new Map();for(const v of valuations){if(!v.investmentId||!v.date||v.date>to||!Number.isFinite(v.cost)||!Number.isFinite(v.value))continue;const a=byId.get(v.investmentId)||[];a.push(v);byId.set(v.investmentId,a);}
 const ordered=holdings.map(raw=>{const h={...raw,...normalizeClassification(raw,{strict:false})};return ({h,records:(byId.get(h.id)||[]).filter(v=>v.investorId===h.investorId).sort((a,b)=>a.date.localeCompare(b.date)||String(a.recordedAt||'').localeCompare(String(b.recordedAt||''))||String(a.id||'').localeCompare(String(b.id||''))),i:0,last:null});});
 const series=[];let details=[];const totals=new Map();
 const movements=transactions.filter(t=>t.cashFlow==='reallocation'&&t.date<=to).sort((a,b)=>a.date.localeCompare(b.date));let mi=0;const cash=new Map();const external=new Map();for(const t of transactions){if(t.date<from||t.date>to)continue;const x=external.get(t.date)||{contributions:0,withdrawals:0};if(t.cashFlow==='reallocation'){if(t.type==='redemption')x.withdrawals=money(x.withdrawals+(t.externalAmount||0));}else if(t.type==='purchase')x.contributions=money(x.contributions+t.amount);else if(t.type==='redemption')x.withdrawals=money(x.withdrawals+t.amount);external.set(t.date,x);}
 for(const d of dates){
  const rows=[];let missing=0;
  for(const x of ordered){while(x.i<x.records.length&&x.records[x.i].date<=d)x.last=x.records[x.i++];const {h,last}=x;if(!last){if(!h.openingDate||h.openingDate<=d)missing++;continue;}rows.push({investmentId:h.id,investorId:h.investorId,name:h.name,product:h.product,productSubcategory:h.productSubcategory||'',managementModel:h.managementModel||'',source:h.source,account:h.account,code:h.code||'',date:last.date,cost:last.cost,value:last.value,units:last.units??null,nav:last.nav??null,carried:last.date!==d});}
  while(mi<movements.length&&movements[mi].date<=d){const t=movements[mi++];cash.set(t.investorId,money((cash.get(t.investorId)||0)+cashBalance([t])));}
  if([...cash.values()].some(v=>v<0))throw Error('Invalid negative pending cash history');
  const pending=money([...cash.values()].reduce((s,v)=>s+v,0));const cost=money(rows.reduce((s,r)=>s+r.cost,0)),holdingsValue=money(rows.reduce((s,r)=>s+r.value,0));
  series.push({date:d,hasEvidence:rows.length>0||cash.size>0,cost,holdingsValue,...(external.get(d)||{contributions:0,withdrawals:0}),pendingReinvestment:pending,value:money(holdingsValue+pending),missing,carried:rows.filter(r=>r.carried&&r.value!==0).length,holdings:rows.length});
  if(d===to){details=rows;for(const r of rows){const a=totals.get(r.investorId)||{investorId:r.investorId,cost:0,holdingsValue:0};a.cost=money(a.cost+r.cost);a.holdingsValue=money(a.holdingsValue+r.value);totals.set(r.investorId,a);}for(const [id,pendingReinvestment] of cash){if(!totals.has(id))totals.set(id,{investorId:id,cost:0,holdingsValue:0});} }
 }
 const investors=[...totals.values()].map(r=>({...r,pendingReinvestment:cash.get(r.investorId)||0,value:money(r.holdingsValue+(cash.get(r.investorId)||0))}));
 const group=(key,label=key)=>{const m=new Map();for(const r of details){const k=key(r);const a=m.get(k)||{name:label(r),cost:0,value:0};a.cost=money(a.cost+r.cost);a.value=money(a.value+r.value);m.set(k,a);}return [...m.values()].sort((a,b)=>b.value-a.value);};
 return {series,details,investors,products:group(r=>r.product),subcategories:group(r=>r.product+' | '+(r.productSubcategory||'Unspecified')),funds:group(r=>`${r.product} | ${r.code||r.name}`,r=>`${r.product} | ${r.name}${r.code?' ('+r.code+')':''}`)};
}

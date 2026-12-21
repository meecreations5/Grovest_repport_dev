import {hash,key,money,date,planPosition} from './engine.mjs';
const signature=e=>hash([e.date,key(e.type),e.amount,e.purchaseNav,e.units]);
const sum=(xs,k)=>xs.reduce((n,x)=>n+Number(x[k]||0),0);
const close=(a,b,tolerance)=>Math.abs(a-b)<=tolerance;
const purchaseType=e=>/^(E?SIP|PURCHASE|PUR|LUMP SUM)$/i.test(key(e.type));
const validEntry=e=>e.amount>0&&e.units>0&&e.purchaseNav>0&&purchaseType(e)&&close(e.units*e.purchaseNav,e.amount,Math.max(.1,e.purchaseNav*.0005+e.units*.0005));
export function planNewHoldingPurchases(row,commencement){
 const entries=row.entries||[];
 if(!entries.length||row.units==null||row.date<commencement||!close(sum(entries,'amount'),row.cost,.01)||!close(sum(entries,'units'),row.units,.000001)||entries.some(e=>e.date<commencement||e.date>row.date||!validEntry(e)))return null;
 const counts=new Map();const transactions=entries.map(e=>{const k=signature(e),ordinal=(counts.get(k)||0)+1;counts.set(k,ordinal);return {investorId:row.investorId,investmentId:row.id,type:'purchase',amount:money(e.amount),costDelta:money(e.amount),date:e.date,externalRef:`${row.source}:${k}:${ordinal}`,investmentMode:/SIP/i.test(e.type)?'SIP':'Lump Sum',units:e.units,purchaseNav:e.purchaseNav,source:row.source};});
 return {position:{...row,openingDate:entries.map(e=>e.date).sort()[0]},transactions};
}
// A valuation difference alone is never sufficient evidence of cash flow.
export function planConfirmedAdditions(current,row,commencement){
 if(!current||row.source!=='fundbazaar'||current.source!==row.source||!current.entries?.length||!row.entries?.length)return null;
 if(date(row.date)<current.date||row.date<commencement||row.cost<=current.cost||current.units==null||row.units==null)return null;
 const old=current.entries, incoming=row.entries;
 if(!close(sum(old,'amount'),current.cost,.01)||!close(sum(old,'units'),current.units,.000001)||!close(sum(incoming,'amount'),row.cost,.01)||!close(sum(incoming,'units'),row.units,.000001))return null;
 const counts=new Map();for(const e of old){const k=signature(e);counts.set(k,(counts.get(k)||0)+1);}
 const occurrences=new Map(),added=[];
 for(const e of incoming){const k=signature(e),ordinal=(occurrences.get(k)||0)+1;occurrences.set(k,ordinal);if(counts.get(k)>0){counts.set(k,counts.get(k)-1);continue;}added.push({e,k,ordinal});}
 if([...counts.values()].some(n=>n!==0)||!added.length)return null;
 if(added.some(({e})=>e.date<commencement||e.date<=current.date||e.date>row.date||!validEntry(e)))return null;
 if(!close(sum(added.map(x=>x.e),'amount'),row.cost-current.cost,.01)||!close(sum(added.map(x=>x.e),'units'),row.units-current.units,.000001))return null;
 const transactions=added.map(({e,k,ordinal})=>({investorId:row.investorId,investmentId:row.id,type:'purchase',amount:money(e.amount),costDelta:money(e.amount),date:e.date,externalRef:`fundbazaar:${k}:${ordinal}`,investmentMode:/SIP/i.test(e.type)?'SIP':'Lump Sum',units:e.units,purchaseNav:e.purchaseNav,source:'fundbazaar'}));
 return {position:{...current,...row},transactions};
}

// Corrected source files must not silently rewrite purchase-lot dates while the existing
// confirmed cash-flow records still carry the old date. Require evidence-led reconciliation.
export function assertStablePurchaseDates(current,row){
 if(!current||current.cost!==row.cost||current.units!==row.units||!current.entries?.length||!row.entries?.length)return;
 const identity=e=>hash([key(e.type),e.amount,e.purchaseNav,e.units]);
 const withoutDates=xs=>xs.map(identity).sort().join(',');
 if(withoutDates(current.entries)!==withoutDates(row.entries))return;
 const dated=xs=>xs.map(e=>identity(e)+':'+e.date).sort().join(',');
 if(dated(current.entries)!==dated(row.entries))throw Error('Investment date differs from the recorded purchase history. Review the original statement and reconcile existing transaction dates before re-uploading this holding.');
}

// Actual wealth-history and historical-valuations API routes, with read-only mock Firestore.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {historicalValuations} from '../../src/lib/financial-core/historical-valuations.mjs';
const investorId='qa',D=n=>'2026-12-'+String(n).padStart(2,'0');
const h=(id,openingDate,investorId='qa')=>({id,investorId,openingDate,source:'manual',product:'Mutual Fund',name:id});
const v=(investmentId,d,cost,value,investorId='qa')=>({id:investmentId+'-'+d,investmentId,investorId,date:D(d),cost,value});
const data={
 investments:[h('a',D(10)),h('b',D(10)),h('c',D(13)),h('foreign',D(10),'other')],
 valuations:[v('a',11,200000,208400),v('b',11,205600,210000),v('a',12,200000,210000),v('b',12,205600,211800),v('a',13,200000,212900),v('c',14,50000,52000),v('b',15,205600,225000),v('a',16,200000,220000),v('c',17,50000,54000),v('a',18,200000,228000),v('foreign',18,999999,999999,'other')],
 transactions:[{id:'purchase',investorId,date:D(10),type:'purchase',amount:50600}]};
const C=Object.fromEntries(Object.keys(data).map(k=>[k,k]));
let calls=0,forcedLimit=false;
const db={collection(k){return {where(field,op,value){assert.equal(field,'investorId');assert.equal(op,'==');return {limit(n){return {k,value,n};}};},limit(n){return {k,n};}};},async runTransaction(fn,options){calls++;assert.equal(options.readOnly,true);return fn({get:async q=>{const rows=data[q.k].filter(v=>!q.value||q.value===v.investorId);return {size:forcedLimit?5001:rows.length,docs:rows.map(v=>({id:v.id,data:()=>({...v})}))};}});}};
class AppRequestError extends Error{constructor(message,status){super(message);this.status=status;}}
const context=vm.createContext({URL,Date,Intl,console});
async function route(path){
 const r=new vm.SourceTextModule(fs.readFileSync(path,'utf8'),{context,identifier:path});
 await r.link(async spec=>{
 let exports;if(spec==='next/server')exports={NextResponse:{json:(body,opt)=>({body,status:opt?.status||200,headers:opt?.headers})}};
 else if(spec==='@/lib/server/firebaseAdmin')exports={verifyStaffRequest:async req=>({role:req.role||'admin'}),AppRequestError,appRequestErrorStatus:(e,fallback=400)=>e.status||fallback};
 else if(spec==='@/lib/server/financialCoreDb')exports={getFinancialCoreDb:()=>db,FC_COLLECTIONS:C};
 else exports=await import(pathToFileURL(resolve('src',spec.slice(2))));
 return new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v] of Object.entries(exports))this.setExport(k,v);},{context});
 });await r.evaluate();return r.namespace.GET;
}
const get=await route('src/app/api/financial-core/wealth-history/route.js'),historical=await route('src/app/api/financial-core/historical-valuations/route.js');
const original=JSON.stringify(data);
const url='http://localhost/api/wealth-history?investorId=qa';
const res=await get({url});
assert.equal(res.status,200);assert.match(res.headers['Cache-Control'],/no-store/);assert.deepEqual(res.body.history.map(r=>r.date),[D(11),D(12)]);assert.equal(res.body.timeline[0].hasEvidence,false);assert.equal(res.body.timeline.at(-1).date,D(18));assert.equal(res.body.timeline.at(-1).value,507000);assert.equal(res.body.timeline.at(-1).carried,2);
const from=D(10),to=D(18);
// API only permits actual dates through today; the shared aggregator is compared without clock dependency.
const expected=historicalValuations(data.investments.filter(x=>x.investorId==='qa'),data.valuations.filter(x=>x.investorId==='qa'),data.transactions,from,to).series;assert.deepEqual(res.body.timeline,expected);
const oldCalls=calls;assert.equal((await get({url,role:'advisor'})).status,403);assert.equal((await get({url:'http://localhost/api/wealth-history?investorId=x%2Fy'})).status,400);assert.equal(calls,oldCalls);
assert.equal((await get({url:'http://localhost/api/wealth-history?investorId=missing'})).body.timeline.length,0);
forcedLimit=true;assert.equal((await get({url})).status,409);forcedLimit=false;
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
if(today>=to){const comp=await historical({url:'http://localhost/api/historical-valuations?investorId=qa&from='+from+'&to='+to});assert.equal(comp.status,200);assert.deepEqual(comp.body.series,res.body.timeline);}
assert.equal(JSON.stringify(data),original);
console.log('PASS actual wealth API: strict dates retained, 10–18 observation timeline, latest as-of totals identical to data centre, scoped read-only access, no writes, no-cache, role/ID/limit safeguards.');

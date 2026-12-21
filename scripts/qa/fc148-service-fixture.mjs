// Run with node --experimental-vm-modules scripts/qa/fc148-service-fixture.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {resolve,dirname} from 'node:path';
import {position,hash,key} from '../../src/lib/financial-core/engine.mjs';
const C=Object.fromEntries(['investments','transactions','valuations','uploads','settings','auditLogs','goalAllocations','withdrawals','sipPlans','monthlyReports'].map(k=>[k,k]));
const docs=new Map();
const ref=(collection,id)=>({collection,id,path:collection+'/'+id});
const query=(collection,field,value)=>({collection,field,value,limit(n){return {...this,n};}});
const snap=r=>({id:r.id,ref:r,exists:docs.has(r.path),data:()=>structuredClone(docs.get(r.path))});
const db={collection(collection){return {doc:id=>ref(collection,id),where:(field,op,value)=>{assert.equal(op,'==');return query(collection,field,value);}};},async runTransaction(handler){
 const writes=[];const result=await handler({get:async r=>{if(r.id)return snap(r);const matched=[...docs.keys()].filter(p=>p.startsWith(r.collection+'/')).map(p=>snap(ref(r.collection,p.slice(r.collection.length+1)))).filter(d=>d.data()[r.field]===r.value).slice(0,r.n);return {docs:matched,size:matched.length};},set:(r,v)=>writes.push(()=>docs.set(r.path,structuredClone(v))),create:(r,v)=>writes.push(()=>{assert.ok(!docs.has(r.path));docs.set(r.path,structuredClone(v));}),update:(r,v)=>writes.push(()=>docs.set(r.path,{...docs.get(r.path),...v}))});for(const w of writes)w();return result;
}};
const file=resolve('src/lib/server/financialCoreService.js'),context=vm.createContext({console,Date,Intl,JSON,Map,Set,Error,Object,Array,String});
const service=new vm.SourceTextModule(fs.readFileSync(file,'utf8'),{context,identifier:file});
await service.link(async spec=>{
 const exports=spec==='./financialCoreDb'?{FC_COLLECTIONS:C,getFinancialCoreDb:()=>db}:await import(pathToFileURL(resolve(dirname(file),spec)));
 return new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v] of Object.entries(exports))this.setExport(k,v);},{context,identifier:spec});
});
await service.evaluate();
const commit=service.namespace.commitFinancialCore,actor={uid:'qa'},commencement='2026-12-01';
const initial=position({investorId:'suraj-test',source:'manual',product:'PMS',name:'Test PMS',provider:'Provider',account:'A01',mode:'Lump Sum',date:'2026-12-01',cost:20000,units:null,nav:null,value:21000});
const id=hash([initial.investorId,key('Equity PMS'),key(initial.provider),key(initial.account),key(initial.name)]);
docs.set('investors/suraj-test',{status:'active'});docs.set('settings/core',{commencement});
docs.set('investments/'+id,{...initial,product:'Equity PMS',id,openingDate:initial.date});
const update=position({...initial,date:'2026-12-02',value:21500});
let body={kind:'auto',commencement,rows:[update]};
const preview=await commit(actor,body,true);assert.equal(preview.rows[0].id,id);assert.equal(preview.rows[0].operation,'valuation');assert.equal(preview.rows[0].productSubcategory,'Equity PMS');
await commit(actor,{...body,previewId:preview.previewId});assert.equal(docs.get('investments/'+id).value,21500);assert.equal(docs.has('investments/'+update.id),false);assert.equal((await commit(actor,body,true)).duplicate,true);
const second=position({...update,account:'A02'});body={kind:'auto',commencement,rows:[update,second]};const next=await commit(actor,body,true);assert.equal(next.rows.filter(r=>r.operation==='opening').length,1);await commit(actor,{...body,previewId:next.previewId});assert.equal(docs.has('investments/'+second.id),true);
const additional=position({...update,cost:23000,value:24500});await assert.rejects(commit(actor,{kind:'auto',commencement,rows:[additional]},true),/confirmed transaction/);
docs.set('investments/'+update.id,update);await assert.rejects(commit(actor,{kind:'auto',commencement,rows:[{...update,date:'2026-12-03'}]},true),/Multiple existing holdings/);
console.log('PASS Financial Core service mock: legacy ID preserved, new folio added, operation replay skipped, capital change flagged, existing duplicate blocked.');

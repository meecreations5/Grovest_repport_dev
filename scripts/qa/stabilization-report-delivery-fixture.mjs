import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const records=new Map();
const sends=[];
const id=(collection,key)=>`${collection}/${key}`;
const ref=(collection,docId)=>({
  id:docId,
  async get(){const value=records.get(id(collection,docId));return{ref:this,id:docId,exists:Boolean(value),data:()=>value}},
  async update(data){Object.assign(records.get(id(collection,docId)),data)},
  async set(data){records.set(id(collection,docId),{...records.get(id(collection,docId)),...data})}
});
function query(collection,filters=[]){return{
  where(field,op,value){return query(collection,[...filters,[field,op,value]])},
  limit(count){this.count=count;return this},
  async get(){const docs=[];for(const [full,data] of records){if(!full.startsWith(`${collection}/`))continue;
    if(filters.some(([field,op,value])=>op==='=='? data[field]!==value : op==='<='? !(data[field]<=value) : true))continue;
    const r=ref(collection,full.slice(collection.length+1));docs.push({id:r.id,ref:r,data:()=>data,exists:true});}
    return{docs:docs.slice(0,this.count||docs.length)};}
}};
const db={collection:collection=>({doc:docId=>ref(collection,docId),where:(field,op,value)=>query(collection,[[field,op,value]])}),
  async runTransaction(handler){const operations=[];const tx={get:r=>r.get(),update:(r,v)=>operations.push(()=>r.update(v))};const result=await handler(tx);for(const operation of operations)await operation();return result;}
};
const deps={
  'next/server':{NextResponse:{json:(body,opts)=>Response.json(body,opts)}},
  '@/lib/server/secureCompare':{secureSecretMatch:(given,expected)=>given===expected},
  '@/lib/server/firebaseAdmin':{adminDb:db},
  '@/lib/server/reportDelivery':{sendReportDelivery:async({report,deliveryId})=>{sends.push(deliveryId);await ref('emailDeliveries',deliveryId).set({status:'sent',sentAt:new Date()});return {status:'sent'}}}
};
const context=vm.createContext({console,Response,Headers,process:{env:{CRON_SECRET:'QA_SECRET'}},URL,Date,Math,String,Number,Array,Object,Boolean,Promise,Error,Map,Set});
const path='src/app/api/cron/report-deliveries/route.js';
const module=new vm.SourceTextModule(fs.readFileSync(path,'utf8'),{context,identifier:path});
await module.link(async spec=>{const dep=deps[spec];if(!dep)throw Error(`missing import ${spec}`);return new vm.SyntheticModule(Object.keys(dep),function(){Object.entries(dep).forEach(([key,value])=>this.setExport(key,value))},{context,identifier:spec})});
await module.evaluate();
const older=new Date(Date.now()-25*60*1000);
const recent=new Date(Date.now()-2*60*1000);
const future=new Date(Date.now()+6*60*60*1000);
records.set(id('monthlyReports','report_A'),{investorId:'investor_A',status:'completed'});
records.set(id('investors','investor_A'),{fullName:'Test Investor',status:'active'});
for(const [deliveryId,record] of Object.entries({
  old_queue:{status:'queued',queuedAt:older,scheduledFor:older},
  recent_queue:{status:'queued',queuedAt:recent,scheduledFor:recent},
  sending_old:{status:'sending',sendingAt:older,scheduledFor:older},
  due_scheduled:{status:'scheduled',scheduledFor:older},
  later_scheduled:{status:'scheduled',scheduledFor:future}
})) records.set(id('emailDeliveries',deliveryId),{reportId:'report_A',createdByUid:'staff',...record});
const request={headers:new Headers({'x-cron-secret':'QA_SECRET'})};
const run=async()=>{const response=await module.namespace.GET(request);return{status:response.status,body:await response.json()}};
let count=0;const check=(name,fn)=>{fn();count++;console.log('PASS',name)};
let r=await run();
check('scheduled delivery cron returns success',()=>assert.equal(r.status,200));
check('old queued message safely recovered and delivered',()=>{assert.equal(r.body.recoveredQueued,1);assert.equal(records.get(id('emailDeliveries','old_queue')).status,'sent')});
check('already due scheduled delivery processed normally',()=>assert.equal(records.get(id('emailDeliveries','due_scheduled')).status,'sent'));
check('newly queued message not retried prematurely',()=>assert.equal(records.get(id('emailDeliveries','recent_queue')).status,'queued'));
check('ambiguous sending state never auto-resent',()=>assert.equal(records.get(id('emailDeliveries','sending_old')).status,'sending'));
check('future scheduled message untouched',()=>assert.equal(records.get(id('emailDeliveries','later_scheduled')).status,'scheduled'));
check('exactly two sends after first cron',()=>assert.deepEqual(sends.sort(),['due_scheduled','old_queue']));
r=await run();
check('cron rerun does not duplicate completed emails',()=>{assert.equal(r.body.recoveredQueued,0);assert.equal(sends.length,2)});
console.log(`Report delivery recovery fixture: ${count} checks passed.`);

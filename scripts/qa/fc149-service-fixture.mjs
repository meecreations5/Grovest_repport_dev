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
 const writes=[];const result=await handler({get:async r=>{assert.equal(writes.length,0,"Firestore requires all reads before writes");if(r.id)return snap(r);const matched=[...docs.keys()].filter(p=>p.startsWith(r.collection+'/')).map(p=>snap(ref(r.collection,p.slice(r.collection.length+1)))).filter(d=>d.data()[r.field]===r.value).slice(0,r.n);return {docs:matched,size:matched.length};},set:(r,v)=>writes.push(()=>docs.set(r.path,structuredClone(v))),create:(r,v)=>writes.push(()=>{assert.ok(!docs.has(r.path));docs.set(r.path,structuredClone(v));}),update:(r,v)=>writes.push(()=>docs.set(r.path,{...docs.get(r.path),...v}))});for(const w of writes)w();return result;
}};
const file=resolve('src/lib/server/financialCoreService.js'),context=vm.createContext({console,Date,Intl,JSON,Map,Set,Error,Object,Array,String});
const service=new vm.SourceTextModule(fs.readFileSync(file,'utf8'),{context,identifier:file});
await service.link(async spec=>{
 const exports=spec==='./financialCoreDb'?{FC_COLLECTIONS:C,getFinancialCoreDb:()=>db}:await import(pathToFileURL(resolve(dirname(file),spec)));
 return new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v] of Object.entries(exports))this.setExport(k,v);},{context,identifier:spec});
});
await service.evaluate();
const commit=service.namespace.commitFinancialCore,actor={uid:'qa'},commencement='2026-12-01';

const h=position({investorId:'suraj-test',source:'manual',product:'Mutual Fund',name:'QA Fund',provider:'Test Provider',account:'Q1',mode:'Lump Sum',date:'2026-12-18',cost:25000,units:100,nav:268,value:26800,entries:[{date:commencement,type:'Lump Sum',amount:25000,units:100,purchaseNav:250}]});
docs.set('investors/suraj-test',{status:'active'});docs.set('settings/core',{commencement});docs.set('investments/'+h.id,{...h,openingDate:commencement});
docs.set('goalAllocations/'+h.id,{investorId:'suraj-test',investmentId:h.id,allocations:[]});
const body={kind:'movement',commencement,movement:{type:'redemption',investmentId:h.id,date:h.date,amount:5360,externalRef:'direct-1'},directWithdrawal:{investorId:h.investorId,mode:'amount',purposeId:'purpose-1',consentMethod:'email',consentDate:h.date,evidence:'QA consent',attested:true,providerConfirmed:true}};
const before=docs.size;
const pp=await commit(actor,body,true);assert.equal(docs.size,before);assert.equal(pp.withdrawal.costDelta,5000);assert.equal(pp.rows[0].value,21440);
await assert.rejects(commit(actor,{...body,previewId:'wrong'}),/Preview this exact/);assert.equal(docs.size,before);
await assert.rejects(commit(actor,{...body,directWithdrawal:{...body.directWithdrawal,attested:false}},true),/consent/);assert.equal(docs.size,before);
await assert.rejects(commit(actor,{...body,directWithdrawal:{...body.directWithdrawal,investorId:'other'}},true),/belonging/);
docs.set('withdrawals/reserved',{investorId:h.investorId,status:'approved',lines:[{investmentId:h.id,amount:100,executedAmount:0}]});await assert.rejects(commit(actor,body,true),/existing approved/);docs.delete('withdrawals/reserved');
const result=await commit(actor,{...body,previewId:pp.previewId});assert.equal(result.rows[0].value,21440);
const tId=hash([h.investorId,h.id,'direct-1']);const t=docs.get('transactions/'+tId);assert.equal(t.amount,5360);assert.equal(t.withdrawalPlanId,result.withdrawalPlanId);
const plan=docs.get('withdrawals/'+result.withdrawalPlanId);assert.equal(plan.status,'completed');assert.equal(plan.executedAmount,5360);assert.equal(plan.evidence,'QA consent');assert.deepEqual(plan.transactionIds,[tId]);assert.ok(docs.has('goalAllocations/'+h.id));assert.equal(docs.get('auditLogs/'+result.operationId).kind,'withdrawal_direct');
assert.equal((await commit(actor,body,true)).duplicate,true);assert.equal((await commit(actor,{...body,previewId:pp.previewId})).duplicate,true);
await assert.rejects(commit(actor,{...body,movement:{...body.movement,amount:268}},true),/reference already recorded/);
const full={...body,movement:{type:'redemption',investmentId:h.id,date:h.date,externalRef:'direct-full'},directWithdrawal:{...body.directWithdrawal,mode:'full',purposeId:'purpose-11'}};
const fp=await commit(actor,full,true);assert.equal(fp.withdrawal.amount,21440);const done=await commit(actor,{...full,previewId:fp.previewId});assert.equal(done.rows[0].value,0);assert.equal(done.rows[0].cost,0);assert.equal(done.rows[0].units,0);assert.equal(docs.get('withdrawals/'+done.withdrawalPlanId).status,'completed');
// Confirm later Excel valuation does not recreate the redeemed investment or deduction.
const x={kind:'auto',commencement,rows:[{...h,units:0,cost:0,value:0,entries:undefined}]};
const xp=await commit(actor,x,true);await commit(actor,{...x,previewId:xp.previewId});assert.equal(docs.get('investments/'+h.id).value,0);
assert.equal([...docs.keys()].filter(k=>k.startsWith('transactions/')).length,2);
console.log('PASS FC149 service fixture: atomic plan + transaction + valuation + audit, no-write preview, stale preview rejected, missing consent and cross-investor blocked, reserved plan blocked, exact replay idempotent, changed reference blocked, partial/full and matching subsequent valuation.');
// FC1497: apply real reversal server implementation against the same transactional fixture.
const cf=resolve('src/lib/server/withdrawalCorrection.js'),cm=new vm.SourceTextModule(fs.readFileSync(cf,'utf8'),{context,identifier:cf});
await cm.link(async spec=>{
 const exports=spec==='./financialCoreDb'?{FC_COLLECTIONS:C,getFinancialCoreDb:()=>db}:spec==='../financial-core/withdrawal-correction.mjs'?await import('../../src/lib/financial-core/withdrawal-correction.mjs'):await import(pathToFileURL(resolve(dirname(cf),spec)));
 return new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v] of Object.entries(exports))this.setExport(k,v);},{context,identifier:spec});
});await cm.evaluate();
const reverse=cm.namespace.reverseWithdrawal,superActor={uid:'qa-super',role:'super_admin'};
const h2=position({...h,account:'Q2'});docs.set('investments/'+h2.id,{...h2,openingDate:commencement});
const b2={...body,movement:{...body.movement,investmentId:h2.id,externalRef:'correction-1'}};
let preview=await commit(actor,b2,true),record=await commit(actor,{...b2,previewId:preview.previewId});
const rev={planId:record.withdrawalPlanId,investorId:h2.investorId,reason:'Incorrect provider amount',preview:true};
await assert.rejects(reverse(actor,rev),/Super administrator/);
const countBefore=docs.size,revPreview=await reverse(superActor,rev);assert.equal(docs.size,countBefore);assert.equal(revPreview.restoredValue,26800);
await assert.rejects(reverse(superActor,{...rev,preview:false,confirmation:'REVERSE',previewId:'bad'}),/Review the exact/);
docs.set('monthlyReports/affected',{investorId:h2.investorId,reportMonthKey:'2026-12'});await assert.rejects(reverse(superActor,rev),/report exists/);docs.delete('monthlyReports/affected');
const snapshot=docs.get('investments/'+h2.id);docs.set('investments/'+h2.id,{...snapshot,updatedAt:'later'});await assert.rejects(reverse(superActor,rev),/Holding changed/);docs.set('investments/'+h2.id,snapshot);
await reverse(superActor,{...rev,preview:false,confirmation:'REVERSE',previewId:revPreview.previewId});assert.equal(docs.get('investments/'+h2.id).value,26800);assert.equal(docs.get('withdrawals/'+record.withdrawalPlanId).status,'reversed');
const t2=hash([h2.investorId,h2.id,'correction-1']);assert.ok(docs.get('transactions/'+t2).voidedAt);
await assert.rejects(reverse(superActor,rev),/not eligible/);
const corrected={...b2,movement:{...b2.movement,amount:2680},directWithdrawal:{...b2.directWithdrawal,correctionOf:record.withdrawalPlanId}};
await assert.rejects(commit(actor,corrected,true),/Super administrator/);
preview=await commit(superActor,corrected,true);const correctedResult=await commit(superActor,{...corrected,previewId:preview.previewId});assert.equal(correctedResult.rows[0].value,24120);assert.equal(docs.get('transactions/'+t2).amount,2680);assert.equal(docs.get('transactions/'+t2).voidedAt,undefined);assert.equal(docs.get('withdrawals/'+record.withdrawalPlanId).correctedByPlanId,correctedResult.withdrawalPlanId);
assert.equal((await commit(superActor,corrected,true)).duplicate,true);
const {historicalValuations}=await import('../../src/lib/financial-core/historical-valuations.mjs');
const records=prefix=>[...docs.entries()].filter(([key,v])=>key.startsWith(prefix+'/')&&v.investmentId===h2.id).map(([,v])=>v);
const history=historicalValuations([docs.get('investments/'+h2.id)],records('valuations'),records('transactions'),h2.date,h2.date);
assert.equal(history.series[0].value,24120);assert.equal(history.series[0].withdrawals,2680);
console.log('PASS FC1497 correction: super-admin only, preview no-write, stale preview and newer holding/report blocks, audited reversal, same-reference corrected re-record, exact duplicate prevention, voided valuation excluded from history.');

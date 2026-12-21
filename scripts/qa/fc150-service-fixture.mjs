// Runs actual service with transactional in-memory Firestore, PDF/storage mock, and role fixture.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as calc from '../../src/lib/financial-core/monthly-review-v2.mjs';
import * as crypto from 'node:crypto';
const C={investments:'investments',valuations:'valuations',transactions:'transactions',settings:'settings',monthlyReports:'fcReports',sipPlans:'sipPlans',goalAllocations:'goalAllocations',trading:'trading',auditLogs:'auditLogs'};
let store=new Map(),pdfs=new Map(),pdfFail=false;
const clone=x=>structuredClone(x),put=(path,data)=>store.set(path,clone(data));
class Q{constructor(path,filter=null,limit=Infinity){this.path=path;this.filter=filter;this.cap=limit;}doc(id){return new Ref(this.path+'/'+id);}where(k,op,v){return new Q(this.path,[k,v],this.cap);}limit(n){return new Q(this.path,this.filter,n);}async get(){return read(store,this);}}
class Ref{constructor(path){this.path=path;this.id=path.split('/').at(-1);}collection(k){return new Q(this.path+'/'+k);}async get(){return read(store,this);}async set(data){put(this.path,data);}}
const snap=(path,map)=>({id:path.split('/').at(-1),ref:new Ref(path),exists:map.has(path),data:()=>map.has(path)?clone(map.get(path)):undefined});
function read(map,q){if(q instanceof Ref)return snap(q.path,map);const rows=[...map.keys()].filter(k=>k.startsWith(q.path+'/')&&k.split('/').length===q.path.split('/').length+1).filter(k=>!q.filter||map.get(k)[q.filter[0]]===q.filter[1]).slice(0,q.cap).map(k=>snap(k,map));return {docs:rows,size:rows.length};}
const db={collection:k=>new Q(k),async runTransaction(fn){const work=new Map([...store].map(([k,v])=>[k,clone(v)])),tx={get:async q=>read(work,q),create:(r,d)=>{assert.ok(!work.has(r.path));work.set(r.path,clone(d));},set:(r,d,o)=>work.set(r.path,clone(o?.merge?{...work.get(r.path),...d}:d)),delete:r=>work.delete(r.path),update:(r,d)=>{assert.ok(work.has(r.path));work.set(r.path,clone({...work.get(r.path),...d}));}};const result=await fn(tx);store=work;return result;}};
class AppRequestError extends Error{constructor(m,s){super(m);this.statusCode=s;}}
const adminBucket={file:path=>({save:async b=>pdfs.set(path,b),delete:async()=>pdfs.delete(path)})};
const mockFirebase={adminBucket,AppRequestError,canStaffAccessRecord:(a,r)=>a.uid===r.advisorUid,canInvestorAccessReport:(a,r)=>a.activeInvestorId===r.investorId&&r.status==='completed'&&r.investorVisible===true};
const context=vm.createContext({console,Buffer,Date,Intl,structuredClone});
const mod=new vm.SourceTextModule(fs.readFileSync('src/lib/server/monthlyReviewService.js','utf8'),{context});
await mod.link(async name=>{let exp;if(name==='node:crypto')exp=crypto;else if(name==='./firebaseAdmin')exp=mockFirebase;else if(name==='./financialCoreDb')exp={getFinancialCoreDb:()=>db,FC_COLLECTIONS:C};else if(name==='./reportPdf')exp={generateMonthlyReportPdf:async()=>{if(pdfFail)throw Error('PDF failure');return Buffer.from('%PDF-1.7 mock');}};else exp=calc;return new vm.SyntheticModule(Object.keys(exp),function(){for(const [k,v] of Object.entries(exp))this.setExport(k,v);},{context});});await mod.evaluate();
const svc=mod.namespace,admin={uid:'admin',role:'admin'},owner={uid:'portal',role:'investor',activeInvestorId:'qa'},other={uid:'other',role:'investor',activeInvestorId:'other'},advisor={uid:'advisor',role:'advisor'};
const month='2025-12',id=calc.reportIdentity('qa',month);
put('investors/qa',{fullName:'QA Investor',portalUid:'portal',advisorUid:'advisor'});put('investors/other',{fullName:'Other'});put('settings/core',{commencement:'2025-11-01'});
put('investments/h',{investorId:'qa',name:'QA PMS',source:'manual',product:'PMS',openingDate:'2025-11-01'});
put('valuations/open',{investorId:'qa',investmentId:'h',date:'2025-11-30',value:100000,cost:100000});put('valuations/close',{investorId:'qa',investmentId:'h',date:'2025-12-31',value:110000,cost:100000});
const e=await svc.previewMonthly(admin,'qa',month);assert.equal(e.review.ready,true);
await assert.rejects(svc.previewMonthly(owner,'qa',month),/Administrator/);
const g=await svc.generateMonthly(admin,{investorId:'qa',month,fingerprint:e.fingerprint});assert.match(g.versionId,/^v1_/);const v1=g.versionId;
assert.equal((await svc.generateMonthly(admin,{investorId:'qa',month})).duplicate,true);
await assert.rejects(svc.getMonthly(owner,id),/denied/);await assert.rejects(svc.getMonthly(other,id),/denied/);
await assert.rejects(svc.publishMonthly(admin,{reportId:id,versionId:v1}),/not ready/);
await svc.approveMonthly(admin,{reportId:id,versionId:v1,note:'Verified'});
pdfFail=true;await assert.rejects(svc.publishMonthly(admin,{reportId:id,versionId:v1}),/PDF failure/);assert.equal(store.get('fcReports/'+id).status,'draft');pdfFail=false;
await svc.publishMonthly(admin,{reportId:id,versionId:v1});assert.equal((await svc.getMonthly(owner,id)).report.summary.totalCorpus,110000);
assert.equal((await svc.getMonthly(advisor,id)).status,'published');await assert.rejects(svc.getMonthly(other,id),/denied/);
const dl=await svc.getMonthly(owner,id,null,true);assert.ok(pdfs.has(dl.path));assert.equal((await svc.publishMonthly(admin,{reportId:id,versionId:v1})).duplicate,true);assert.equal([...store.keys()].filter(k=>k.startsWith('notifications/')).length,1);
// Later correction requires revision; published snapshot remains immutable.
put('valuations/close',{investorId:'qa',investmentId:'h',date:'2025-12-31',value:115000,cost:100000});
const g2=await svc.generateMonthly(admin,{investorId:'qa',month,revision:true}),v2=g2.versionId;assert.equal((await svc.getMonthly(owner,id)).report.summary.totalCorpus,110000);assert.equal((await svc.getMonthly(admin,id)).versionId,v2);
await svc.approveMonthly(admin,{reportId:id,versionId:v2});
put('valuations/close',{investorId:'qa',investmentId:'h',date:'2025-12-31',value:116000,cost:100000});
await assert.rejects(svc.publishMonthly(admin,{reportId:id,versionId:v2}),/stale/);
const g3=await svc.generateMonthly(admin,{investorId:'qa',month,revision:true}),v3=g3.versionId;await svc.approveMonthly(admin,{reportId:id,versionId:v3});await svc.publishMonthly(admin,{reportId:id,versionId:v3});
assert.equal((await svc.getMonthly(owner,id)).report.summary.totalCorpus,116000);assert.equal((await svc.getMonthly(owner,id,v1)).report.summary.totalCorpus,110000);await assert.rejects(svc.getMonthly(owner,id,v2),/not found/);
assert.equal((await svc.listMonthly(owner,'qa')).length,1);
put('monthlyReports/legacy',{investorId:'qa',status:'completed',investorVisible:true,pdfStoragePath:'monthly-reports/legacy.pdf',reportMonthKey:'2025-10'});assert.equal((await svc.getMonthly(owner,'legacy')).legacy,true);assert.equal((await svc.listMonthly(owner,'qa')).length,2);
put('monthlyReports/unsafe',{investorId:'qa',status:'draft',investorVisible:false,pdfStoragePath:'monthly-reports/unsafe.pdf'});await assert.rejects(svc.getMonthly(owner,'unsafe'),/not found/);
const g4=await svc.generateMonthly(admin,{investorId:'qa',month,revision:true});await svc.discardMonthlyDraft(admin,{reportId:id,versionId:g4.versionId});assert.equal((await svc.getMonthly(owner,id)).versionId,v3);
put('investments/oh',{investorId:'other',name:'Other PMS',source:'manual',product:'PMS',openingDate:'2025-11-01'});put('valuations/oo',{investorId:'other',investmentId:'oh',date:'2025-11-30',value:100,cost:100});put('valuations/oc',{investorId:'other',investmentId:'oh',date:'2025-12-31',value:105,cost:100});
const og=await svc.generateMonthly(admin,{investorId:'other',month});await svc.discardMonthlyDraft(admin,{reportId:og.reportId,versionId:og.versionId});assert.equal(store.has('fcReports/'+og.reportId),false);await svc.generateMonthly(admin,{investorId:'other',month});
console.log('PASS actual monthly service: preview, authorization, stale evidence, approval, PDF failure, duplicate publish/notification, immutable revision, legacy visibility and scoped PDF');

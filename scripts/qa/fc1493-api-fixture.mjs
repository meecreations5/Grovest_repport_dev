// Run with node --experimental-vm-modules scripts/qa/fc1493-api-fixture.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {resolve,dirname} from 'node:path';
import {position,hash,key} from '../../src/lib/financial-core/engine.mjs';
import {DEFAULT_CATALOG} from '../../src/lib/financial-core/catalog.mjs';
import {LEGACY_PMS_AIF as legacy} from '../../src/lib/financial-core/classification.mjs';
import {parseTables} from '../../src/lib/financial-core/import.mjs';
import {MANUAL_HEADERS} from '../../src/lib/financial-core/admin-tools.mjs';
import {historicalValuations} from '../../src/lib/financial-core/historical-valuations.mjs';
const C=Object.fromEntries(['investments','transactions','valuations','uploads','settings','auditLogs','goalAllocations','withdrawals','sipPlans','monthlyReports'].map(k=>[k,k]));
const docs=new Map();
const ref=(collection,id)=>({collection,id,path:collection+'/'+id});
const query=(collection,field,value)=>({collection,field,value,limit(n){return {...this,n};}});
const snap=r=>({id:r.id,ref:r,exists:docs.has(r.path),data:()=>structuredClone(docs.get(r.path))});
const getDocs=(collection,field,value,n)=>{const matched=[...docs.keys()].filter(p=>p.startsWith(collection+'/')).map(p=>snap(ref(collection,p.slice(collection.length+1)))).filter(d=>!field||d.data()[field]===value).slice(0,n);return {docs:matched,size:matched.length};};
const db={collection(collection){return {doc:id=>({...ref(collection,id),get:async()=>snap(ref(collection,id))}),get:async()=>getDocs(collection),limit:n=>({get:async()=>getDocs(collection,null,null,n)}),orderBy:()=>({limit:n=>({get:async()=>getDocs(collection,null,null,n)})}),where:(field,op,value)=>{assert.equal(op,'==');return {...query(collection,field,value),limit:n=>({...query(collection,field,value),n,get:async()=>getDocs(collection,field,value,n)})};}};},async runTransaction(handler){
 const writes=[];const result=await handler({get:async r=>r.id?snap(r):getDocs(r.collection,r.field,r.value,r.n),set:(r,v)=>writes.push(()=>docs.set(r.path,structuredClone(v))),create:(r,v)=>writes.push(()=>{assert.ok(!docs.has(r.path));docs.set(r.path,structuredClone(v));}),update:(r,v)=>writes.push(()=>docs.set(r.path,{...docs.get(r.path),...v}))});for(const w of writes)w();return result;
}};
const file=resolve('src/lib/server/financialCoreService.js'),context=vm.createContext({console,Date,Intl,JSON,Map,Set,Error,Object,Array,String,Buffer});
const service=new vm.SourceTextModule(fs.readFileSync(file,'utf8'),{context,identifier:file});
await service.link(async spec=>{
 const exports=spec==='./financialCoreDb'?{FC_COLLECTIONS:C,getFinancialCoreDb:()=>db}:await import(pathToFileURL(resolve(dirname(file),spec)));
 return new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v] of Object.entries(exports))this.setExport(k,v);},{context,identifier:spec});
});
await service.evaluate();
const commit=service.namespace.commitFinancialCore,actor={uid:'qa'},commencement='2026-12-01';
const PAN_A='AAAAA0001A',PAN_B='BBBBB0002B',PAN_C='CCCCC0003C';
docs.set('investors/a',{status:'active',fullName:'Alex Test',panNumber:PAN_A,panNormalized:PAN_A});
docs.set('investors/b',{status:'active',fullName:'Blake Test',panNumber:PAN_B});
docs.set('investors/c',{status:'active',fullName:'Casey Test'});
docs.set('settings/core',{commencement});
const archives=new Map();
class AppRequestError extends Error{constructor(message,status){super(message);this.status=status;}}
const routePath=resolve('src/app/api/financial-core/route.js');
const route=new vm.SourceTextModule(fs.readFileSync(routePath,'utf8'),{context,identifier:routePath});
let currentTables;
await route.link(async spec=>{
 let exports;
 if(spec==='next/server')exports={NextResponse:{json:(body,options)=>({body,status:options?.status||200})}};
 else if(spec==='@/lib/server/firebaseAdmin')exports={verifyStaffRequest:async request=>({uid:'qa',role:request.role||'admin'}),AppRequestError,appRequestErrorStatus:(e,fallback=400)=>e.status||fallback,adminStorage:{bucket:()=>({file:path=>({save:async bytes=>{archives.set(path,Buffer.from(bytes));}})})}};
 else if(spec==='@/lib/server/financialCoreDb')exports={FC_COLLECTIONS:C,getFinancialCoreDb:()=>db};
 else if(spec==='@/lib/server/financialCoreService')exports={commitFinancialCore:commit};
 else if(spec==='xlsx')exports={read:()=>({SheetNames:['Sheet1'],Sheets:{Sheet1:{}}}),utils:{sheet_to_json:()=>currentTables[0]}};
 else if(spec.startsWith('@/'))exports=await import(pathToFileURL(resolve('src',spec.slice(2))));
 else exports=await import(spec);
 return new vm.SyntheticModule(Object.keys(exports),function(){for(const [k,v] of Object.entries(exports))this.setExport(k,v);},{context,identifier:spec});
});
await route.evaluate();
const post=route.namespace.POST,get=route.namespace.GET;
const manual=(name,pan,folio='0001',nav=110)=>[name,pan,'PMS / AIF','QA Strategy','QA Provider',folio,'Lump Sum','',10000,100,100,nav,100*nav,'',''];
const fundHtml=(pan=PAN_B)=>Buffer.from('<table><tr>'+['Client','PAN No.','Scheme','ISIN','Folio No','NAV Date','Pur Amt','Units','Curr NAV','Curr Amt','Tran Type'].map(x=>'<th>'+x+'</th>').join('')+'</tr><tr>'+['Alias for Blake',pan,'QA MF','QA-ISIN','002','19-Dec-26',10000,100,110,11000,'PURCHASE'].map(x=>'<td>'+x+'</td>').join('')+'</tr></table>');
async function call({source='manual',tables=[[MANUAL_HEADERS,manual('Alias for Alex',PAN_A)]],bytes=null,discover=false,confirm=false,mapping={},previewId='',acknowledgeWarnings=false,suggestValuationDate=false,valuationDate='2026-12-19',role='admin'}={}){
 currentTables=tables;
 // Binary payload simulated by reader; distinct bytes reflect each synthetic workbook.
 bytes=bytes||Buffer.concat([Buffer.from([0x50,0x4b,3,4]),Buffer.from(JSON.stringify(tables))]);
 const form={file:{name:source==='manual'?'qa.xlsx':'qa.xls',size:bytes.length,arrayBuffer:async()=>bytes},kind:'auto',source,valuationDate,commencement,mapping:JSON.stringify(mapping),discover:String(discover),confirm:String(confirm),previewId,acknowledgeWarnings:String(acknowledgeWarnings),suggestValuationDate:String(suggestValuationDate)};
 const r=await post({role,headers:{get:()=> 'multipart/form-data'},formData:async()=>({get:k=>form[k]})});
 for(const p of [PAN_A,PAN_B,PAN_C])assert.ok(!JSON.stringify(r.body).includes(p),'PAN must not be returned to browser');
 return r;
}
const before=docs.size;
let r=await call({discover:true});
assert.equal(r.status,200);assert.equal(r.body.matches[0].reason,'pan');assert.equal(r.body.matches[0].investorId,'a');assert.equal(docs.size,before);
const mapping={'identity-1':'a'};
r=await call({mapping});
assert.equal(r.status,200);assert.equal(r.body.rows[0].investorId,'a');assert.equal(r.body.rows[0].operation,'opening');assert.equal(docs.size,before);assert.equal(archives.size,0);
const previewId=r.body.previewId;
let bad=await call({mapping:{'identity-1':'b'},confirm:true,previewId});assert.equal(bad.body.requiresMapping,true);assert.equal(bad.body.matches[0].investorId,'');assert.equal(docs.size,before);
bad=await call({role:'advisor',mapping,confirm:true,previewId});assert.equal(bad.status,403);
r=await call({mapping,confirm:true,previewId});assert.equal(r.status,200);assert.equal(r.body.rows[0].investorId,'a');assert.equal(archives.size,1);
assert.equal((await call({mapping})).body.duplicate,true);
const f=await call({source:'fundbazaar',bytes:fundHtml()});
assert.equal(f.status,200);assert.equal(f.body.rows[0].investorId,'b');assert.equal(f.body.rows[0].product,'Mutual Fund');
const savedFund=await call({source:'fundbazaar',bytes:fundHtml(),mapping:{'identity-1':'b'},confirm:true,previewId:f.body.previewId});assert.equal(savedFund.status,200);
assert.equal([...docs.keys()].filter(k=>k.startsWith('investments/')).length,2);
const nextTables=[[MANUAL_HEADERS,manual('Alias for Alex',PAN_A,'0001',112)]];
const next=await call({tables:nextTables,valuationDate:'2026-12-20'});
assert.equal(next.status,200);assert.equal(next.body.rows[0].operation,'valuation');
const after=await call({tables:nextTables,valuationDate:'2026-12-20',mapping,confirm:true,previewId:next.body.previewId});assert.equal(after.status,200);assert.equal(after.body.rows[0].value,11200);
assert.equal([...docs.keys()].filter(k=>k.startsWith('investments/')).length,2);
const staleTables=[[MANUAL_HEADERS,manual('Alex Test',PAN_A,'0400')]];
const stale=await call({tables:staleTables});assert.equal(stale.body.matches[0].reason,'pan');
docs.set('investors/a',{status:'active',fullName:'Alex Test'}); // KYC changed after preview.
const count=docs.size,archiveCount=archives.size;
const staleConfirm=await call({tables:staleTables,mapping,confirm:true,previewId:stale.body.previewId});
assert.equal(staleConfirm.status,400);assert.match(staleConfirm.body.error,/preview again/);assert.equal(docs.size,count);assert.equal(archives.size,archiveCount);
docs.set('investors/a',{status:'active',fullName:'Alex Test',panNumber:PAN_A,panNormalized:PAN_A});
const sameTables=[[MANUAL_HEADERS,manual('Same Name',PAN_A,'0003'),manual('Same Name',PAN_B,'0003')]];
const both=await call({tables:sameTables});assert.equal(Array.from(both.body.rows,x=>x.investorId).sort().join(','),'a,b');
const mismatch=await call({tables:[[MANUAL_HEADERS,manual('Blake Test',PAN_A,'0009')]]});assert.equal(mismatch.body.requiresMapping,true);assert.equal(mismatch.body.matches[0].reason,'pan_name_conflict');
const getResult=await get({role:'admin'});assert.equal(getResult.status,200);assert.ok(getResult.body.investors.every(x=>Object.keys(x).sort().join(',')==='id,name'));
console.log('PASS actual Financial Core upload API + service on mock storage/Firestore: PAN-only private server matching, Manual and Fundbazaar preview-confirm, wrong selection and unauthorized blocked, archive, duplicate prevention, daily date history, separate same-name identities, stale KYC preview rejected, GET directory privacy.');
// A financially consistent tenfold error must warn, not change supplied values.
const dubious=manual('Alex Test',PAN_A,'0500');
dubious[8]=100000;dubious[9]=21900;dubious[10]=100000/21900;dubious[11]=2241;dubious[12]=dubious[10]*dubious[11];
const dubiousTables=[[MANUAL_HEADERS,dubious]];
const previousCount=docs.size,previousArchiveCount=archives.size;
const warn=await call({tables:dubiousTables});
assert.equal(warn.status,200);assert.equal(warn.body.validation.warningCount,1);
assert.equal(warn.body.validation.warnings[0].code,'possible_decimal_scale_error');
assert.equal(warn.body.rows[0].value,10232.88);
assert.equal(docs.size,previousCount);assert.equal(archives.size,previousArchiveCount);
const refused=await call({tables:dubiousTables,mapping,confirm:true,previewId:warn.body.previewId});
assert.equal(refused.status,400);assert.match(refused.body.error,/Review the financial warnings/);
assert.equal(docs.size,previousCount);assert.equal(archives.size,previousArchiveCount);
const saved=await call({tables:dubiousTables,mapping,confirm:true,previewId:warn.body.previewId,acknowledgeWarnings:true});
assert.equal(saved.status,200);assert.equal(saved.body.rows[0].value,10232.88);
assert.equal(docs.get('uploads/'+saved.body.operationId).validationReview.warningCount,1);
assert.equal(docs.get('auditLogs/'+saved.body.operationId).validationReview.codes[0],'possible_decimal_scale_error');
assert.equal((await call({tables:dubiousTables,mapping})).body.duplicate,true);
const badRow=[...dubious];badRow[5]='0600';badRow[12]=123;
const invalid=await call({tables:[[MANUAL_HEADERS,badRow]],confirm:true,mapping,acknowledgeWarnings:true,previewId:'invalid'});
assert.equal(invalid.status,400);assert.equal(invalid.body.validation.errorCount,1);
assert.equal(archives.size,previousArchiveCount+1);
const laterTables=[[MANUAL_HEADERS,manual('Alex Test',PAN_A,'0001',60)]];
const later=await call({tables:laterTables,valuationDate:'2026-12-21'});
// Calendar date is checked in the actual service. If the system is before this
// synthetic next date, use a separate prior holding and a current-day valuation.
let jump=later, jumpTables=laterTables,jumpDay='2026-12-21';
if(later.status!==200){
 const prior=position({investorId:'a',source:'manual',product:'PMS / AIF',name:'QA Strategy',provider:'QA Provider',account:'0700',mode:'Lump Sum',date:'2026-12-19',cost:10000,units:100,nav:110,value:11000});
 docs.set('investments/'+prior.id,{...prior,openingDate:prior.date});
 jumpTables=[[MANUAL_HEADERS,manual('Alex Test',PAN_A,'0700',60)]];
 jumpDay='2026-12-20';jump=await call({tables:jumpTables,valuationDate:jumpDay});
}
assert.equal(jump.status,200);assert.ok(jump.body.validation.warnings.some(x=>x.code==='large_recent_valuation_change'));
const reviewBlocked=await call({tables:jumpTables,valuationDate:jumpDay,mapping,confirm:true,previewId:jump.body.previewId});
assert.equal(reviewBlocked.status,400);
const accepted=await call({tables:jumpTables,valuationDate:jumpDay,mapping,confirm:true,previewId:jump.body.previewId,acknowledgeWarnings:true});
assert.equal(accepted.status,200);assert.equal(accepted.body.rows[0].value,6000);
const changed=manual('Alex Test',PAN_A,'0001',112);changed[8]=20000;changed[10]=200;changed[12]=22400;
// Use the effective date of the same holding after the optional later update.
// Otherwise a valid older-valuation rejection masks the capital-change assertion.
const capital=await call({tables:[[MANUAL_HEADERS,changed]],valuationDate:later.status===200?jumpDay:'2026-12-20'});
assert.equal(capital.status,400);assert.match(capital.body.error,/confirmed transaction/);
console.log('PASS FC1493 API: mathematical errors blocked, suspicious valid rows require exact warning acknowledgement, no write/archive before review, values preserved, warning review audited, short-term valuation anomaly protected, transaction safeguards retained.');

// FC14961 readonly suggestions: actual route/service hashes and date safety.
const datedHeader=[...MANUAL_HEADERS,'Actual Valuation Date'];
const suggestedDay='2026-12-18',selectedDay='2026-12-19';
const suggestedTables=[[datedHeader,[...manual('Alex Test',PAN_A,'FC14961-DATE'),suggestedDay]]];
const dateBefore=docs.size,dateArchives=archives.size;
const autoDate=await call({tables:suggestedTables,valuationDate:selectedDay,suggestValuationDate:true});
assert.equal(autoDate.status,200);assert.equal(autoDate.body.dateSuggestion.status,'suggested');assert.equal(autoDate.body.dateSuggestion.date,suggestedDay);assert.equal(autoDate.body.rows[0].date,suggestedDay);assert.equal(docs.size,dateBefore);assert.equal(archives.size,dateArchives);
const mismatchedConfirm=await call({tables:suggestedTables,valuationDate:selectedDay,suggestValuationDate:true,mapping,confirm:true,previewId:autoDate.body.previewId});
assert.equal(mismatchedConfirm.status,400);assert.match(mismatchedConfirm.body.error,/preview again/);assert.equal(docs.size,dateBefore);assert.equal(archives.size,dateArchives);
const correctDate=await call({tables:suggestedTables,valuationDate:suggestedDay,mapping,confirm:true,previewId:autoDate.body.previewId,suggestValuationDate:true});
assert.equal(correctDate.status,200);assert.equal(correctDate.body.rows[0].date,suggestedDay);assert.equal(docs.get('uploads/'+correctDate.body.operationId).valuationDate,suggestedDay);assert.equal(archives.size,dateArchives+1);
const dateDuplicate=await call({tables:suggestedTables,valuationDate:selectedDay,suggestValuationDate:true});assert.equal(dateDuplicate.body.duplicate,true);assert.equal(dateDuplicate.body.dateSuggestion.date,suggestedDay);
const overrideTables=[[datedHeader,[...manual('Alex Test',PAN_A,'FC14961-OVERRIDE'),suggestedDay]]];
const override=await call({tables:overrideTables,valuationDate:selectedDay});assert.equal(override.status,200);assert.equal(override.body.rows[0].date,selectedDay);assert.equal(override.body.dateSuggestion,undefined);
const overrideConfirm=await call({tables:overrideTables,valuationDate:selectedDay,confirm:true,mapping,previewId:override.body.previewId});assert.equal(overrideConfirm.status,200);assert.equal(overrideConfirm.body.rows[0].date,selectedDay);
const conflictTables=[[datedHeader,[...manual('Alex Test',PAN_A,'FC14961-CONFLICT-A'),suggestedDay],[...manual('Alex Test',PAN_A,'FC14961-CONFLICT-B'),selectedDay]]];
const conflict=await call({tables:conflictTables,valuationDate:selectedDay,suggestValuationDate:true});assert.equal(conflict.status,200);assert.equal(conflict.body.dateSuggestion.status,'unclear');assert.ok(conflict.body.rows.every(r=>r.date===selectedDay));
const known=await call({tables:[[MANUAL_HEADERS,manual('Alex Test',PAN_A,'FC14961-NONE')]],valuationDate:selectedDay,suggestValuationDate:true});assert.equal(known.body.dateSuggestion.status,'none');assert.equal(known.body.rows[0].date,selectedDay);
const dateMapping=await call({tables:[[datedHeader,[...manual('Unmatched Name','', 'FC14961-MAPPING'),suggestedDay]]],valuationDate:selectedDay,suggestValuationDate:true});assert.equal(dateMapping.body.requiresMapping,true);assert.equal(dateMapping.body.dateSuggestion.date,suggestedDay);
const invalidDateRow=[...manual('Alex Test',PAN_A,'FC14961-INVALID'),suggestedDay];invalidDateRow[12]=123;
const dateError=await call({tables:[[datedHeader,invalidDateRow]],valuationDate:selectedDay,suggestValuationDate:true});assert.equal(dateError.status,400);assert.equal(dateError.body.dateSuggestion.date,suggestedDay);assert.ok(dateError.body.validation.errorCount);
const fundIgnore=await call({source:'fundbazaar',bytes:fundHtml(),valuationDate:selectedDay,suggestValuationDate:true});assert.equal(fundIgnore.body.dateSuggestion,undefined);
const deny=await call({tables:suggestedTables,valuationDate:selectedDay,suggestValuationDate:true,role:'advisor'});assert.equal(deny.status,403);
console.log('PASS FC14961 API: explicit date suggestion, no writes before confirmation, wrong date and stale hash blocked, exact confirmation/duplicate, manual override, none/conflict/mapping/validation failures, Fundbazaar unchanged, admin-only.');

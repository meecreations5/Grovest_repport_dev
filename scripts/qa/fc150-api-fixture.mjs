// Actual monthly route wiring and binary response behavior with scoped service mocks.
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
class AppRequestError extends Error{constructor(m,statusCode){super(m);this.statusCode=statusCode;}}
const bytes=Buffer.from('%PDF-1.7 fixture'),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
let calls=[];
const service={isMonthlyAdmin:a=>a.role==='admin',previewMonthly:async(a,id,month)=>({review:{ready:true},id,month}),closePolicy:async()=>[],generateMonthly:async(a,b)=>{calls.push(b.investorId);if(b.investorId==='bad')throw new AppRequestError('Missing closing valuation',409);return {status:'Draft',reportId:'r'+b.investorId};},approveMonthly:async()=>({status:'Approved'}),publishMonthly:async()=>({status:'Published'}),discardMonthlyDraft:async()=>({status:'Discarded'}),listMonthly:async(a,id)=>[{id}],getMonthly:async(a,id,version,pdf)=>{if(id==='foreign')throw new AppRequestError('Access denied',403);return pdf?{path:'monthly-reports/qa.pdf',sha256}: {status:'draft',report:{id}};}};
const firebase={verifyAppRequest:async r=>({role:r.headers.get('role')||'investor',activeInvestorId:'qa'}),AppRequestError,appRequestErrorStatus:(e,f)=>e.statusCode||f,adminBucket:{file:()=>({download:async()=>[bytes]})}};
const ctx=vm.createContext({Response,URL,Buffer,console:{error(){}}});
const m=new vm.SourceTextModule(fs.readFileSync('src/app/api/financial-core/monthly-reports/route.js','utf8'),{context:ctx});
await m.link(async n=>{const e=n==='node:crypto'?crypto:n.endsWith('firebaseAdmin')?firebase:n.endsWith('reportPdf')?{generateMonthlyReportPdf:async()=>bytes}:service;return new vm.SyntheticModule(Object.keys(e),function(){for(const [k,v] of Object.entries(e))this.setExport(k,v);},{context:ctx});});await m.evaluate();
const {GET,POST}=m.namespace;
const req=(q='',role='investor',body)=>new Request('http://localhost/monthly?'+q,{headers:{role,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
assert.equal((await POST(req('','investor',{action:'publish'}))).status,403);
const r=await POST(req('','admin',{action:'bulk',operation:'generate',items:[{investorId:'a'},{investorId:'bad'},{investorId:'c'}]}));assert.equal(r.status,200);const j=await r.json();assert.equal(j.results[1].error,'Missing closing valuation');assert.deepEqual(calls,['a','bad','c']);
assert.equal((await GET(req('reportId=foreign&pdf=1'))).status,403);
const pdf=await GET(req('reportId=qa&pdf=1'));assert.equal(pdf.status,200);assert.equal(pdf.headers.get('Content-Type'),'application/pdf');assert.equal(Buffer.from(await pdf.arrayBuffer()).compare(bytes),0);assert.match(pdf.headers.get('Cache-Control'),/no-store/);
assert.equal((await GET(req('reportId=qa&draftPdf=1'))).status,403);assert.equal((await GET(req('reportId=qa&draftPdf=1','admin'))).status,200);
assert.equal((await GET(req('list=1'))).status,200);
console.log('PASS actual monthly API: role checks, partial bulk results, scoped PDF, draft PDF admin gate, binary/cache headers and current investor list');

// In-memory proposal API fixture. Covers real route handlers with fake Firestore/Storage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {validateProposalMeta, validateProposalTransition, proposalPublicDTO} from '../../src/lib/crmProposalPolicy.js';
let count=0;
function eq(label,a,b){assert.deepEqual(a,b,label);count++;}
const records=new Map(),files=new Map(),key=(c,id)=>`${c}/${id}`;
const snap=(c,id)=>({id,exists:records.has(key(c,id)),data:()=>records.get(key(c,id))});
const doc=(c,id)=>({id,col:c,async get(){return snap(c,id);},async update(data){const k=key(c,id);records.set(k,{...(records.get(k)||{}),...data});}});
const db={
 collection(c){return {
   doc:id=>doc(c,id),
   where(field,op,value){return {
     limit(n){return {
       async get(){const docs=[...records.keys()].filter(k=>k.startsWith(c+'/'))
         .filter(k=>records.get(k)?.[field]===value).slice(0,n)
         .map(k=>snap(c,k.slice(c.length+1)));
         return {docs,size:docs.length};}
     };}
   };}
 };},
 async runTransaction(fn){const writes=[];const txn={get:async ref=>snap(ref.col,ref.id),create(ref,value){writes.push(['create',ref,value]);},set(ref,value){writes.push(['set',ref,value]);},update(ref,value){writes.push(['update',ref,value]);}};
 const r=await fn(txn);for(const [op,ref,v] of writes){const k=key(ref.col,ref.id);if(op==='create'&&records.has(k))throw Error('Duplicate');records.set(k,{...(op==='create'?{}:records.get(k)||{}),...v});}return r;},
 batch(){const pending=[];return {update(ref,patch){pending.push([ref,patch]);},async commit(){for(const [ref,p] of pending){records.set(key(ref.col,ref.id),{...records.get(key(ref.col,ref.id)),...p});}}};}};
const bucket={file(path){return {async save(bytes){files.set(path,Buffer.from(bytes));},async download(){if(!files.has(path))throw Error('File not present');return [files.get(path)];},async delete(){files.delete(path);}};}};
class AppRequestError extends Error{constructor(message,status=500){super(message);this.statusCode=status;}}
const actorSales={uid:'sales_1',role:'sales',fullName:'Sales Person'},actorAdmin={uid:'admin_1',role:'admin',fullName:'Admin'},actorOutside={uid:'outside',role:'sales',fullName:'Another Team'},actorConsultant={uid:'consultant_1',role:'business_consultant',fullName:'Business Consultant'};
let currentActor=actorSales;
records.set('leads/lead_1',{status:'IN PROPOSAL',salesOwnerUid:'sales_1',consultantAssignedUids:['consultant_1'],sourceConsentConfirmed:true,isDeleted:false});
const policy={validateProposalMeta,validateProposalTransition,proposalPublicDTO};
const fakeAccess={async verifyCrmAction(_request,action){return {actor:currentActor,accessProfile:null};},async auditCrmAccess(){}};
const server={async requireProposalLead(actor,_profile,leadId,{write=false}={}){
  const lead=records.get(key('leads',leadId));if(!lead)throw new AppRequestError('Lead missing',404);
  if(!['admin','super_admin'].includes(actor.role)&&actor.uid!==lead.salesOwnerUid&&!((lead.consultantAssignedUids||[]).includes(actor.uid)))throw new AppRequestError('Scope denied',403);
  if(write&&lead.status==='CONVERTED')throw new AppRequestError('Already converted',409);
  return {lead,ref:doc('leads',leadId),owner:null};},
 assertProposalVisibility(actor,data){if(actor.role==='business_consultant'&&data.createdByUid!==actor.uid)throw new AppRequestError('Only own proposals',403);},
 visibleProposals(actor,docs){return docs.filter(d=>d.data().status!=='uploading').filter(d=>actor.role!=='business_consultant'||d.data().createdByUid===actor.uid).map(d=>proposalPublicDTO(d.id,d.data()));}
};
const entries={
 'node:crypto':{createHash},'firebase-admin/firestore':{FieldValue:{serverTimestamp:()=> 'timestamp'}},
 '@/lib/server/firebaseAdmin':{adminDb:db,adminBucket:bucket,AppRequestError,appRequestErrorStatus:e=>e.statusCode||500},
 '@/lib/server/crmAccessServer':fakeAccess,'@/lib/server/crmProposalServer':server,'@/lib/crmProposalPolicy':policy
};
const ctx=vm.createContext({Buffer,Response,JSON,Promise,Number,String,Array,Object,Math});
const caches=new Map();function dependency(spec){if(caches.has(spec))return caches.get(spec);const fields=entries[spec];if(!fields)throw Error('Missing mock '+spec);
 const mod=new vm.SyntheticModule(Object.keys(fields),function(){Object.entries(fields).forEach(([k,v])=>this.setExport(k,v));},{context:ctx});caches.set(spec,mod);return mod;}
async function load(file){const mod=new vm.SourceTextModule(readFileSync(file,'utf8'),{identifier:file,context:ctx});await mod.link(dependency);await mod.evaluate();return mod.namespace;}
const create=await load('src/app/api/crm/workspace/leads/[leadId]/proposals/route.js');
const change=await load('src/app/api/crm/workspace/proposals/[proposalId]/status/route.js');
const download=await load('src/app/api/crm/workspace/proposals/[proposalId]/file/route.js');
const payload=Buffer.from('%PDF-1.7\nTest proposal PDF payload');
const makeReq=(file=payload,nonce='unique-upload-20261127')=>({headers:{get:()=>null},async formData(){const v={category:'insurance',title:'Term Protection Proposal',note:'Private financial proposal',nonce,file:{name:'proposal.pdf',type:'application/pdf',size:file.length,async arrayBuffer(){return Uint8Array.from(file).buffer;}}};return {get:key=>v[key]};}});
const params={params:Promise.resolve({leadId:'lead_1'})};
let result=await create.POST(makeReq(),params);eq('Upload success',result.status,201);let json=await result.json();eq('Proposal initial draft',json.proposal.status,'draft');let id=json.proposal.id;
eq('Private file uploaded',files.has(`crm-proposals/lead_1/${id}/proposal.pdf`),true);
result=await create.POST(makeReq(),params);eq('Identical retry accepted idempotently',result.status,200);eq('Idempotent duplicate marker',(await result.json()).duplicate,true);
result=await create.POST(makeReq(Buffer.from('%PDF-1.7\nChanged'),'unique-upload-20261127'),params);eq('Nonce reused for another file is rejected',result.status,409);
result=await create.POST(makeReq(Buffer.from('not a PDF'), 'unique-upload-20261128'),params);eq('Fake PDF rejected',result.status,415);
currentActor=actorOutside;result=await create.POST(makeReq(payload,'unique-upload-20261129'),params);eq('Cross-team upload denied',result.status,403);
currentActor=actorSales;result=await create.GET({},{params:Promise.resolve({leadId:'lead_1'})});eq('Sales sees own proposal',(await result.json()).proposals.length,1);
currentActor=actorConsultant;result=await create.GET({},{params:Promise.resolve({leadId:'lead_1'})});eq('Consultant cannot list other employee proposal',(await result.json()).proposals.length,0);
result=await download.GET({},{params:Promise.resolve({proposalId:id})});eq('Consultant cannot download another proposal',result.status,403);
const statusBody=(status,more={})=>({async json(){return {status,...more};}});
result=await change.POST(statusBody('approved'),{params:Promise.resolve({proposalId:id})});eq('Consultant cannot approve another proposal',result.status,403);
currentActor=actorSales;result=await change.POST(statusBody('in_review'),{params:Promise.resolve({proposalId:id})});eq('Sales sends internal review request',result.status,200);
result=await change.POST(statusBody('approved'),{params:Promise.resolve({proposalId:id})});eq('Sales cannot self-approve',result.status,409);
currentActor=actorAdmin;result=await change.POST(statusBody('approved'),{params:Promise.resolve({proposalId:id})});eq('Admin approval accepted',result.status,200);
currentActor=actorSales;result=await change.POST(statusBody('sent',{channel:'Email',reference:'ref'}),{params:Promise.resolve({proposalId:id})});eq('Share without reference blocked',result.status,409);
result=await change.POST(statusBody('sent',{channel:'Email',reference:'COMM-LOG-001',consentConfirmed:true}),{params:Promise.resolve({proposalId:id})});eq('Manual sharing reference accepted',result.status,200);
eq('Sharing does not change lead status',records.get('leads/lead_1').status,'IN PROPOSAL');
result=await change.POST(statusBody('accepted',{reference:'INVESTOR-ACCEPT-0001'}),{params:Promise.resolve({proposalId:id})});eq('Acceptance recorded',result.status,200);
eq('Proposal acceptance still does not convert lead',records.get('leads/lead_1').status,'IN PROPOSAL');
result=await download.GET({},{params:Promise.resolve({proposalId:id})});eq('Authorised download works',result.status,200);
eq('PDF served as attachment',result.headers.get('Content-Disposition')?.includes('attachment'),true);
console.log(`Stage 2E proposal API mocked lifecycle: ${count}/${count} passed (offline)`);

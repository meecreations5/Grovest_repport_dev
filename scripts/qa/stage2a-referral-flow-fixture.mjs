// Mocked transactional Stage 2A referral workflow tests. No live Firebase access.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {canCrmAction} from '../../src/lib/crmAccessPolicy.js';
import {canLinkExistingInvestor} from '../../src/lib/leadOwnership.js';
const records=new Map(); let nextId=0, checks=0;
const makeKey=(c,id)=>`${c}/${id}`;
const ref=(c,id)=>({id,path:makeKey(c,id),collection:c,async get(){const x=records.get(makeKey(c,id));return {id,exists:!!x,data:()=>x};}});
const query=(c,clauses=[])=>({
 where(field,op,value){assert.equal(op,'==');return query(c,[...clauses,[field,value]]);},limit(){return this;},
 async get(){const docs=[...records.entries()].filter(([key,data])=>key.startsWith(`${c}/`)&&clauses.every(([field,value])=>data[field]===value)).map(([key,data])=>({id:key.split('/')[1],data:()=>data}));return {docs,empty:!docs.length};}
});
const adminDb={collection(c){return {doc(id){return ref(c,id||`generated${++nextId}`);},where(field,op,value){return query(c,[[field,value]]);},...query(c)}},
 async runTransaction(handler){const pending=[];const txn={async get(r){return r.get? r.get():r.get?.();},set(r,value,opts){pending.push(['set',r,value,opts]);},create(r,value){pending.push(['create',r,value]);},update(r,value){pending.push(['update',r,value]);}};const result=await handler(txn);for(const [kind,r,value,opts] of pending){const key=r.path;if(kind==='create'&&records.has(key))throw Error('already exists');if(kind==='update'&&!records.has(key))throw Error('missing row');records.set(key,{...(kind==='update'||opts?.merge?records.get(key)||{}:{}),...value});}return result;}
};
class AppRequestError extends Error {constructor(message,statusCode=500){super(message);this.statusCode=statusCode;}}
const consultant={uid:'bc1',role:'business_consultant',status:'active',reportsToUid:'head',fullName:'BC',email:'bc@company.example'};
const head={uid:'head',role:'sales',status:'active',salesEnabled:true,salesDesignation:'head',fullName:'Sales Head',email:'head@company.example'};
const exec={uid:'exec',role:'sales',status:'active',salesEnabled:true,salesDesignation:'executive',reportsToUid:'head',fullName:'Sales Exec'};
const advisor={uid:'adv',role:'advisor',status:'active',salesEnabled:true,salesDesignation:'executive',reportsToUid:'head',fullName:'Authorised Advisor',advisorProfileEnabled:true};
const admin={uid:'admin',role:'admin',status:'active',fullName:'Admin'};
const investor={fullName:'Investor Current',contactNo:'9876543210',email:'investor@company.example',advisorUid:'adv',assignedAdvisorUid:'adv',status:'active',isDeleted:false};
for(const u of [consultant,head,exec,advisor,admin]) records.set(makeKey('users',u.uid),u);
records.set(makeKey('investors','inv1'),investor);
records.set(makeKey('counters','leads'),{value:4});
let actor=consultant;
const server={
 '@/lib/server/firebaseAdmin':{adminDb,AppRequestError,appRequestErrorStatus:error=>error.statusCode||500},
 '@/lib/server/crmAccessServer':{verifyCrmAction:async(_req,action)=>{if(!canCrmAction(actor,action))throw new AppRequestError('Denied',403);return {actor,accessProfile:null};},auditCrmAccess:async(_who,detail,txn)=>{txn.set(ref('activityLogs',`audit${++nextId}`),{action:detail.action});}},
 '@/lib/server/crmWorkspaceServer':{readSalesOwner:async id=>records.get(makeKey('users',id))||null,
 authorisedOwnerForTeam:async(who,uid)=>{const u=records.get(makeKey('users',uid));if(!u||u.status!=='active'||u.salesEnabled!==true)throw new AppRequestError('No owner',400);if(who.role!=='admin'&&uid!==who.uid&&u.reportsToUid!==who.uid)throw new AppRequestError('Other team',403);return u;},
 listByField:async(c,field,value,{limit})=>({items:[...records.entries()].filter(([key,data])=>key.startsWith(`${c}/`)&&data[field]===value).slice(0,limit).map(([key,data])=>({id:key.split('/')[1],...data})),nextCursor:null}),parsePaging:req=>({limit:30,cursor:'',searchParams:new URL(req.url).searchParams})},
 '@/lib/crmAccessPolicy':{referralStatusDTO: x=>({id:x.id,status:x.status,linkedLeadId:x.linkedLeadId,serviceType:x.serviceType}),referralReviewDTO:x=>({id:x.id,status:x.status,fullName:x.fullName,contactNo:x.contactNo})},
 '@/lib/constants/lead':{SERVICE_TYPES:['Insurance Planning','MF/SIP'],BUSINESS_NATURES:['cross_sell','upsell','new_requirement']},
 '@/lib/leadOwnership':{canLinkExistingInvestor},
 'firebase-admin/firestore':{FieldValue:{serverTimestamp:()=> 'timestamp'},Timestamp:{now:()=> 'timestamp'}}
};
function eq(label,actual,expected){assert.deepEqual(actual,expected,label);checks++;}
async function load(path){const ctx=vm.createContext({Response,URL,Date,Math,String,Number,Boolean,Object,Array,Map,Set,Promise,console,process:{env:{}}});const m=new vm.SourceTextModule(readFileSync(path,'utf8'),{identifier:path,context:ctx});await m.link(async s=>{if(!server[s])throw new Error('Missing mock '+s);return new vm.SyntheticModule(Object.keys(server[s]),function(){Object.entries(server[s]).forEach(([k,v])=>this.setExport(k,v));},{context:ctx});});await m.evaluate();return m.namespace;}
const refs=await load('src/app/api/crm/workspace/referrals/route.js');
const decide=await load('src/app/api/crm/workspace/referrals/[referralId]/decide/route.js');
const result=async response=>({status:response.status,data:await response.json()});
const req=(payload,url='https://staging.local/api/crm/workspace/referrals')=>({url,async json(){return payload;}});
const good={fullName:'Prospect Example',contactNo:'9876543210',email:'example@company.example',leadType:'new_prospect',serviceType:'Insurance Planning',businessNature:'new_requirement',notes:'Client consented to a discovery call',communicationConsent:true,nonce:'safe-request-001122'};
let response=await result(await refs.POST(req({...good,communicationConsent:false})));
eq('Consent needed for consultant submission',response.status,400);
response=await result(await refs.POST(req(good)));
eq('Consultant referral persisted successfully',response.status,200);
eq('Consultant referral first submission is not duplicate',response.data.duplicate,false);
const refId=response.data.id;
response=await result(await refs.POST(req(good)));
eq('Identical retry does not create duplicate referral',response.data.duplicate,true);
response=await result(await refs.GET({url:'https://staging.local/api/crm/workspace/referrals?limit=30'}));
eq('Consultant receipt hides private contact',Object.prototype.hasOwnProperty.call(response.data.referrals[0],'contactNo'),false);
actor=head;
response=await result(await decide.POST(req({decision:'accept',reason:'Reviewed consent and requirement',salesOwnerUid:'exec',relationshipAdvisorUid:'adv'},'https://staging.local'),{params:Promise.resolve({referralId:refId})}));
eq('Sales-only Head can convert new prospect referral to lead without advisor access',response.status,200);
const leadId=response.data.leadId;const lead=records.get(makeKey('leads',leadId));
eq('New lead Sales Owner is Executive',lead.salesOwnerUid,'exec');
eq('Independent Relationship Advisor assigned',lead.relationshipAdvisorUid,'adv');
eq('Referral introducer attribution immutable on lead',lead.introducedByUid,'bc1');
eq('New prospect lead has no investor linkage',lead.linkedInvestorId,'');
eq('New lead is not marked converted without verification',lead.status,'NEW');
eq('Lead count increments exactly once',records.get(makeKey('counters','leads')).value,5);
response=await result(await decide.POST(req({decision:'accept',reason:'Reviewed consent and requirement',salesOwnerUid:'exec',relationshipAdvisorUid:'adv'},'https://staging.local'),{params:Promise.resolve({referralId:refId})}));
eq('Retry of accepted referral uses same lead',response.data.leadId,leadId);
eq('Accepted referral retry reports already processed',response.data.alreadyProcessed,true);
eq('Lead counter unchanged after retry',records.get(makeKey('counters','leads')).value,5);
records.set(makeKey('consultantReferrals','existing_ref'),{id:'existing_ref',fullName:'Investor Current',contactNo:'9876543210',leadType:'existing_investor',serviceType:'Insurance Planning',businessNature:'cross_sell',status:'pending',assignedHeadUid:'head',introducedByUid:'bc1',introducedByName:'BC',communicationConsent:true});
response=await result(await decide.POST(req({decision:'accept',reason:'Need to validate investor linkage',salesOwnerUid:'exec',linkedInvestorId:'inv1'},'https://staging.local'),{params:Promise.resolve({referralId:'existing_ref'})}));
eq('Sales-only Head cannot link existing investor directly',response.status,403);
actor=admin;
response=await result(await decide.POST(req({decision:'accept',reason:'Identity and coverage validated',salesOwnerUid:'exec',linkedInvestorId:'inv1'},'https://staging.local'),{params:Promise.resolve({referralId:'existing_ref'})}));
eq('Admin can verify and accept existing-investor lead',response.status,200);
const investorLead=records.get(makeKey('leads',response.data.leadId));
eq('Existing lead stays attached to same Investor ID',investorLead.linkedInvestorId,'inv1');
eq('Original investor Advisor retained',investorLead.relationshipAdvisorUid,'adv');
eq('Existing-investor lead remains unconverted until business verified',investorLead.fulfilmentStatus,'not_started');
console.log(`GrowVest Stage 2A referral and assignment transactions: ${checks}/${checks} mocked workflow checks passed`);

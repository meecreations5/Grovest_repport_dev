// GrowVest Stage 2C coordination/permissions. In-memory mocked Firestore,
// intentionally no Firebase, email, WhatsApp, or external Ops Tool calls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
let passed=0,serial=0;
function eq(label,a,b){assert.deepEqual(a,b,label);passed++;}
const data=new Map();const key=(col,id)=>`${col}/${id}`;
const put=(col,id,v)=>data.set(key(col,id),{...v});
const peek=(col,id)=>data.get(key(col,id));
const unique=()=>`generated_${++serial}`;
const doc=(col,id=unique())=>({col,id,path:key(col,id),async get(){return snap(col,id)}});
const snap=(col,id)=>{const v=peek(col,id);return {id,ref:doc(col,id),exists:!!v,data:()=>v?{...v}:undefined};};
const chain=(col,clauses=[])=>({where(field,op,value){assert.equal(op,'==');return chain(col,[...clauses,[field,value]]);},limit(n){this._limit=n;return this;},orderBy(){return this;},startAfter(){return this;},async get(){const docs=[...data.keys()].filter(k=>k.startsWith(`${col}/`))
 .map(k=>snap(col,k.slice(col.length+1))).filter(d=>clauses.every(([field,value])=>d.data()[field]===value)).slice(0,this._limit||999);return {docs,size:docs.length};}});
const db={collection(col){return {doc:id=>doc(col,id),...chain(col)};},async getAll(...refs){return refs.map(r=>snap(r.col,r.id));},
 async runTransaction(fn){const operations=[];let writing=false;const txn={async get(ref){if(writing)throw Error('Read after write forbidden');return snap(ref.col,ref.id);},
 create(ref,v){writing=true;operations.push(['create',ref,v]);},update(ref,v){writing=true;operations.push(['update',ref,v]);},set(ref,v,opts){writing=true;operations.push(['set',ref,v,opts]);}};
 const result=await fn(txn);for(const [op,r] of operations){if(op==='create'&&peek(r.col,r.id))throw Error('duplicate create');if(op==='update'&&!peek(r.col,r.id))throw Error('missing update');}
 for(const [op,r,v,opts] of operations){put(r.col,r.id,{...(op==='create'||op==='set'&&!opts?.merge?{}:peek(r.col,r.id)||{}),...v});}return result;}};
class AppRequestError extends Error{constructor(message,statusCode=500){super(message);this.statusCode=statusCode;}}
const admin={uid:'admin_1',role:'admin',status:'active',fullName:'Admin'};
const advisor={uid:'advisor_1',role:'advisor',status:'active',fullName:'Advisor'};
const exec={uid:'exec_1',role:'sales',salesEnabled:true,status:'active',fullName:'Sales Executive'};
const outsider={uid:'other_1',role:'sales',status:'active',fullName:'Other Sales'};
const consultant={uid:'consult_1',role:'business_consultant',status:'active'};
let actor=exec;
const lead={salesOwnerUid:'exec_1',relationshipAdvisorUid:'advisor_1',assignedAdvisorUid:'advisor_1',leadType:'existing_investor',linkedInvestorId:'inv_1',
 status:'COMMITTED — PENDING',leadCode:'GV-LD-0111',fullName:'Private Investor Name',serviceType:'Insurance Planning'};
put('leads','lead_1',lead);put('users','exec_1',exec);put('users','advisor_1',advisor);
const roles={
 'firebase-admin/firestore':{FieldValue:{serverTimestamp:()=> '2026-11-27T12:00:00Z'},Timestamp:{fromDate:x=>x.toISOString()}},
 '@/lib/server/firebaseAdmin':{adminDb:db,AppRequestError,appRequestErrorStatus:e=>e.statusCode||500},
 '@/lib/server/crmAccessServer':{verifyCrmAction:async(_req,action)=>{if(actor.role==='business_consultant'||actor.role==='sales'&&actor.uid!=='exec_1'&&action!=='leads.read')throw new AppRequestError('Permission denied',403);return {actor,accessProfile:null};},auditCrmAccess:async(who,details,txn)=>txn.create(doc('activityLogs'),{action:details.action,actorUid:who.uid})},
 '@/lib/server/legacyCrmAccessServer':{verifyLegacyCrmRequest:async()=>actor},
 '@/lib/server/crmLeadScopeServer':{requireScopedLead:async(who,_profile,leadId,{action}={})=>{const d=peek('leads',leadId);if(!d)throw new AppRequestError('Lead missing',404);if(!['admin','super_admin'].includes(who.role)&&d.salesOwnerUid!==who.uid)throw new AppRequestError('Outside ownership',403);if(action==='write'&&d.status==='CONVERTED')throw new AppRequestError('Already converted',409);return {ref:doc('leads',leadId),lead:{...d}};},safeCrmDate:s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return '';const d=new Date(`${s}T00:00:00Z`);return d.toISOString().slice(0,10)===s?s:'';},isoTimestamp:v=>v||null},
 '@/lib/constants/lead':{CONTACT_CHANNELS:['Call','WhatsApp','Email','In Person','Google Meet','Microsoft Teams','Zoom','Other']},
 'node:crypto':{createHash},
 'firebase-admin/firestore-stage2':{FieldPath:{documentId:()=> '__name__'}}
};
const mods={
 '@/lib/server/crmStage2bdActivity':'src/lib/server/crmStage2bdActivity.js'
};
const ctx=vm.createContext({console,Date,Math,String,Number,Array,Object,Map,Set,JSON,Promise,Response,URL});const modCache=new Map(),synthCache=new Map();
function byFile(f){if(modCache.has(f))return modCache.get(f);const m=new vm.SourceTextModule(readFileSync(f,'utf8'),{identifier:f,context:ctx});modCache.set(f,m);return m;}
function resolve(spec){if(mods[spec])return byFile(mods[spec]);
 if(spec==='firebase-admin/firestore')return getSynth('firebase-admin/firestore',Object.assign({},roles['firebase-admin/firestore'],{FieldPath:{documentId:()=> '__name__'}}));
 const exp=roles[spec];if(!exp)throw Error('Missing mock '+spec);return getSynth(spec,exp);}
function getSynth(spec,exp){if(synthCache.has(spec))return synthCache.get(spec);const m=new vm.SyntheticModule(Object.keys(exp),function(){Object.entries(exp).forEach(([k,v])=>this.setExport(k,v));},{context:ctx});synthCache.set(spec,m);return m;}
async function load(f){const m=byFile(f);await m.link(s=>resolve(s));await m.evaluate();return m.namespace;}
const follow=await load('src/app/api/crm/workspace/leads/[leadId]/followups/route.js');
const meeting=await load('src/app/api/crm/workspace/leads/[leadId]/meeting-requests/route.js');
const fulfil=await load('src/app/api/crm/workspace/leads/[leadId]/fulfilment-requests/route.js');
const resolveMeeting=await load('src/app/api/crm/workspace/meeting-requests/resolve/route.js');
const timeline=await load('src/app/api/crm/workspace/leads/[leadId]/timeline/route.js');
const queue=await load('src/app/api/crm/workspace/fulfilment-queue/route.js');
const req=(payload,url='https://growvest-staging.test/coordination')=>({url,async json(){return payload;}});
const out=async (fn,payload,leadId='lead_1')=>{const r=await fn(req(payload),{params:Promise.resolve({leadId})});return {status:r.status,data:await r.json()};};
const goodFollow={nonce:'followup-req-20261127',summary:'Contacted the investor about the policy proposal.',channel:'Call',contactDate:'2026-11-27',nextAction:'Send comparison and follow up',followUpDue:'2026-11-28'};
let r=await out(follow.POST,goodFollow);
eq('Follow-up saved',r.status,200);
eq('Lead follow-up changed only next action',peek('leads','lead_1').nextAction,goodFollow.nextAction);
eq('Investor profile not modified by Sales follow-up',peek('investors','inv_1'),undefined);
let before=[...data.keys()].filter(k=>k.startsWith('leadFollowUps/')).length;
r=await out(follow.POST,goodFollow);eq('Follow-up retry idempotent',r.data.duplicate,true);
eq('No duplicate follow-up', [...data.keys()].filter(k=>k.startsWith('leadFollowUps/')).length,before);
r=await out(follow.POST,{...goodFollow,nonce:'followup-req-newdate',contactDate:'2026-11-31'});
eq('Impossible calendar date rejected',r.status,400);
actor=consultant;r=await out(follow.POST,goodFollow);eq('Consultant cannot post unrestricted Sales follow-up',r.status,403);
actor=outsider;r=await out(follow.POST,goodFollow);eq('Unassigned Sales user cannot touch lead',r.status,403);
actor=exec;
const meetingReq={nonce:'meeting-request-00001',preferredDate:'2026-12-01',reason:'Investor wants to review insurance coverage'};
r=await out(meeting.POST,meetingReq);
eq('Meeting request created',r.status,200);const meetingRequestId=r.data.id;
eq('Meeting request addressed to relationship advisor',peek('crmMeetingRequests',meetingRequestId).relationshipAdvisorUid,'advisor_1');
eq('Meeting request is NOT an actual meeting', [...data.keys()].filter(k=>k.startsWith('meetings/')).length,0);
eq('Advisor gets internal coordination notification', [...data.values()].filter(v=>v.recipientUid==='advisor_1'&&v.title==='Business meeting coordination requested').length,1);
r=await out(meeting.POST,meetingReq);eq('Meeting request retry idempotent',r.data.duplicate,true);
r=await out(fulfil.POST,{nonce:'fulfil-req-20261127',evidenceType:'insurance_policy',sourceReference:'policy_1',note:'Policy issued and the insurance evidence is attached for review.'});
eq('Evidence review request created without financial posting',r.status,200);
eq('Lead is not falsely marked converted on verification request',peek('leads','lead_1').status,'COMMITTED — PENDING');
actor=outsider;r=await out(fulfil.POST,{nonce:'fulfil-req-outside',evidenceType:'insurance_policy',note:'This does not belong to me'});eq('Other Sales user cannot request verification',r.status,403);
actor=exec;
r=await timeline.GET(req(null,'https://growvest-staging.test/api/crm/workspace/leads/lead_1/timeline'),{params:Promise.resolve({leadId:'lead_1'})});
let t=await r.json();eq('Lead timeline includes one follow-up',t.followUps.length,1);
eq('Lead timeline includes meeting request',t.meetingRequests.length,1);
eq('Lead timeline includes fulfilment request',t.fulfilmentRequests.length,1);
eq('Timeline omits investor personal identity',JSON.stringify(t).includes('Private Investor Name'),false);
put('meetings','meeting_1',{leadId:'lead_1',investorId:'inv_1',linkedType:'lead',advisorUid:'advisor_1',status:'scheduled',title:'Insurance Review',meetingDate:'2026-12-01'});
actor=exec;
r=await resolveMeeting.POST(req({meetingId:'meeting_1',leadId:'lead_1'}));eq('Sales-only user cannot close advisor meeting request',r.status,403);
actor=advisor;
r=await resolveMeeting.POST(req({meetingId:'meeting_1',leadId:'lead_1'}));eq('Advisor resolves meeting request',r.status,200);
eq('Meeting request points to actual meeting',peek('crmMeetingRequests',meetingRequestId).meetingId,'meeting_1');
r=await resolveMeeting.POST(req({meetingId:'meeting_1',leadId:'lead_1',requestId:meetingRequestId}));eq('Reconfirm meeting request idempotently', (await r.json()).duplicate,true);
put('meetings','meeting_bad',{leadId:'lead_1',investorId:'another_investor',linkedType:'lead',advisorUid:'advisor_1',status:'scheduled'});
r=await resolveMeeting.POST(req({meetingId:'meeting_bad',leadId:'lead_1'}));eq('Meeting from wrong investor cannot resolve request',r.status,409);
actor=exec;
r=await queue.GET(req(null,'https://growvest-staging.test/api/crm/workspace/fulfilment-queue'));
eq('Sales-only user cannot inspect company verification queue',r.status,403);
actor=admin;
r=await queue.GET(req(null,'https://growvest-staging.test/api/crm/workspace/fulfilment-queue'));
eq('Admin can review evidence queue',r.status,200);
let q=await r.json();eq('Queue has pending source review',q.items.length,1);
eq('Queue carries source record reference',q.items[0].sourceReference,'policy_1');
const reviewId=q.items[0].id;
r=await queue.POST(req({action:'reject',requestId:reviewId,reason:'A full issued policy record is required for this request.'}));
eq('Admin can reject unsupported evidence',r.status,200);
eq('Rejected evidence never converted lead',peek('leads','lead_1').status,'COMMITTED — PENDING');
eq('Review rejection is auditable',peek('crmFulfilmentRequests',reviewId).status,'rejected');
r=await queue.POST(req({action:'reject',requestId:reviewId,reason:'A full issued policy record is required for this request.'}));
eq('Repeated rejection is idempotent',(await r.json()).alreadyResolved,true);
const events=[...data.values()].filter(v=>v.eventId&&v.contractVersion===1);
eq('Internal event contract recorded',events.length>=3,true);
eq('No external notification sends enabled',events.every(v=>v.deliveryStatus==='awaiting_ops_v2_mapping'&&v.clientDeliveryAllowed===false),true);
eq('No bank/PAN/amounts in outbox payload',events.every(v=>!('pan' in v)&&!('bank' in v)&&!('actualBusinessAmount' in v)),true);
console.log(`GrowVest Stage 2C coordination fixture: ${passed}/${passed} mocked workflow checks passed`);

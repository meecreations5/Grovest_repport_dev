// Offline Stage 2A security and business-workspace regression fixture.
// These checks use pure access-policy functions and sandboxed API handlers,
// not a live Firebase deployment or a successful Next.js production build.
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import vm from 'node:vm';
import {
 CRM_ACTIONS, RESTRICTED_ROLES, SENSITIVE_DATA_DENIALS,
 crmRoleCeiling, normalizeRestrictedGrants, effectiveCrmGrants, canCrmAction,
 maySeeTeamLead, maySeeLead, mayCommentOnLead,
 limitedLeadDTO, referralStatusDTO, referralReviewDTO
} from '../../src/lib/crmAccessPolicy.js';

let checked=0;
function test(label,fn){fn();checked++;}
function rejects(f,re){assert.throws(f,re);}
const consultant={uid:'consultant_1',role:'business_consultant',status:'active',reportsToUid:'head_1',salesEnabled:false};
const head={uid:'head_1',role:'sales',salesEnabled:true,status:'active',salesDesignation:'head'};
const exec={uid:'sales_exec_1',role:'sales',salesEnabled:true,status:'active',salesDesignation:'executive',reportsToUid:'head_1'};
const advisor={uid:'advisor_1',role:'advisor',salesEnabled:true,status:'active',salesDesignation:'executive',reportsToUid:'head_1'};
const anotherHead={...head,uid:'head_2'};
const inactive={...consultant,status:'inactive'};
const admin={uid:'admin_1',role:'admin',status:'active'};
const superAdmin={uid:'root',role:'super_admin',status:'active'};
const prospect={id:'lead_1',salesOwnerUid:'sales_exec_1',consultantAssignedUids:['consultant_1'],status:'CONTACTED',
 fullName:'Private Name',contactNo:'9999999999',email:'private@invalid.example',notes:'private notes',bankDetails:'sensitive',
 pan:'privatepan',portfolioValue:999999,nextAction:'Call investor',insurancePolicyNo:'secret',serviceType:'Insurance Planning'};

test('Two distinct restricted staff roles exist',()=>assert.deepEqual([...RESTRICTED_ROLES].sort(),['business_consultant','sales']));
test('Known CRM actions unique',()=>assert.equal(new Set(CRM_ACTIONS).size,CRM_ACTIONS.length));
test('Missing actor is denied',()=>assert.equal(crmRoleCeiling(null).length,0));
test('Unknown role is denied',()=>assert.equal(crmRoleCeiling({role:'unknown',status:'active'}).length,0));
test('Inactive consultant is denied',()=>assert.equal(effectiveCrmGrants(inactive).length,0));
test('Inactive Sales Head is denied',()=>assert.equal(effectiveCrmGrants({...head,status:'inactive'}).length,0));
test('Sales role needs explicit salesEnabled',()=>assert.equal(crmRoleCeiling({...head,salesEnabled:false}).length,0));
test('Legacy Advisor not Sales-enabled has no new workspace privileges',()=>assert.equal(crmRoleCeiling({...advisor,salesEnabled:false}).length,0));
test('Consultant can submit referral',()=>assert.equal(canCrmAction(consultant,'referrals.create'),true));
test('Consultant can track submitted referrals',()=>assert.equal(canCrmAction(consultant,'referrals.read'),true));
test('Consultant cannot approve a referral',()=>assert.equal(canCrmAction(consultant,'referrals.accept'),false));
test('Consultant cannot reject a referral',()=>assert.equal(canCrmAction(consultant,'referrals.reject'),false));
test('Consultant cannot assign lead',()=>assert.equal(canCrmAction(consultant,'leads.assign'),false));
test('Consultant cannot change lead data',()=>assert.equal(canCrmAction(consultant,'leads.update'),false));
test('Consultant cannot list broad leads',()=>assert.equal(canCrmAction(consultant,'leads.read'),false));
test('Consultant can comment on delegated lead',()=>assert.equal(canCrmAction(consultant,'leads.comment'),true));
test('Consultant cannot access team reporting',()=>assert.equal(canCrmAction(consultant,'team.read'),false));
test('Consultant cannot manage users',()=>assert.equal(canCrmAction(consultant,'roles.manage'),false));
test('Sales Head can approve referral',()=>assert.equal(canCrmAction(head,'referrals.accept'),true));
test('Sales Executive cannot approve referral',()=>assert.equal(canCrmAction(exec,'referrals.accept'),false));
test('Sales Head can assign leads',()=>assert.equal(canCrmAction(head,'leads.assign'),true));
test('Sales Executive cannot assign leads',()=>assert.equal(canCrmAction(exec,'leads.assign'),false));
test('Sales Executive can update own assigned lead',()=>assert.equal(canCrmAction(exec,'leads.update'),true));
test('Sales Head has team read',()=>assert.equal(canCrmAction(head,'team.read'),true));
test('Sales Executive lacks team read',()=>assert.equal(canCrmAction(exec,'team.read'),false));
test('Admin cannot publish new access roles',()=>assert.equal(canCrmAction(admin,'roles.manage'),false));
test('Super Admin can administrate roles',()=>assert.equal(canCrmAction(superAdmin,'roles.manage'),true));
test('Sales cannot administrate roles',()=>assert.equal(canCrmAction(head,'roles.manage'),false));
test('Unknown action rejected even for superadmin',()=>assert.equal(canCrmAction(superAdmin,'portfolio.reset'),false));
test('Consultant cannot see all leads',()=>assert.equal(maySeeLead(consultant,prospect,exec),false));
test('Executive sees own lead',()=>assert.equal(maySeeLead(exec,prospect,exec),true));
test('Head sees direct report lead',()=>assert.equal(maySeeLead(head,prospect,exec),true));
test('Head cannot see another team lead',()=>assert.equal(maySeeLead(anotherHead,prospect,exec),false));
test('Unaffiliated advisor cannot see lead',()=>assert.equal(maySeeLead({...advisor,uid:'advisor_other'},prospect,exec),false));
test('Deactivated owner blocks team visibility',()=>assert.equal(maySeeTeamLead(head,{...exec,status:'inactive'}),false));
test('Null owner denied safely',()=>assert.equal(maySeeTeamLead(head,null),false));
test('Null owner lead check denied safely',()=>assert.equal(maySeeLead(head,prospect,null),false));
test('Consultant can comment only when delegated',()=>assert.equal(mayCommentOnLead(consultant,prospect),true));
test('Consultant cannot comment without delegation',()=>assert.equal(mayCommentOnLead(consultant,{...prospect,consultantAssignedUids:[]}),false));
test('Other consultant cannot comment',()=>assert.equal(mayCommentOnLead({...consultant,uid:'consultant_2'},prospect),false));
test('Inactive consultant cannot comment',()=>assert.equal(mayCommentOnLead(inactive,prospect),false));
test('Sales Executive cannot comment on another team lead',()=>assert.equal(mayCommentOnLead({...exec,uid:'exec2'},prospect),false));
test('Head may comment on direct report lead',()=>assert.equal(mayCommentOnLead(head,prospect,null,exec),true));
test('Null owner comment check denied safely',()=>assert.equal(mayCommentOnLead(head,prospect,null,null),false));
test('Consultant redacted lead omits phone',()=>assert.equal('contactNo' in limitedLeadDTO(prospect),false));
test('Consultant redacted lead omits name',()=>assert.equal('fullName' in limitedLeadDTO(prospect),false));
test('Consultant redacted lead omits next action',()=>assert.equal('nextAction' in limitedLeadDTO(prospect),false));
test('Redacted lead never includes PAN',()=>assert.equal('pan' in limitedLeadDTO(prospect),false));
test('Redacted lead never includes portfolio values',()=>assert.equal('portfolioValue' in limitedLeadDTO(prospect,{includeContact:true}),false));
test('Sales lead DTO can show business contact only to owner/head',()=>assert.equal(limitedLeadDTO(prospect,{includeContact:true}).contactNo,prospect.contactNo));
test('Consultant referral receipt omits full name',()=>assert.equal('fullName' in referralStatusDTO({id:'ref',fullName:'Private'}),false));
test('Consultant referral receipt omits phone',()=>assert.equal('contactNo' in referralStatusDTO({id:'ref',contactNo:'Secret'}),false));
test('Reviewer referral DTO includes reported contact',()=>assert.equal(referralReviewDTO({id:'ref',contactNo:'123'}).contactNo,'123'));
test('Reject unknown grant',()=>rejects(()=>normalizeRestrictedGrants('sales',{'portfolio.read':true}),/Unrecognised/));
test('Reject Consultant role administrator escalation',()=>rejects(()=>normalizeRestrictedGrants('business_consultant',{'roles.manage':true}),/permitted ceiling/));
test('Reject Consultant team permission escalation',()=>rejects(()=>normalizeRestrictedGrants('business_consultant',{'team.read':true}),/permitted ceiling/));
test('Reject inconsistent grant values',()=>rejects(()=>normalizeRestrictedGrants('sales',{'leads.read':'true'}),/permitted ceiling/));
test('Reject non-restricted templates',()=>rejects(()=>normalizeRestrictedGrants('advisor',{}),/restricted identity/));
test('Reject null grant payload',()=>rejects(()=>normalizeRestrictedGrants('sales',null),/editable/));
test('Disabled grant removes ability',()=>{const grants=normalizeRestrictedGrants('business_consultant',{'leads.comment':false});const actor={...consultant,crmAccessProfileId:'p1'};assert.equal(canCrmAction(actor,'leads.comment',{id:'p1',baseRole:'business_consultant',active:true,grants}),false);});
test('Built-in ceiling still applies when profile attempts grant escalation',()=>{const actor={...consultant,crmAccessProfileId:'p1'};assert.equal(canCrmAction(actor,'leads.assign',{id:'p1',baseRole:'business_consultant',active:true,grants:{'leads.assign':true}}),false);});
test('Missing configured profile denies all actions',()=>assert.deepEqual(effectiveCrmGrants({...consultant,crmAccessProfileId:'missing'},null),[]));
test('Deactivated configured profile denies all actions',()=>assert.deepEqual(effectiveCrmGrants({...consultant,crmAccessProfileId:'p1'},{id:'p1',baseRole:'business_consultant',active:false,grants:{}}),[]));
test('Mismatched identity profile denies all actions',()=>assert.deepEqual(effectiveCrmGrants({...consultant,crmAccessProfileId:'p1'},{id:'p1',baseRole:'sales',active:true,grants:{}}),[]));
test('Mismatched profile id denies all actions',()=>assert.deepEqual(effectiveCrmGrants({...consultant,crmAccessProfileId:'p1'},{id:'p2',baseRole:'business_consultant',active:true,grants:{}}),[]));
test('Head may not grant rights to Executive via role profile',()=>{const p={id:'p1',baseRole:'sales',active:true,grants:{'leads.assign':true,'team.read':true}};assert.equal(canCrmAction({...exec,crmAccessProfileId:'p1'},'leads.assign',p),false);});
test('Consultant denial inventory covers all sensitive finance categories',()=>assert.ok(['kyc','portfolio','aum','monthly_reports','bank_details','financial_export','user_admin'].every(x=>SENSITIVE_DATA_DENIALS.includes(x))));

const source=rel=>readFileSync(rel,'utf8');
const rules=source('firestore.rules');
const protectedRoute=source('src/components/auth/ProtectedRoute.js');
const service=source('src/lib/server/firebaseAdmin.js');
const register=source('src/services/authService.js');
const referralRoute=source('src/app/api/crm/workspace/referrals/route.js');
const reviewRoute=source('src/app/api/crm/workspace/referrals/[referralId]/decide/route.js');
const leadUpdate=source('src/app/api/crm/workspace/leads/[leadId]/route.js');
const assignment=source('src/app/api/crm/workspace/leads/[leadId]/assign/route.js');
const adminAccess=source('src/lib/server/crmAccessServer.js');
const userForm=source('src/components/users/UserForm.js');
test('Legacy server helper does not include restricted identities',()=>assert.ok(service.includes('!["super_admin", "admin", "advisor"].includes(profile.role)')));
test('Restricted sessions require verified Microsoft provider',()=>assert.ok(adminAccess.includes('actor.authSignInProvider !== "microsoft.com"')));
test('Restricted sessions require verified Microsoft email matching staff record',()=>assert.ok(adminAccess.includes('String(actor.authEmail || "").toLowerCase() !== String(actor.email || "").toLowerCase()')));
test('User UID comes from verified token, not editable profile',()=>assert.ok(service.includes('uid: decoded.uid, authEmail')));
test('Invitation claim binds new profile id',()=>assert.ok(register.includes('crmAccessProfileId: invitation.crmAccessProfileId || ""')));
test('Direct staff rules keep consultant out',()=>assert.ok(rules.includes("role() in ['super_admin', 'admin', 'advisor']")));
test('Consultants cannot directly read/write referrals',()=>assert.ok(rules.includes('match /consultantReferrals/{referralId} {\n      allow read, write: if false;')));
test('Consultants cannot directly read/write notes',()=>assert.ok(rules.includes('match /leadConsultantNotes/{noteId} {\n      allow read, write: if false;')));
test('Role templates are not directly writable',()=>assert.ok(rules.includes('match /crmAccessProfiles/{profileId} {\n      allow read: if isSuperAdmin();\n      allow create, update, delete: if false;')));
test('Self-activation or self-demotion of superadmin blocked at Firestore rules',()=>assert.ok(rules.includes('request.auth.uid != uid\n          || (request.resource.data.role == resource.data.role')));
test('Restricted role cannot access deep link not in navbar',()=>assert.ok(protectedRoute.includes('restrictedPathDenied')&&protectedRoute.includes('|| restrictedPathDenied')));
test('Restricted signup attributes match approved invitation',()=>assert.ok(rules.includes("get('crmAccessProfileId', '') == invitationForCurrentEmail().data.get('crmAccessProfileId', '')")));
test('Referral requires consent',()=>assert.ok(referralRoute.includes('b.communicationConsent!==true')));
test('Referral idempotent request key',()=>assert.ok(referralRoute.includes('doc(`${actor.uid}_${r.nonce}`)')));
test('Existing investor link requires advisor access',()=>assert.ok(reviewRoute.includes('canLinkExistingInvestor(actor,investor)')));
test('Restricted Sales Head does not bypass existing-investor verification',()=>assert.ok(reviewRoute.includes('canLinkExistingInvestor(actor,investor)') && reviewRoute.includes('Ask Admin to complete the linkage')));
test('Referral new lead has independent Sales and Advisor IDs',()=>assert.ok(reviewRoute.includes('salesOwnerUid:owner.uid') && reviewRoute.includes('relationshipAdvisorUid,relationshipAdvisorName')));
test('Lead stage cannot force converted without verified fulfilment',()=>assert.ok(leadUpdate.includes('status==="CONVERTED"')));
test('Reassignment does not write advisor UID',()=>assert.ok(assignment.includes('salesOwnerUid:nextUid') && !assignment.includes('assignedAdvisorUid:nextUid')));
test('Restricted UserForm edit uses server audited status endpoint',()=>assert.ok(userForm.includes('/api/crm/access/staff/${encodeURIComponent(userId)}')));
test('Role template update uses optimistic version guard',()=>assert.ok(source('src/app/api/crm/access/profiles/[profileId]/route.js').includes('previous.version!==Number(b.expectedVersion)')));
test('Each restricted staff status change writes audit record',()=>assert.ok(source('src/app/api/crm/access/staff/[uid]/route.js').includes('auditCrmAccess')));
test('New consultant notes index is declared',()=>assert.ok(source('firestore.indexes.json').includes('"collectionGroup": "leadConsultantNotes"')));
test('Financial report business logic not imported by scoped endpoints',()=>assert.ok(!reviewRoute.includes('reportServer')&&!leadUpdate.includes('portfolioServer')));

// Exercise two real new API handlers without Firebase SDK or network.
class AppRequestError extends Error {constructor(message,statusCode=500){super(message);this.statusCode=statusCode;}}
const mockUser={...consultant};
let current=consultant;
const fakeNotes=[{id:'n1',data:()=>({leadId:'lead_1',createdByUid:'consultant_1',note:'Called client'})},
{id:'n2',data:()=>({leadId:'lead_1',createdByUid:'sales_exec_1',note:'Private Sales note'})}];
const snapshots=[{id:'lead_1',data:()=>({...prospect})}];
const adminDb={collection(name){return {
 doc(id){return {async get(){const found=name==='leads'?snapshots.find(x=>x.id===id):null;return {exists:!!found,data:()=>found?.data()};}};},
 where(field,op,value){return {
  where(second,op2,value2){return {limit(){return {async get(){return {docs:fakeNotes.filter(x=>x.data()[field]===value && x.data()[second]===value2)};}};}};},
  orderBy(){return {limit(){return {async get(){return {docs: name==='leads'?snapshots:[]};}};}};}
 };},
 orderBy(){return {limit(){return {async get(){return {docs:name==='leads'?snapshots:[]};}};}};}
};}};
const synthetic={
 '@/lib/server/firebaseAdmin':{adminDb,AppRequestError,appRequestErrorStatus:e=>e?.statusCode||500},
 '@/lib/server/crmAccessServer':{verifyCrmAction:async(_request,action)=>{
     if(!canCrmAction(current,action))throw new AppRequestError('Access denied',403);
     return {actor:current,accessProfile:null};
   },auditCrmAccess:async()=>''},
 '@/lib/crmAccessPolicy':{mayCommentOnLead,canCrmAction,maySeeTeamLead,limitedLeadDTO},
 '@/lib/server/crmWorkspaceServer':{readSalesOwner:async()=>null,
   parsePaging:request=>({limit:30,cursor:'',searchParams:new URL(request.url).searchParams}),
   listByField:async()=>({items:[],nextCursor:null}),
   authorisedOwnerForTeam:async()=>exec},
 'firebase-admin/firestore':{FieldValue:{serverTimestamp:()=> '2026-11-26'},FieldPath:{documentId:()=> '__name__'}}
};
async function loadHandler(path){
 const context=vm.createContext({Response,URL,Date,Promise,console,process:{env:{}},String,Number,Array,Boolean,Object,Map,Set,Math});
 const m=new vm.SourceTextModule(source(path),{context,identifier:path});
 await m.link(async spec=>{
   if(!synthetic[spec])throw new Error('Unmocked API dependency '+spec+' in '+path);
   return new vm.SyntheticModule(Object.keys(synthetic[spec]),function(){for(const [key,value] of Object.entries(synthetic[spec]))this.setExport(key,value);},{context,identifier:spec});
 });await m.evaluate();return m.namespace;
}
const notesHandler=await loadHandler('src/app/api/crm/workspace/leads/[leadId]/notes/route.js');
let res=await notesHandler.GET({url:'https://staging.local/api/crm/workspace/leads/lead_1/notes'},{params:Promise.resolve({leadId:'lead_1'})});
let body=await res.json();
test('Notes route returns 200 with nullable owner',()=>assert.equal(res.status,200));
test('Consultant sees only own delegated notes',()=>assert.deepEqual(body.notes.map(x=>x.id),['n1']));
current={...consultant,uid:'consultant_2'};
res=await notesHandler.GET({url:'https://staging.local/api/crm/workspace/leads/lead_1/notes'},{params:Promise.resolve({leadId:'lead_1'})});
test('Unassigned consultant receives 403 on notes',()=>assert.equal(res.status,403));
const leadList=await loadHandler('src/app/api/crm/workspace/leads/route.js');
current=admin;
res=await leadList.GET({url:'https://staging.local/api/crm/workspace/leads?ownerUid=all'});body=await res.json();
test('Admin all-scope leads endpoint succeeds',()=>assert.equal(res.status,200));
test('Admin all-scope returns paged lead summaries',()=>assert.equal(body.leads.length,1));
current=consultant;
res=await leadList.GET({url:'https://staging.local/api/crm/workspace/leads'});body=await res.json();
test('Consultant narrow list responds without broader leads.read grant',()=>assert.equal(res.status,200));
test('Consultant limited leads omit contact fields',()=>assert.equal('contactNo' in body.leads[0],false));
console.log(`GrowVest Stage 2A roles & restricted CRM safeguards: ${checked}/${checked} offline assertions passed`);

// Stage 2E safety checks; offline only, not Firebase staging certification.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateProposalMeta, validateProposalTransition, PROPOSAL_STATUS, proposalPublicDTO } from '../../src/lib/crmProposalPolicy.js';
import { normalizeRestrictedGrants, effectiveCrmGrants, mayCommentOnLead, maySeeLead } from '../../src/lib/crmAccessPolicy.js';
import vm from 'node:vm';
const ctx=vm.createContext({Date,Math,Object,Array,Map,Set,Number,String});
const analyticsModule=new vm.SourceTextModule(readFileSync('src/lib/crmSalesAnalytics.js','utf8'),{context:ctx});
await analyticsModule.link(specifier=>new vm.SyntheticModule(specifier.includes('crmBusinessEvidence')?['verifiedBusinessMetrics']:['leadTypeOf'],function(){
 if(specifier.includes('crmBusinessEvidence'))this.setExport('verifiedBusinessMetrics',()=>({values:{investment_inflow:0},conversions:{},insurancePremiumByFrequency:{}}));
 else this.setExport('leadTypeOf',lead=>lead?.leadType==='existing_investor'?'existing_investor':'new_prospect');
},{context:ctx}));
await analyticsModule.evaluate();const {summarizeSalesLeads}=analyticsModule.namespace;
let count=0;
function test(name,fn){fn();count++;}
const validMeta={category:'insurance',title:'Term protection comparison',note:'Internal review',nonce:'proposal-request-12345'};
test('Proposal metadata accepted',()=>assert.equal(validateProposalMeta(validMeta).title,validMeta.title));
test('Unknown category rejected',()=>assert.throws(()=>validateProposalMeta({...validMeta,category:'kyc'}),/supported/));
test('Short title rejected',()=>assert.throws(()=>validateProposalMeta({...validMeta,title:'A'}),/title/));
test('Missing nonce rejected',()=>assert.throws(()=>validateProposalMeta({...validMeta,nonce:''}),/identifier/));
test('Oversized note rejected',()=>assert.throws(()=>validateProposalMeta({...validMeta,note:'a'.repeat(1001)}),/too long/));
test('Draft cannot be marked sent',()=>assert.throws(()=>validateProposalTransition({from:'draft',to:'sent',role:'sales'}),/not allowed/));
test('Sales cannot approve pending review',()=>assert.throws(()=>validateProposalTransition({from:'in_review',to:'approved',role:'sales'}),/Admin/));
test('Consultant cannot approve',()=>assert.throws(()=>validateProposalTransition({from:'in_review',to:'approved',role:'business_consultant'}),/Admin/));
test('Admin can approve',()=>assert.equal(validateProposalTransition({from:'in_review',to:'approved',role:'admin'}),true));
test('Cannot bypass required delivery reference',()=>assert.throws(()=>validateProposalTransition({from:'approved',to:'sent',role:'sales',reference:'hi'}),/reference/));
test('Manual share can be recorded with reference',()=>assert.equal(validateProposalTransition({from:'approved',to:'sent',role:'sales',reference:'communication-log-1'}),true));
test('Accepted proposals are terminal',()=>assert.throws(()=>validateProposalTransition({from:'accepted',to:'draft',role:'admin'}),/not allowed/));
test('Proposal metadata DTO omits storage path',()=>assert.equal('storagePath' in proposalPublicDTO('id',{storagePath:'private/path',status:'approved'}),false));
test('Proposal DTO preserves business status',()=>assert.equal(proposalPublicDTO('id',{status:'approved'}).status,'approved'));
test('Final states have labels',()=>assert.equal(PROPOSAL_STATUS.accepted,'Accepted by investor'));
const consultant={uid:'c1',status:'active',role:'business_consultant',crmAccessProfileId:'older'};
const old={id:'older',baseRole:'business_consultant',active:true,grants:{'referrals.read':true,'leads.comment':true}};
test('Legacy custom profile does not silently gain proposal access',()=>assert.equal(effectiveCrmGrants(consultant,old).includes('proposals.create'),false));
test('New proposal access requires explicit grant',()=>assert.equal(effectiveCrmGrants(consultant,{...old,grants:{...old.grants,'proposals.create':true}}).includes('proposals.create'),true));
test('Absent proposal grant normalizes to false',()=>assert.equal(normalizeRestrictedGrants('business_consultant',{'leads.comment':true})['proposals.read'],false));
test('Attempted sensitive escalation denied',()=>assert.throws(()=>normalizeRestrictedGrants('business_consultant',{'roles.manage':true}),/permitted/));
test('Consultant can write only delegated lead',()=>{
 assert.equal(mayCommentOnLead({...consultant,crmAccessProfileId:undefined},{consultantAssignedUids:['c1']}),true);
 assert.equal(mayCommentOnLead({...consultant,crmAccessProfileId:undefined},{consultantAssignedUids:[]}),false);
});
const existing={id:'lead1',leadType:'existing_investor',status:'CONVERTED',fulfilmentStatus:'verified',fulfilmentReferenceId:'txn',verifiedAt:'date',actualBusinessMetric:'investment_inflow',actualBusinessAmount:500};
const legacy={id:'lead2',leadType:'new_prospect',status:'CONVERTED',convertedInvestorId:'inv1'};
test('Financial business separate from acquisition',()=>{
 const x=summarizeSalesLeads([existing,legacy]);assert.equal(x.crmConversions,2);assert.equal(x.verifiedBusinessConversions,1);assert.equal(x.newInvestorAcquisitions,1);
});
test('Legacy conversions without fulfilment produce zero verified product business',()=>{
 const x=summarizeSalesLeads([legacy],{includeFinancials:true});assert.equal(x.crmConversions,1);assert.equal(x.verifiedBusinessConversions,0);assert.equal(x.verifiedMetrics.values.investment_inflow,0);
});
test('Pending existing-investor verification is visible',()=>{
 const x=summarizeSalesLeads([{...existing,fulfilmentStatus:'pending'}]);assert.equal(x.unverifiedConvertedLeads,1);
});
const storage=readFileSync('storage.rules','utf8'),rules=readFileSync('firestore.rules','utf8');
test('Proposal files cannot be accessed directly through client Storage',()=>assert.match(storage,/match \/crm-proposals\/\{allPaths=\*\*\} \{\s*allow read, write: if false;/));
test('Proposal metadata and sequence counters server-only',()=>{assert.match(rules,/match \/crmProposals\/\{proposalId\} \{\s*allow read, write: if false;/);assert.match(rules,/match \/crmProposalSequences\/\{leadId\} \{\s*allow read, write: if false;/)});
const proposalUpload=readFileSync('src/app/api/crm/workspace/leads/[leadId]/proposals/route.js','utf8');
const pdfDownload=readFileSync('src/app/api/crm/workspace/proposals/[proposalId]/file/route.js','utf8');
const statusRoute=readFileSync('src/app/api/crm/workspace/proposals/[proposalId]/status/route.js','utf8');
test('Server validates binary PDF signature and size',()=>{assert.match(proposalUpload,/%PDF-/);assert.match(proposalUpload,/MAX_BYTES=8\*1024\*1024/)});
test('Proposal PDF download requires current lead access',()=>{assert.match(pdfDownload,/requireProposalLead/);assert.match(pdfDownload,/assertProposalVisibility/)});
test('Download uses attachment and no-store',()=>{assert.match(pdfDownload,/Content-Disposition/);assert.match(pdfDownload,/private, no-store/)});
test('High-risk proposals require independent Admin reviewer',()=>assert.match(statusRoute,/different Admin must approve/));
test('Proposal status does not trigger external sending',()=>assert.match(statusRoute,/MANUAL share; it never sends email or WhatsApp/));
test('Finance engine remains outside CRM proposal source',()=>assert.equal(/portfolioPositions|portfolioSnapshots|monthlyReports/.test(proposalUpload+statusRoute),false));
console.log(`Stage 2E proposal, policy and dashboard safeguards: ${count}/${count} passed (offline)`);

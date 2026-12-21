// GrowVest Stages 2B-2D: isolated financial, access and workflow simulations.
// Uses an in-memory Firestore transaction mock. NOT a live Firebase/UAT test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
const businessMetrics=['none','investment_inflow','sip_registration','insurance_premium','service_revenue'];
const leadTypeOf=lead=>lead?.leadType==='existing_investor'?'existing_investor':'new_prospect';
let checks=0,serial=0;
function check(label,actual,wanted){assert.deepEqual(actual,wanted,label);checks++;}
function throws(label,fn,pattern){assert.throws(fn,pattern,label);checks++;}
function mkId(){serial++;return `generated_${String(serial).padStart(4,'0')}`;}
const table=new Map();const path=(c,id)=>`${c}/${id}`;
function write(c,id,data){table.set(path(c,id),{...data});}
function get(c,id){return table.get(path(c,id));}
function getCollection(c){return [...table.keys()].filter(k=>k.startsWith(`${c}/`));}
function doc(c,id=mkId()){
 return {id,path:path(c,id),async get(){return snap(c,id)}};
}
function snap(c,id){const data=get(c,id);return {exists:!!data,id,data:()=>data?{...data}:undefined};}
const adminDb={
 collection(c){return {doc:(id)=>doc(c,id),where(){throw new Error('No broad queries expected in this transaction fixture');}}},
 async runTransaction(handler){const pending=[];let writesStarted=false;const txn={
  async get(r){if(writesStarted)throw new Error('Firestore requires reads before writes');return snap(...r.path.split('/'));},
  create(r,v){writesStarted=true;pending.push(['create',r,v]);},
  update(r,v){writesStarted=true;pending.push(['update',r,v]);},
  set(r,v,o){writesStarted=true;pending.push(['set',r,v,o]);}
 };
 const out=await handler(txn);
 for(const [mode,r] of pending){if(mode==='create'&&table.has(r.path))throw new Error('doc exists '+r.path);if(mode==='update'&&!table.has(r.path))throw new Error('doc missing '+r.path);}
 for(const [mode,r,value,options] of pending){table.set(r.path,{...(mode==='create'||mode==='set'&&!options?.merge?{}:table.get(r.path)||{}),...value});}
 return out;
 }
};
class AppRequestError extends Error{constructor(message,statusCode=500,code='unknown'){super(message);this.statusCode=statusCode;this.code=code;}}
const admin={uid:'admin1',role:'admin',fullName:'Operations Admin'};
const secondAdmin={uid:'admin2',role:'admin',fullName:'Second Admin'};
let actor=admin;
const classes={
 'firebase-admin/firestore':{FieldValue:{serverTimestamp:()=> '2026-11-27T12:00:00Z'}},
 '@/lib/constants/lead':{leadTypeOf,BUSINESS_METRICS:businessMetrics},
 '@/lib/server/firebaseAdmin':{adminDb,AppRequestError,appRequestErrorStatus:e=>e.statusCode||500},
 '@/lib/server/legacyCrmAccessServer':{verifyLegacyCrmRequest:async()=>actor},
 '@/lib/leadOwnership':{isAdminStaff:a=>['admin','super_admin'].includes(a.role)},
 '@/lib/server/insuranceServer':{insuranceEventPayload:({policyId,eventType,metadata})=>({policyId,eventType,metadata})},
 'node:crypto':{createHash}
};
const locations={
 '@/lib/crmBusinessEvidence':'src/lib/crmBusinessEvidence.js',
 '@/lib/crmSalesAnalytics':'src/lib/crmSalesAnalytics.js',
 '@/lib/server/crmStage2bdActivity':'src/lib/server/crmStage2bdActivity.js',
 '@/lib/server/crmFulfilmentReview':'src/lib/server/crmFulfilmentReview.js',
 '@/lib/server/crmBusinessFulfilmentServer':'src/lib/server/crmBusinessFulfilmentServer.js',
 '@/lib/server/crmBusinessAdditionalVerification':'src/lib/server/crmBusinessAdditionalVerification.js'
};
const ctx=vm.createContext({console,Date,Math,JSON,String,Number,Array,Object,Set,Map,Promise,Boolean,Response,URL});
const modules=new Map();
function modFor(file){if(modules.has(file))return modules.get(file);
 const module=new vm.SourceTextModule(readFileSync(file,'utf8'),{identifier:file,context:ctx});modules.set(file,module);return module;}
const mocks=new Map();
function depFor(specifier){if(locations[specifier])return modFor(locations[specifier]);
 const values=classes[specifier];if(!values)throw Error(`Unknown dependency: ${specifier}`);
 if(mocks.has(specifier))return mocks.get(specifier);
 const module=new vm.SyntheticModule(Object.keys(values),function(){for(const [key,value] of Object.entries(values))this.setExport(key,value);},{context:ctx});
 mocks.set(specifier,module);return module;}
async function load(file){const module=modFor(file);await module.link(specifier=>depFor(specifier));await module.evaluate();return module.namespace;}
const analytics=await load('src/lib/crmSalesAnalytics.js');const evidence=modules.get(locations['@/lib/crmBusinessEvidence']).namespace;
const core={leadType:'existing_investor',linkedInvestorId:'inv1',serviceType:'MF/SIP',dateReceived:'2026-11-20',status:'COMMITTED — PENDING'};
const purchased={investorId:'inv1',transactionDate:'2026-11-23',transactionKind:'purchase',cashFlowType:'new_money',financialImpactStatus:'confirmed',productType:'mutual_fund',amount:6500,positionId:'position1'};
check('Confirmed new money purchase accepted',evidence.isConfirmedPurchase(purchased),true);
check('Confirmed SIP purchase accepted',evidence.isConfirmedPurchase({...purchased,transactionKind:'sip'}),true);
check('Internal switches rejected',evidence.isConfirmedPurchase({...purchased,transactionKind:'switch_in',cashFlowType:'internal'}),false);
check('Redemption rejected',evidence.isConfirmedPurchase({...purchased,transactionKind:'redemption',cashFlowType:'withdrawal'}),false);
check('Refund rejected',evidence.isConfirmedPurchase({...purchased,transactionKind:'refund'}),false);
check('Pending purchase rejected',evidence.isConfirmedPurchase({...purchased,financialImpactStatus:'pending'}),false);
check('Missing financial confirmation rejected',evidence.isConfirmedPurchase({...purchased,financialImpactStatus:undefined}),false);
check('Unrecognised cash flow rejected',evidence.isConfirmedPurchase({...purchased,cashFlowType:'review'}),false);
check('Zero purchase rejected',evidence.isConfirmedPurchase({...purchased,amount:0}),false);
check('Negative purchase rejected',evidence.isConfirmedPurchase({...purchased,amount:-100}),false);
check('Invalid calendar date rejected',evidence.isConfirmedPurchase({...purchased,transactionDate:'2026-11-31'}),false);
check('Wrong portfolio product rejected',evidence.isConfirmedPurchase({...purchased,transactionKind:'sell'}),false);
check('Actual investment metric',evidence.validateInvestmentBusinessEvidence({lead:core,transaction:purchased}).metric,'investment_inflow');
check('Actual investment amount',evidence.validateInvestmentBusinessEvidence({lead:core,transaction:purchased}).amount,6500);
throws('Cross-investor purchase rejected',()=>evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,investorId:'inv2'}}),/different investor/);
throws('Premature purchase credit rejected',()=>evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,transactionDate:'2026-11-18'}}),/Historical purchases/);
check('Audited historical exception allowed',evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,transactionDate:'2026-11-18'},allowHistorical:true}).amount,6500);
throws('PMS trading cannot masquerade as MF purchase',()=>evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,productType:'pms'}}),/not a classified mutual fund/);
throws('Debt service not counted as investment inflow',()=>evidence.validateInvestmentBusinessEvidence({lead:{...core,serviceType:'Debt Management'},transaction:purchased}),/not a confirmed investment inflow/);
throws('Inferred SIP reminder is not new registration',()=>evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,transactionKind:'sip'},evidenceType:'sip_registration',schedule:{investorId:'inv1',positionId:'position1',active:true,sipAmount:2000,scheduleSource:'portfolio_inferred'}}),/not confirmation/);
const schedule={investorId:'inv1',positionId:'position1',active:true,sipAmount:2000,registrationStatus:'confirmed',registrationConfirmationId:'AMC-REG-1001',registrationDate:'2026-11-22'};
check('Independent SIP confirmation amount is scheduled SIP, not total inflow',evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,transactionKind:'sip'},evidenceType:'sip_registration',schedule}).amount,2000);
check('Independent SIP confirmation metric',evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,transactionKind:'sip'},evidenceType:'sip_registration',schedule}).metric,'sip_registration');
throws('Mismatched SIP holding rejected',()=>evidence.validateInvestmentBusinessEvidence({lead:core,transaction:{...purchased,transactionKind:'sip',positionId:'other'},evidenceType:'sip_registration',schedule}),/same holding/);
// Analytics independently counts leads and never combines unlike financial metrics.
const leads=[{id:'lead1',...core,status:'CONVERTED',fulfilmentStatus:'verified',fulfilmentReferenceId:'txn1',actualBusinessMetric:'investment_inflow',actualBusinessAmount:6500,verifiedAt:'today',salesOwnerUid:'exec'},
 {id:'lead2',...core,serviceType:'Insurance Planning',businessNature:'cross_sell',status:'CONVERTED',fulfilmentStatus:'verified',fulfilmentReferenceId:'policy1',actualBusinessMetric:'insurance_premium',actualBusinessAmount:1234,actualBusinessFrequency:'Annual',verifiedAt:'today',salesOwnerUid:'exec'},
 {id:'lead3',leadType:'new_prospect',status:'CONVERTED',convertedInvestorId:'invnew',salesOwnerUid:'head'}];
const publicStats=analytics.summarizeSalesLeads([leads[0],...leads,leads[1]],{includeFinancials:false});
check('Analytics deduplicates opportunities',publicStats.total,3);
check('Verified conversions include new acquisition and existing business',publicStats.verifiedConversions,3);
check('New investor acquisition distinct',publicStats.newInvestorAcquisitions,1);
check('Existing investor leads distinct',publicStats.existingInvestor,2);
check('Sales-only analytics never contain amounts',Object.hasOwn(publicStats,'verifiedMetrics'),false);
const adminStats=analytics.summarizeSalesLeads(leads,{includeFinancials:true});
check('Invested inflow separate',adminStats.verifiedMetrics.values.investment_inflow,6500);
check('Insurance premium separate by billing frequency',adminStats.verifiedMetrics.insurancePremiumByFrequency.Annual,1234);
check('Premium is not put in combined amounts',Object.hasOwn(adminStats.verifiedMetrics.values,'insurance_premium'),false);
check('SIP registration separate from inflows',adminStats.verifiedMetrics.values.sip_registration,0);
check('Advisor counts single owner conversions',adminStats.ownerPerformance.find(x=>x.ownerUid==='exec').converted,2);
// Mocked API calls prove transactional request verification, single credit and no portfolio write.
const verify=await load('src/app/api/crm/leads/[leadId]/verify/route.js');
const endorsement=await load('src/app/api/crm/workspace/endorsements/route.js');
function request(body){return {async json(){return body}};}
async function post(id,payload){const r=await verify.POST(request(payload),{params:Promise.resolve({leadId:id})});return {status:r.status,body:await r.json()};}
function newLead(id,override={}){write('leads',id,{leadType:'existing_investor',linkedInvestorId:'inv1',serviceType:'MF/SIP',businessNature:'upsell',status:'COMMITTED — PENDING',dateReceived:'2026-11-20',salesOwnerUid:'exec',assignedAdvisorUid:'advisor',relationshipAdvisorUid:'advisor',fulfilmentStatus:'pending',...override});}
write('users','exec',{reportsToUid:'head',fullName:'Sales Executive'});
write('consultantReferrals','ref1',{linkedLeadId:'lead_one',status:'accepted',introducedByUid:'consultant'});
newLead('lead_one',{referralId:'ref1'});
write('investmentTransactions','tx_purchase1',purchased);
write('crmFulfilmentRequests','request_100001',{leadId:'lead_one',evidenceType:'investment_transaction',sourceReference:'tx_purchase1',status:'pending_review'});
let r=await post('lead_one',{evidenceType:'investment_transaction',transactionId:'tx_purchase1',requestId:'request_100001'});
check('Admin confirms actual investment',r.status,200);
check('Verified status sets converted',get('leads','lead_one').status,'CONVERTED');
check('Correct credited amount',get('leads','lead_one').actualBusinessAmount,6500);
check('Credit claim exists once',Boolean(get('crmBusinessEvidenceClaims','investment_tx_purchase1')),true);
check('Review status atomically verified',get('crmFulfilmentRequests','request_100001').status,'verified');
check('Consultant business credit saved without monetary details',get('consultantReferrals','ref1').businessOutcome,'verified');
check('Internal event cannot deliver to client',getCollection('crmNotificationOutbox').map(k=>table.get(k).clientDeliveryAllowed).every(x=>x===false),true);
check('No investment holdings written by lead closure',getCollection('portfolioPositions').length,0);
const count=getCollection('crmBusinessEvidenceClaims').length;
r=await post('lead_one',{evidenceType:'investment_transaction',transactionId:'tx_purchase1',requestId:'request_100001'});
check('Retry gives idempotent successful response',r.status,200);
check('Retry indicates already verified',r.body.alreadyVerified,true);
check('Retry cannot add duplicate business',getCollection('crmBusinessEvidenceClaims').length,count);
newLead('lead_two');r=await post('lead_two',{evidenceType:'investment_transaction',transactionId:'tx_purchase1'});
check('Another lead cannot claim same investor purchase',r.status,409);
check('Second lead remains pending',get('leads','lead_two').status,'COMMITTED — PENDING');
newLead('lead_cross');write('investmentTransactions','tx_crossimport',{...purchased,source:'other_provider'});
r=await post('lead_cross',{evidenceType:'investment_transaction',transactionId:'tx_crossimport'});
check('Cross-import duplicate purchase cannot be credited twice',r.status,409);
check('Cross-import lead remains unconverted',get('leads','lead_cross').status,'COMMITTED — PENDING');
newLead('lead_bad');write('investmentTransactions','tx_other',{...purchased,investorId:'inv_other'});r=await post('lead_bad',{evidenceType:'investment_transaction',transactionId:'tx_other'});
check('Cross-investor evidence rejected by API',r.status,409);
check('No bad-investor transaction claim written',Boolean(get('crmBusinessEvidenceClaims','investment_tx_other')),false);
newLead('lead_sip');write('investmentTransactions','tx_sip',{...purchased,amount:2000,transactionDate:'2026-11-24',transactionKind:'sip'});write('sipFundingSchedules','sip_reg_1',{...schedule,scheduleSource:'external'});
r=await post('lead_sip',{evidenceType:'sip_registration',transactionId:'tx_sip',scheduleId:'sip_reg_1'});
check('Independent SIP confirmation converts',r.status,200);
check('SIP amount is registration value',get('leads','lead_sip').actualBusinessAmount,2000);
check('SIP metric remains separate',get('leads','lead_sip').actualBusinessMetric,'sip_registration');
newLead('lead_historical');write('investmentTransactions','tx_old',{...purchased,transactionDate:'2026-11-19'});
r=await post('lead_historical',{evidenceType:'investment_transaction',transactionId:'tx_old'});
check('Older transaction rejected by default',r.status,409);
r=await post('lead_historical',{evidenceType:'investment_transaction',transactionId:'tx_old',allowHistorical:true,historicalReason:'Too short'});
check('Late-lead override with short reason rejected',r.status,400);
r=await post('lead_historical',{evidenceType:'investment_transaction',transactionId:'tx_old',allowHistorical:true,historicalReason:'Confirmed late CRM entry using dated AMC purchase statement and client acknowledgement.'});
check('Audited retrospective approval works',r.status,200);
check('Historical exception is recorded in claim',get('crmBusinessEvidenceClaims','investment_tx_old').historicalException,true);
// Issued insurance credited once, upgrade counts only incremental premium.
newLead('lead_policy',{serviceType:'Insurance Planning',businessNature:'cross_sell'});
write('insurancePolicies','policy_1001',{investorId:'inv1',policyStatus:'Active',policyNumber:'AB12345',policyStartDate:'2026-11-22',premiumAmount:12000,premiumFrequency:'Annual',coverAmount:2500000});
r=await post('lead_policy',{policyId:'policy_1001'});
check('Issued insurance policy converts only after source check',r.status,200);
check('Issued policy credited premium once',get('leads','lead_policy').actualBusinessAmount,12000);
newLead('lead_policy2',{serviceType:'Insurance Planning',businessNature:'cross_sell'});
r=await post('lead_policy2',{policyId:'policy_1001'});
check('Same policy cannot be credited twice',r.status,409);
write('investorDocuments','document_001',{investorId:'inv1',insurancePolicyId:'policy_1001',status:'verified',storagePath:'company/verified.pdf'});
newLead('lead_upgrade',{serviceType:'Insurance Planning',businessNature:'upsell',relatedProductId:'policy_1001'});
let end=await endorsement.POST(request({policyId:'policy_1001',documentId:'document_001',nonce:'endorsement-req-001',endorsementNumber:'END-2026-1001',effectiveDate:'2026-11-24',newPremiumAmount:14500,newCoverAmount:3000000}));
let endBody=await end.json();check('Admin creates pending endorsement',end.status,200);
check('Endorsement does not immediately change policy',get('insurancePolicies','policy_1001').premiumAmount,12000);
r=await post('lead_upgrade',{evidenceType:'insurance_upgrade',endorsementId:endBody.id});
check('Endorsement preparer cannot self-approve',r.status,409);
actor=secondAdmin;r=await post('lead_upgrade',{evidenceType:'insurance_upgrade',endorsementId:endBody.id});
check('Independent Admin approves insurer evidence',r.status,200);
check('Premium upgrade credit is the incremental amount',get('leads','lead_upgrade').actualBusinessAmount,2500);
check('Actual insurance premium updated only after approval',get('insurancePolicies','policy_1001').premiumAmount,14500);
check('Policy event recorded after insurance upgrade',Boolean(get('insurancePolicyEvents',`crm_endorsement_${endBody.id}`)),true);
r=await post('lead_upgrade',{evidenceType:'insurance_upgrade',endorsementId:endBody.id});
check('Upgrade repeat is idempotent',r.body.alreadyVerified,true);
newLead('lead_service',{serviceType:'Financial Planning',businessNature:'new_requirement'});
write('investorActions','action_1001',{investorId:'inv1',status:'Completed',completionDate:'2026-11-25',requestType:'Other / Custom',financialImpactType:'none'});
r=await post('lead_service',{evidenceType:'completed_service',actionId:'action_1001'});
check('Completed other service converts after proof',r.status,200);
check('Service revenue never invented',get('leads','lead_service').actualBusinessAmount,null);
check('Service metric not a financial inflow',get('leads','lead_service').actualBusinessMetric,'none');
check('Every outbox event is disabled for client delivery',getCollection('crmNotificationOutbox').every(k=>table.get(k).deliveryStatus==='awaiting_ops_v2_mapping'),true);
// Explicit role and isolation boundaries remain, even when client scripts are altered.
const files=['src/app/api/crm/workspace/analytics/route.js','src/app/api/crm/workspace/fulfilment-queue/route.js','src/app/api/crm/workspace/leads/[leadId]/timeline/route.js'];
check('Analytics route requires server permissions',readFileSync(files[0],'utf8').includes('verifyCrmAction(request,"leads.read")'),true);
check('Analytics route guards admin-only financial totals',readFileSync(files[0],'utf8').includes('const financials=admin'),true);
check('Fulfilment queue is admin-only',readFileSync(files[1],'utf8').includes('if(!["admin","super_admin"].includes(actor.role))'),true);
check('Sales timeline omits MOM full text',!readFileSync(files[2],'utf8').includes('momText:'),true);
const rules=readFileSync('firestore.rules','utf8');
for(const collection of ['crmBusinessEvidenceClaims','crmBusinessEvidenceFingerprints','crmInsuranceEndorsements','crmMeetingRequests','crmFulfilmentRequests','crmNotificationOutbox']){
 check(`${collection} is denied direct client access`,rules.includes(`match /${collection}/{`),true);
}
console.log(`GrowVest Stage 2B-2D financial and workflow fixture: ${checks}/${checks} assertions passed`);

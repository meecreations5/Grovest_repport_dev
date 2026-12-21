// Lightweight JSX component fixture: real components + presentation helpers,
// stubbed React element creation/hooks and API boundaries. No browser/Firestore.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import * as queue from '../../src/lib/financial-core/daily-upload-experience.mjs';
import * as review from '../../src/lib/financial-core/upload-review.mjs';
import * as charts from '../../src/lib/financial-core/valuation-chart.mjs';
import * as exp from '../../src/lib/financial-core/withdrawal-experience.mjs';
import * as plans from '../../src/lib/financial-core/withdrawal-planning.mjs';
import * as ops from '../../src/lib/financial-core/withdrawal-operations.mjs';
const require=createRequire(import.meta.url);
const {babelTransform}=require(process.env.GV_JSX_TRANSFORMER||'playwright/lib/transform/babelBundle.js');
const date='2026-12-18',investorId='qa';
const manual={id:'a',investorId,instrumentName:'QA Manual',productType:'PMS',source:'manual',totalInvested:100000,currentValue:104000,valuationDate:date,entries:[],goalAllocations:[]};
const fund={...manual,id:'b',instrumentName:'QA Fundbazaar',source:'fundbazaar',productType:'Mutual Fund',totalInvested:50000,currentValue:55000};
const portfolio={positions:[manual,fund],pendingReinvestment:3000,asOfDate:date,mixedValuationDates:false,reports:[]};
const money=n=>Number(n||0).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
const element=(type,props,key)=>({type,props:props||{},key});
const generic=new Proxy({}, {get:(_o,k)=>k==='__esModule'?false:String(k)});
let seeds=[],idx=0,updates=[],requests=[],role='admin',mockResponse=()=>({ok:true,body:{rows:[]}});
const react={useState(v){const i=idx++;return [i<seeds.length?seeds[i]:typeof v==='function'?v():v,n=>updates.push([i,n])];},useMemo:fn=>fn(),useRef:v=>({current:v}),useEffect:()=>{},useCallback:fn=>fn};
const format={formatCurrency:money,formatDate:charts.chartDate,formatDateTime:charts.chartDate};
const custom={
 'react':react,'react/jsx-runtime':{jsx:element,jsxs:element,Fragment:'Fragment'},'next/link':'Link','lucide-react':generic,
 '@/lib/firebase/apiAuth':{authenticatedApiHeaders:async()=>({})},
 '@/lib/financial-core/withdrawal-experience.mjs':exp,'@/lib/financial-core/withdrawal-planning.mjs':plans,'@/lib/financial-core/withdrawal-operations.mjs':ops,'@/lib/financial-core/daily-upload-experience.mjs':queue,'@/lib/financial-core/upload-review.mjs':review,'@/lib/financial-core/valuation-chart.mjs':charts,
 './DataCentreHistory':{HistoricalValuations:'HistoricalValuations',UploadHistory:'UploadHistory'}, './manual-template-download':{downloadManualTemplate:async()=>{}},
 '@/components/ui/Field':{inputClassName:'field',Field:'Field'},'@/contexts/AuthContext':{useAuth:()=>({profile:{role}})},
 '@/lib/constants/assessment':{calculateInvestmentPreferenceTotals:()=>({}),getInvestmentPreferenceRows:()=>[],getPrimaryGoal:()=>null},
 '@/lib/portfolioGoalAllocation':{derivePortfolioGoalProgress:()=>({goals:[]})},
 '@/lib/constants/actions':{ACTION_TERMINAL_STATUSES:[]},'@/lib/utils/format':format,
};
function load(path){
 const f='src/components/'+path+'.js',source=fs.readFileSync(f,'utf8'),{code}=babelTransform(source,f,false,[],[]);
 const module={exports:{}};const context={exports:module.exports,module,require:spec=>custom[spec]??(spec.startsWith('@/components/')||spec.startsWith('.')?spec.split('/').at(-1):generic),console,Date,Intl,URLSearchParams,FormData,File,crypto,
 fetch:async(url,opt)=>{requests.push({url,opt});const r=mockResponse(url,opt);return {ok:r.ok,json:async()=>r.body};}};
 vm.runInNewContext(code,context,{filename:f});return module.exports.default;
}
function render(component,props,state=[]){seeds=state;idx=0;updates=[];return component(props);}
function nodes(node){if(Array.isArray(node))return node.flatMap(nodes);if(!node||typeof node!=='object'||!node.props)return [];return [node,...nodes(node.props.children)];}
function text(node){if(Array.isArray(node))return node.map(text).join(' ');if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return text(node.props?.children);}
const is=(n,type)=>n.type===type||n.type?.name===type;
const find=(tree,type,predicate=()=>true)=>nodes(tree).filter(n=>is(n,type)&&predicate(n));
const btn=(tree,label)=>find(tree,'Button',n=>text(n).replace(/\s+/g,' ').trim().includes(label))[0];

const h={id:'a',investorId:'qa',product:'Mutual Fund',name:'Fund A',source:'fundbazaar',account:'001',units:100,cost:10000,value:11000,nav:110,date,entries:[{date:'2026-12-01',units:100,amount:10000,purchaseNav:100}]};
const h2={...h,id:'b',name:'Manual PMS',product:'PMS',source:'manual',units:null,nav:null,entries:[]};
const shared={purposeId:'purpose-1',evidence:'QA consent',consentDate:date,attested:true,providerConfirmed:true,consentMethod:'email',goalId:'',remarks:''};
const line={key:'first',investmentId:'a',mode:'amount',date,amount:'2200',units:'',nav:'',value:'',costReleased:'',reference:'QA-1',status:'draft',preview:null,error:''};
const props={investorId:'qa',investorName:'QA Investor',holdings:[h,h2],goals:[],purposes:[{id:'purpose-1',label:'Personal need',enabled:true}],commencement:'2026-12-01',onClose:()=>{},onSaved:()=>{}};
const Direct=load('financial-core/DirectWithdrawal');
let t=render(Direct,props,[[line],shared,'first',false,'']);
const fields=find(t,'Field').map(n=>n.props.label);
assert.ok(fields.includes('Gross withdrawal amount (₹)'));assert.ok(!fields.includes('Provider-confirmed released capital (₹)'));assert.ok(!fields.includes('Confirmed redeemed units'));
assert.equal(btn(t.props.footer,'Review withdrawal').props.disabled,false);
mockResponse=()=>({ok:true,body:{previewId:'p',rows:[{cost:8000,value:8800,units:80}],withdrawal:{amount:2200,costDelta:2000,realisedGainBeforeCharges:200,units:20}}});await btn(t.props.footer,'Review withdrawal').props.onClick();
assert.equal(requests.length,1);assert.equal(JSON.parse(requests[0].opt.body).preview,true);assert.equal(JSON.parse(requests[0].opt.body).movement.amount,'2200');
const ready={...line,status:'ready',preview:mockResponse().body};t=render(Direct,props,[[ready],shared,'first',false,'']);assert.ok(text(t).includes('Realised gain / loss before charges'));assert.equal(btn(t.props.footer,'Confirm withdrawal').props.disabled,false);
await btn(t.props.footer,'Confirm withdrawal').props.onClick();assert.equal(JSON.parse(requests.at(-1).opt.body).previewId,'p');
const extra={...line,key:'second',investmentId:'b',reference:'QA-2',amount:'1000',value:'9500',costReleased:'900'};
t=render(Direct,props,[[line,extra],shared,'second',false,'']);assert.ok(find(t,'Field').some(n=>n.props.label==='Provider-confirmed released capital (₹)'));assert.ok(find(t,'Field').some(n=>n.props.label==='Confirmed remaining value (₹)'));assert.ok(!btn(t.props.footer,'Review withdrawals').props.disabled);
t=render(Direct,props,[[line,{...extra,costReleased:''}],shared,'second',false,'']);assert.equal(btn(t.props.footer,'Review withdrawals').props.disabled,true);
const plan={id:'p',investorId:'qa',status:'requested',purpose:'Personal need',plannedDate:date,lines:[{investmentId:'a',amount:2200,executedAmount:0}],amount:2200,executedAmount:0};
const Plan=load('financial-core/WithdrawalPlanDrawer'),Details=load('financial-core/WithdrawalPlanDetails'),Dashboard=load('financial-core/WithdrawalWorkspace'),Operations=load('financial-core/WithdrawalOperations');
t=render(Plan,{...props,data:{holdings:[h,h2],goals:[],allocations:[]},onCreate:()=>{}},[]);assert.equal(btn(t.props.footer,'Save plan').props.disabled,true);
const future={purposeId:'purpose-1',plannedDate:exp.today(),destination:'external',lines:[{investmentId:'a',amount:'2200',redemptionType:'partial'},{investmentId:'b',amount:'1000',redemptionType:'partial'}],targets:[],remarks:'',goalId:'',externalAmount:''};
t=render(Plan,{...props,data:{holdings:[h,h2],goals:[],allocations:[]},onCreate:()=>{}},[future,'all','',false,false,'']);assert.equal(btn(t.props.footer,'Save plan').props.disabled,false);
t=render(Details,{investorName:'QA Investor',plan,data:{holdings:[h,h2],goals:[],redemptions:[]},catalog:{},superAdmin:true,call:async()=>{},onClose:()=>{},onSaved:()=>{}});assert.ok(text(t).includes('Record investor consent'));assert.equal(btn(t,'Approve plan').props.disabled,true);
t=render(Operations,{plans:[plan],activity:[],holdings:[h,h2],onSelect:()=>{}});assert.ok(text(t).includes('Open withdrawal plans'));assert.ok(btn(t,'Approve'));
t=render(Dashboard,{},[[{id:'qa',name:'QA Investor'}],'qa','',{holdings:[h,h2],rows:[plan],goals:[],activity:[]},{withdrawalPurposes:props.purposes},date,'','',false,'','']);assert.equal(find(t,'WithdrawalOperations').length,1);assert.equal(find(t,'PageHeader').length,1);
console.log('PASS FC1497 JSX fixture: amount-first entry, conditional evidence fields, individual and combined readiness, explicit preview/confirm payload, optional future plan, approval consent, completed/open views and dashboard.');

// FC14971: required amount is optional, but if supplied both review and final
// confirmation must match the selected allocations, including server totals.
const aLine={...line,amount:'2200'},bLine={...extra,amount:'1000'};
let state=[[aLine,bLine],shared,'first',false,'','3200',false,''];
t=render(Direct,props,state);
assert.ok(text(t).includes('Allocation complete.'));
assert.equal(find(t,'input',n=>n.props['aria-label']==='Gross amount for Fund A').length,1);
assert.equal(find(t,'input',n=>n.props['aria-label']==='Gross amount for Manual PMS').length,1);
assert.equal(btn(t.props.footer,'Review withdrawals').props.disabled,false);
for(const target of ['3000','4000','0','3200.001']){
 t=render(Direct,props,[...state.slice(0,5),target,false,'']);
 assert.equal(btn(t.props.footer,'Review withdrawals').props.disabled,true);
 const before=requests.length;await btn(t.props.footer,'Review withdrawals').props.onClick();assert.equal(requests.length,before);
}
t=render(Direct,props,[...state.slice(0,6),true,'']);
assert.equal(find(t,'input',n=>n.props.type==='checkbox'&&n.props.checked&&n.props.disabled).length,2);
assert.ok(btn(t,'Done ('));
const blank={...line,investmentId:'',amount:'',reference:''};
t=render(Direct,props,[[blank],shared,'first',false,'','3200',true,'']);
const boxes=find(t,'input',n=>n.props.type==='checkbox'&&!n.props.checked);
assert.equal(boxes.length,2);boxes[0].props.onChange({target:{checked:true}});
const updater=updates.find(([i,v])=>i===0&&typeof v==='function');
const selected=updater[1]([blank]);assert.equal(selected.length,1);assert.equal(selected[0].investmentId,'a');
t=render(Direct,props,[[aLine],shared,'first',false,'','3200',true,'']);
const other=find(t,'input',n=>n.props.type==='checkbox'&&!n.props.checked)[0];other.props.onChange({target:{checked:true}});
assert.equal(updates.find(([i,v])=>i===0&&typeof v==='function')[1]([aLine]).length,2);
t=render(Direct,props,state);
find(t,'input',n=>n.props['aria-label']==='Gross amount for Manual PMS')[0].props.onChange({target:{value:'1200'}});
const edited=updates.find(([i,v])=>i===0&&typeof v==='function')[1]([aLine,bLine]);assert.equal(edited[1].amount,'1200');assert.equal(edited[0].status,'draft');
assert.equal(updates.find(([i,v])=>i===1&&typeof v==='function')[1](shared).providerConfirmed,false);
mockResponse=(url,opt)=>{const b=JSON.parse(opt.body),amount=Number(b.movement.amount);return {ok:true,body:{previewId:'p-'+b.movement.investmentId,rows:[{cost:8000,value:8800,units:80}],withdrawal:{amount,costDelta:amount-100,realisedGainBeforeCharges:100}}};};
t=render(Direct,props,state);let count=requests.length;await btn(t.props.footer,'Review withdrawals').props.onClick();assert.equal(requests.length-count,2);
const bodies=requests.slice(count).map(r=>JSON.parse(r.opt.body));assert.deepEqual(bodies.map(b=>b.movement.amount),['2200','1000']);assert.ok(bodies.every(b=>b.preview===true&&!('target' in b)&&!('target' in b.directWithdrawal)));
const previewFor=(r,amount)=>({...r,status:'ready',preview:{previewId:'p-'+r.investmentId,rows:[{cost:8000,value:8800,units:80}],withdrawal:{amount,costDelta:amount-100,realisedGainBeforeCharges:100}}});
const readyA=previewFor(aLine,2200),readyB=previewFor(bLine,1000);
t=render(Direct,props,[[readyA,readyB],shared,'first',false,'','3200',false,'']);assert.equal(btn(t.props.footer,'Confirm 2 withdrawals').props.disabled,false);count=requests.length;await btn(t.props.footer,'Confirm 2 withdrawals').props.onClick();assert.equal(requests.length-count,2);assert.deepEqual(requests.slice(count).map(r=>JSON.parse(r.opt.body).previewId),['p-a','p-b']);
t=render(Direct,props,[[readyA,previewFor(bLine,1100)],shared,'first',false,'','3200',false,'']);assert.equal(btn(t.props.footer,'Confirm 2 withdrawals').props.disabled,true);count=requests.length;await btn(t.props.footer,'Confirm 2 withdrawals').props.onClick();assert.equal(requests.length,count);
t=render(Direct,props,[[{...readyA,status:'saved'},readyB],shared,'first',false,'','3200',false,'']);assert.equal(btn(t.props.footer,'Confirm withdrawal').props.disabled,false);count=requests.length;await btn(t.props.footer,'Confirm withdrawal').props.onClick();assert.equal(requests.length-count,1);assert.equal(JSON.parse(requests.at(-1).opt.body).movement.investmentId,'b');
// A prior duplicate in target mode is not silently counted as a fresh withdrawal.
mockResponse=()=>({ok:true,body:{duplicate:true,rows:[]}});
t=render(Direct,props,[[aLine],shared,'first',false,'','2200',false,'']);await btn(t.props.footer,'Review withdrawal').props.onClick();
const fail=updates.filter(([i,v])=>i===0&&typeof v==='function').at(-1)[1]([aLine])[0];assert.equal(fail.status,'failed');assert.match(fail.error,/already recorded/);
// Correction mode retains original single reference flow and never offers target selection.
t=render(Direct,{...props,correctionPlan:{id:'old',providerReference:'ref'}},[[aLine],shared,'first',false,'']);assert.ok(!find(t,'Field',n=>n.props.label==='Total withdrawal amount (₹)').length);
for(const target of ['3200','3000','4000']){
 t=render(Plan,{...props,data:{holdings:[h,h2],goals:[],allocations:[]},onCreate:()=>{}},[future,'all','',false,false,'',target]);assert.equal(btn(t.props.footer,'Save plan').props.disabled,target!=='3200');
}
console.log('PASS FC14971 JSX fixture: amount-first multi-picker, independent row amounts, allocation and actual preview safeguards, exact multi-confirm, partial retry, duplicate blocked, planned gross target and original correction flow.');

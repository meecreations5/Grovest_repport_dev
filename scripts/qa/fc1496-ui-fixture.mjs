// Lightweight JSX component fixture: real components + presentation helpers,
// stubbed React element creation/hooks and API boundaries. No browser/Firestore.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import * as queue from '../../src/lib/financial-core/daily-upload-experience.mjs';
import * as review from '../../src/lib/financial-core/upload-review.mjs';
import * as charts from '../../src/lib/financial-core/valuation-chart.mjs';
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
 '@/lib/financial-core/daily-upload-experience.mjs':queue,'@/lib/financial-core/upload-review.mjs':review,'@/lib/financial-core/valuation-chart.mjs':charts,
 './DataCentreHistory':{HistoricalValuations:'HistoricalValuations',UploadHistory:'UploadHistory'}, './manual-template-download':{downloadManualTemplate:async()=>{}},
 '@/components/ui/Field':{inputClassName:'field'},'@/contexts/AuthContext':{useAuth:()=>({profile:{role}})},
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
const profile=load('investors/InvestorDetailClient');
const state=[{id:investorId,fullName:'QA Investor',status:'active',personalProfile:{},riskAssessment:{finalProfile:'Moderate'}},[],[],[],[],portfolio,'',0,false,'','portfolio'];
let tree=render(profile,{investorId},state);
const cards=find(tree,'SummaryMetric');assert.equal(cards.length,6);
assert.equal(cards[0].props.value,money(159000));assert.equal(cards[1].props.value,money(150000));assert.equal(cards[2].props.value,money(9000));assert.equal(cards[3].props.value,'+6.00%');assert.equal(cards[4].props.value,money(3000));assert.equal(cards[5].props.value,'—');
assert.equal(find(tree,'SegmentedTabs')[0].props.items.length,12);
assert.equal(find(tree,'AdminInvestmentPortfolio')[0].props.canEdit,true);
let wealth=find(tree,'button',n=>text(n).includes('Wealth Review'))[0];wealth.props.onClick();assert.equal(updates.at(-1)[1],'reports');
role='advisor';tree=render(profile,{investorId},state);assert.equal(find(tree,'AdminInvestmentPortfolio')[0].props.canEdit,false);assert.equal(find(tree,'button',n=>text(n).includes('Manage Status')).length,0);role='admin';
tree=render(profile,{investorId},state.map((s,i)=>i===5?null:s));assert.ok(find(tree,'SummaryMetric').every(n=>n.props.value==='—'));
const holdings=load('financial-core/AdminInvestmentPortfolio');const props={investorId,positions:[manual,fund],pendingReinvestment:3000,loaded:true,canEdit:true,canReset:true,onRefresh:()=>{}};
tree=render(holdings,props);assert.equal(find(tree,'Button',n=>text(n).includes('Add Funds')).length,1);assert.equal(find(tree,'Button',n=>text(n).includes('Update Value')).length,1);assert.equal(find(tree,'WealthProgress').length,1);assert.equal(find(tree,'PortfolioReset').length,1);
btn(tree,'Add Funds').props.onClick();assert.equal(updates.at(-1)[1].action,'funds');assert.equal(updates.at(-1)[1].id,'a');
tree=render(holdings,props,[null,'a']);assert.equal(find(tree,'HoldingHistory')[0].props.investmentId,'a');assert.equal(find(tree,'HoldingHistory')[0].props.autoOpen,true);
tree=render(holdings,{...props,canEdit:false,canReset:false});assert.equal(find(tree,'WealthProgress').length,0);assert.equal(find(tree,'PortfolioReset').length,0);assert.equal(find(tree,'Button',n=>text(n).includes('Add Funds')).length,0);assert.equal(find(tree,'Button',n=>text(n).includes('Add investment')).length,0);
const daily=load('financial-core/DailyPortfolioWorkspace');const data={commencement:'2026-12-10',rows:[{investorId,source:'manual',date,cost:100,value:110}],investors:[],uploads:[]};
for(const tab of ['upload','manual','history','valuation']){tree=render(daily,{},[data,tab,date,false,'',null]);assert.equal(find(tree,'BatchStatementUpload').length,1);assert.equal(find(tree,'div',n=>n.props.hidden===true).length,tab==='upload'?0:1);assert.equal(find(tree,'UploadHistory').length,tab==='history'?1:0);}
const batch=load('financial-core/BatchStatementUpload');const file=new File(['qa'],'qa.xlsx');
const ready={id:'r',file,source:'manual',valuation:date,matches:[],status:'Preview ready',preview:{previewId:'p',rows:[],validation:{errorCount:0,warningCount:0}}};const failed={...ready,id:'f',status:'Failed',preview:null,error:'bad'};
const saved={...ready,id:'s',status:'Saved',preview:null};
tree=render(batch,{data,onSaved:async()=>{},embedded:true},[[ready,failed,saved],false,'','manual',date,false,'','','all']);
assert.equal(find(tree,'input',n=>n.props.type==='file')[0].props.multiple,true);
assert.equal(find(tree,'input',n=>n.props.type==='date')[0].props.value,date);
assert.equal(btn(tree,'Confirm 1 valid file').props.disabled,false);requests=[];
await btn(tree,'Confirm 1 valid file').props.onClick();assert.equal(requests.length,1);assert.equal(requests[0].opt.body.get('confirm'),'true');assert.equal(requests[0].opt.body.get('previewId'),'p');
tree=render(batch,{data,onSaved:async()=>{}},[[failed,saved],false,'','fundbazaar',date,false,'','','all']);assert.equal(btn(tree,'Confirm 0 valid files').props.disabled,true);assert.equal(find(tree,'input',n=>n.props.type==='date').length,0);assert.match(text(tree),/Read from Fundbazaar statement/);
tree=render(batch,{data},[[ready],false,'','manual',date,false,'','r','all']);assert.equal(find(tree,'FileDetails').length,1);
const progress=load('financial-core/WealthProgress');const series=[{date:'2026-12-11',cost:150000,value:154000,hasEvidence:true},{date,cost:150000,value:162000,hasEvidence:true,carried:1,missing:0}];
tree=render(progress,{investorId,positions:[manual,fund]},[{timeline:series,history:series.slice(0,1)},'',false,false]);assert.equal(find(tree,'ValuationChart')[0].props.rows.length,2);assert.equal(find(tree,'ValuationChart')[0].props.historical,true);assert.equal(find(tree,'SectionHeader',n=>n.props.title==='Portfolio allocation').length,1);
tree=render(progress,{investorId,positions:[manual,fund]},[{timeline:series,history:series.slice(0,1)},'',false,true]);assert.equal(find(tree,'ValuationChart')[0].props.rows.length,2);assert.equal(find(tree,'tr').length,2);assert.equal(find(tree,'input',n=>n.props.type==='checkbox')[0].props.checked,true);
const chart=load('financial-core/ValuationChart');tree=render(chart,{rows:series,filterable:true,historical:true,compact:true});assert.equal(find(tree,'svg').length,1);assert.equal(find(tree,'line',n=>n.props.stroke==='var(--gv-blue)'&&n.props.strokeDasharray==='5 4').length,1);
console.log('PASS FC1496 JSX fixture: six live financial cards, all 12 profile tabs, report navigation, admin/advisor permissions, manual actions, holding history, persistent batch queue across tabs, one eligible explicit confirm, failed/saved exclusion, statement date handling, file-detail drawer, as-of chart, exact-date detail filter and dashed carried valuations.');

// FC14961: actual pending drawer, chart remains as-of, date preview and compact summary.
const pendingData={...data,investors:[{id:investorId,name:'QA Investor'}],rows:[{id:'pending',investorId,source:'manual',date:'2026-12-17',cost:100,value:110,name:'QA pending fund',product:'PMS'}]};
tree=render(daily,{},[pendingData,'upload',date,false,'',null,false]);
const pendingCard=find(tree,'Card',n=>n.props['aria-label']==='View pending investor valuations')[0];assert.equal(pendingCard.props.as,'button');pendingCard.props.onClick();assert.equal(updates.at(-1)[1],true);
tree=render(daily,{},[pendingData,'upload',date,false,'',null,true]);const pendingDrawer=find(tree,'PendingValuationDrawer')[0];assert.ok(pendingDrawer);
const pendingTree=render(pendingDrawer.type,pendingDrawer.props);assert.match(text(pendingTree),/QA Investor/);assert.match(text(pendingTree),/QA pending fund/);assert.match(text(pendingTree),/1 Manual/);assert.equal(find(pendingTree,'Link')[0].props.href,'/investors/qa?tab=portfolio');
const selectedFile={id:'new',file,source:'manual',valuation:'2026-12-19',matches:[],status:'Ready',suggestDate:true,dateChecked:false};
const response={previewId:'suggested',rows:[{id:'a',operation:'opening',date}],transactions:[],validation:{errorCount:0,warningCount:0},dateSuggestion:{status:'suggested',date}};
mockResponse=()=>({ok:true,body:response});requests=[];
tree=render(batch,{data,onSaved:async()=>{}},[[selectedFile],false,'','manual','2026-12-19',false,'','','all']);
await btn(tree,'Validate pending files').props.onClick();assert.equal(requests.length,1);assert.equal(requests[0].opt.body.get('suggestValuationDate'),'true');assert.equal(requests[0].opt.body.get('confirm'),'false');
const updated=updates.filter(([i,v])=>i===0&&typeof v==='function').at(-1)[1]([selectedFile])[0];assert.equal(updated.valuation,date);assert.equal(updated.dateChecked,true);
tree=render(batch,{data,onSaved:async()=>{}},[[updated],false,'','manual',date,false,'','','all']);assert.match(text(tree),/From Excel/);assert.match(text(tree),/new holdings/);assert.equal(btn(tree,'Confirm 1 valid file').props.disabled,false);
mockResponse=()=>({ok:true,body:{rows:[{id:'a',date}]}});requests=[];await btn(tree,'Confirm 1 valid file').props.onClick();assert.equal(requests[0].opt.body.get('valuationDate'),date);assert.equal(requests[0].opt.body.get('suggestValuationDate'),null);assert.equal(requests[0].opt.body.get('confirm'),'true');
const confirmed=updates.filter(([i,v])=>i===0&&typeof v==='function').at(-1)[1]([updated])[0];assert.equal(confirmed.appliedSummary.newHoldings,1);
tree=render(batch,{data},[[confirmed],false,'','manual',date,false,'','','all']);assert.match(text(tree),/Saved:/);
mockResponse=()=>({ok:false,body:{error:'Invalid values',dateSuggestion:{status:'suggested',date}}});
tree=render(batch,{data},[[selectedFile],false,'','manual',date,false,'','','all']);await btn(tree,'Validate pending files').props.onClick();
const errorFile=updates.filter(([i,v])=>i===0&&typeof v==='function').at(-1)[1]([selectedFile])[0];assert.equal(errorFile.status,'Failed');assert.equal(errorFile.valuation,date);assert.equal(errorFile.preview,null);
tree=render(batch,{data},[[updated],false,'','manual',date,false,'','new','all']);const details=find(tree,'FileDetails')[0];let change;const detailTree=render(details.type,{...details.props,patch:(id,v)=>change=v});
find(detailTree,'input',n=>n.props.type==='date')[0].props.onChange({target:{value:'2026-12-19'}});assert.equal(change.valuation,'2026-12-19');assert.equal(change.dateSuggestion,null);assert.equal(change.dateChecked,true);assert.equal(change.preview,null);
tree=render(progress,{investorId,positions:[manual,fund]},[{timeline:series,history:series.slice(0,1)},'',false,true]);assert.equal(find(tree,'ValuationChart').length,1);assert.equal(find(tree,'ValuationChart')[0].props.rows.length,2);assert.equal(find(tree,'tr').length,2);
tree=render(chart,{rows:series,filterable:true,historical:true,compact:true});assert.match(text(tree),/0 missing valuations|0  missing valuations/);assert.match(text(tree),/1 carried holdings|1  carried holdings/);
console.log('PASS FC14961 JSX fixture: pending count opens exact investor/source details and profile link; ready/saved change summary; date suggestion on preview and exact confirm; validation error preserves suggestion; date edit invalidates preview; one historical chart with detail-only exact-date filter and coverage indicators.');

// FC14962: approved two-column layout; no finance rule changes.
const hasClass=(n,c)=>String(n.props.className||'').split(/\s+/).includes(c);
const batchProps={data,onSaved:async()=>{},onDownloadTemplate:()=>{templateDownloads++;},embedded:true};
let templateDownloads=0;
let batchState=[[],false,'','manual',date,false,'','','all'];
tree=render(batch,batchProps,batchState);
assert.equal(find(tree,'div',n=>hasClass(n,'gv-upload-entry')).length,1);
assert.equal(find(tree,'div',n=>hasClass(n,'gv-upload-settings')).length,1);
assert.equal(find(tree,'label',n=>hasClass(n,'gv-refined-dropzone')).length,1);
assert.match(text(tree),/Drag and drop Excel files here/);
assert.equal(find(tree,'div',n=>hasClass(n,'gv-upload-list')).length,0);
assert.equal(find(tree,'div',n=>hasClass(n,'gv-upload-confirm-bar')).length,0);
assert.equal(find(tree,'input',n=>n.props.type==='file')[0].props.accept,'.xls,.xlsx');
const sourceControls=find(tree,'button',n=>['Manual','Fundbazaar'].includes(text(n)));
assert.equal(sourceControls.length,2);assert.equal(sourceControls[0].props['aria-pressed'],true);assert.equal(sourceControls[1].props['aria-pressed'],false);
sourceControls[1].props.onClick();assert.deepEqual(updates.at(-1),[3,'fundbazaar']);
find(tree,'input',n=>n.props.type==='date')[0].props.onChange({target:{value:'2026-12-17'}});assert.deepEqual(updates.at(-1),[4,'2026-12-17']);
find(tree,'button',n=>text(n).includes('Download Manual Excel Template'))[0].props.onClick();assert.equal(templateDownloads,1);
tree=render(batch,batchProps,[[],false,'','fundbazaar',date,false,'','','all']);assert.equal(find(tree,'input',n=>n.props.type==='date').length,0);assert.match(text(tree),/Read from Fundbazaar statement/);

const archived={...data,uploads:[{id:'qa-archive',archive:{},valuationDate:'2026-12-16',createdAt:'2026-12-20T06:59:00Z'}]};
tree=render(daily,{},[archived,'upload',date,false,'',null,false]);
const workspaceCard=find(tree,'Card',n=>String(n.props.className).includes('overflow-hidden'))[0];
const footer=find(workspaceCard,'div',n=>hasClass(n,'gv-daily-archive'))[0];assert.ok(footer);assert.match(text(footer),/Valuation:\s+16 Dec 2026/);assert.match(text(footer),/Uploaded:.*20 Dec 2026/);
find(footer,'button',n=>text(n).includes('Upload history'))[0].props.onClick();assert.deepEqual(updates.at(-1),[1,'history']);
let coverageHeader=find(tree,'PageHeader')[0];assert.equal(find(coverageHeader.props.action,'input')[0].props['aria-describedby'],'gv-daily-coverage-explanation');

const mapping={...ready,id:'m',status:'Mapping required',preview:null};
const warning={...ready,id:'w',preview:{...ready.preview,validation:{warningCount:1,errorCount:0}}};
const duplicate={...ready,id:'d',status:'Duplicate',preview:null};
const mixed=[ready,failed,saved,mapping,warning,duplicate];
tree=render(batch,batchProps,[mixed,false,'','manual',date,false,'','','all']);
assert.match(text(tree),/Add more Excel files/);assert.match(text(tree),/Selected files \(\s*6\s*\)/);
assert.equal(find(tree,'div',n=>hasClass(n,'gv-upload-grid')&&!hasClass(n,'gv-upload-head')).length,6);
assert.equal(btn(tree,'Confirm 1 valid file').props.disabled,false);
find(tree,'button',n=>text(n).replace(/\s+/g," ")==='2 review')[0].props.onClick();assert.deepEqual(updates.at(-1),[8,'review']);
tree=render(batch,batchProps,[mixed,false,'','manual',date,false,'','','review']);
assert.equal(find(tree,'div',n=>hasClass(n,'gv-upload-grid')&&!hasClass(n,'gv-upload-head')).length,2);
assert.equal(btn(tree,'Confirm 1 valid file').props.disabled,false);
find(tree,'button',n=>text(n)==='Show all')[0].props.onClick();assert.deepEqual(updates.at(-1),[8,'all']);
find(tree,'button',n=>text(n)==='Clear completed')[0].props.onClick();
assert.equal(updates.find(([i,v])=>i===0&&typeof v==='function')[1](mixed).length,4);
tree=render(batch,batchProps,[[ready],false,'','manual',date,false,'','r','all']);
find(tree,'Button',n=>n.props['aria-label']==='Remove qa.xlsx')[0].props.onClick();
assert.equal(updates.find(([i,v])=>i===0&&typeof v==='function')[1]([ready]).length,0);
assert.deepEqual(updates.find(([i])=>i===7),[7,'']);

mockResponse=()=>({ok:true,body:response});requests=[];
tree=render(batch,batchProps,batchState);
const choose=find(tree,'input',n=>n.props.type==='file')[0];
const twoFiles=[new File(['one'],'one.xlsx'),new File(['two'],'two.xls')];
let inputTarget={files:twoFiles,value:'selected'};
choose.props.onChange({target:inputTarget});
assert.equal(inputTarget.value,'');
await new Promise(resolve=>setImmediate(resolve));
assert.equal(requests.length,2);
assert.ok(requests.every(r=>r.opt.body.get('confirm')==='false'&&r.opt.body.get('source')==='manual'&&r.opt.body.get('valuationDate')===date));
const queued=updates.find(([i,v])=>i===0&&typeof v==='function')[1]([]);
assert.equal(queued.length,2);assert.ok(queued.every(x=>x.source==='manual'&&x.valuation===date));
requests=[];
tree=render(batch,batchProps,[queued,false,'','fundbazaar',date,false,'','','all']);
find(tree,'label',n=>hasClass(n,'gv-refined-dropzone'))[0].props.onDrop({preventDefault(){},dataTransfer:{files:[new File(['three'],'three.xlsx')]}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(requests.length,1);assert.equal(requests[0].opt.body.get('source'),'fundbazaar');assert.equal(requests[0].opt.body.get('confirm'),'false');
const appended=updates.find(([i,v])=>i===0&&typeof v==='function')[1](queued);
assert.deepEqual(Array.from(appended,x=>x.source),['manual','manual','fundbazaar']);
requests=[];
tree=render(batch,batchProps,[queued,false,'','manual',date,true,'','','all']);
assert.equal(find(tree,'fieldset')[0].props.disabled,true);
find(tree,'label',n=>hasClass(n,'gv-refined-dropzone'))[0].props.onDrop({preventDefault(){},dataTransfer:{files:twoFiles}});
assert.equal(requests.length,0);
tree=render(batch,{...batchProps,data:{...data,commencement:null}},[[ready],false,'','manual',date,false,'','','all']);
assert.equal(btn(tree,'Confirm 1 valid file').props.disabled,true);
assert.equal(btn(tree,'Validate pending files').props.disabled,true);
console.log('PASS FC14962 JSX fixture: empty and queued layouts; source switch and date; template action; archive valuation/upload separation and history link; multiple file selection and mixed-source drag/drop read-only preview; ready/review/failed/completed filters, remove/clear, disabled busy/commencement states and explicit confirmation retained.');

// Queue limits remain enforced and do not permit accidental confirmation.
const fullQueue=Array.from({length:30},(_,i)=>({...ready,id:'limit-'+i}));
requests=[];
tree=render(batch,batchProps,[fullQueue,false,'','manual',date,false,'','','all']);
find(tree,'input',n=>n.props.type==='file')[0].props.onChange({target:{files:twoFiles,value:'selected'}});
assert.equal(requests.length,0);
assert.match(updates.find(([i])=>i===2)[1],/Maximum 30 queued files/);
assert.equal(updates.filter(([i])=>i===0).length,0);
tree=render(batch,batchProps,[[warning],false,'','manual',date,false,'','','all']);
assert.equal(btn(tree,'Confirm 0 valid files').props.disabled,true);
tree=render(batch,batchProps,[[{...warning,reviewed:true}],false,'','manual',date,false,'','','all']);
assert.equal(btn(tree,'Confirm 1 valid file').props.disabled,false);
console.log('PASS FC14962 queue capacity and review safeguards: 30-file limit, unacknowledged warnings remain blocked, reviewed warnings eligible.');

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const saved = new Map();
const key = (r) => `${r.collection}/${r.id}`;
let writes = 0;
let snapshotFailures = 0;
let summaryFailures = 0;
let bulkWriterCreates = 0;
const rows = (collection) => [...saved.entries()]
  .filter(([id]) => id.startsWith(`${collection}/`))
  .map(([id, data]) => ({ id: id.slice(collection.length + 1), ref: ref(collection, id.slice(collection.length + 1)), data: () => data }));
const snapshots = (collection, clauses) => {
  const matched = rows(collection).filter((record) => clauses.every(([field, val]) => record.data()[field] === val));
  return { docs: matched, size: matched.length, empty: !matched.length };
};
function ref(collection, id) {
  return {
    collection, id, path: `${collection}/${id}`,
    async get() { return { id, exists: saved.has(key(this)), data: () => saved.get(key(this)) }; },
    async set(data, opts) {
      if (collection === 'tradingMonthlySummaries' && summaryFailures-- > 0) throw new Error('simulated summary refresh failure');
      const k = key(this);
      saved.set(k, opts?.merge ? { ...saved.get(k), ...data } : data);
      writes++;
    },
    async update(data) { await this.set(data, {merge:true}); }
  };
}
function query(collection, clauses) {
  return {
    async get() { return snapshots(collection, clauses); },
    limit() { return this; },
    where(field, op, value) { assert.equal(op, '=='); return query(collection, [...clauses, [field,value]]); }
  };
}
const db = {
  collection(name) {
    return {
      doc(id = `generated_${Date.now()}`) { return ref(name,id); },
      where(field, op, value) { assert.equal(op,'=='); return query(name, [[field,value]]); },
      async get() { return snapshots(name, []); }
    };
  },
  async runTransaction(handler) {
    const operations = [];
    const tx = {
      async get(r) { return r.get(); },
      set(r, value) { operations.push(() => r.set(value)); },
      update(r, value) { operations.push(() => r.update(value)); }
    };
    const result = await handler(tx);
    for (const operation of operations) await operation();
    return result;
  },
  bulkWriter() { bulkWriterCreates++; return { set: () => {}, delete: () => {}, async close() {} }; },
  async getAll(...references) { return Promise.all(references.map((r) => r.get())); }
};
const actor = { uid:'staff_admin', role:'super_admin', fullName:'QA Staff' };
const investor = { id: 'client_A', fullName:'Investor A', advisorUid:'staff_admin' };
const dependencies = {
  'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'time', delete: () => '__DELETE__' } },
  '@/lib/server/firebaseAdmin': {
    adminDb:db, verifyStaffRequest:async()=>actor, getAccessibleInvestor: async()=>investor,
    appRequestErrorStatus:(e,fallback=500)=>e?.statusCode||fallback
  },
  '@/lib/constants/portfolio': {
    PORTFOLIO_PRODUCT_TYPES: { STOCK_DELIVERY:'stock_delivery' },
    PORTFOLIO_SOURCES: { GROWVEST_TRADING:'growvest_trading', FUNDBAZAAR:'fundbazaar' }
  },
  '@/lib/server/portfolioServer': {
    getAccessibleInvestor:async()=>investor,
    indiaDateKey:()=> '2026-11-18',
    createPortfolioSnapshot:async()=> { if (snapshotFailures-- > 0) throw new Error('simulated snapshot failure'); return {id:'verified_snapshot'}; }
  },
  '@/lib/server/portfolioImportParser': {
    stableHash:(s,n)=>createHash('sha256').update(String(s)).digest('hex').slice(0,n),
    normaliseExternalName: (s)=>String(s||'').toUpperCase().trim()
  }
};
const context = vm.createContext({console, Response, Headers, process: {env:{}}, URL, Date, Math, String, Number, Array, Object, Boolean, Promise, Error, Map, Set, RegExp});
async function load(file, overrides={}) {
  const module = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier:file });
  await module.link(async (specifier)=> {
    const exports = { ...dependencies[specifier], ...overrides[specifier] };
    if (!dependencies[specifier] && !overrides[specifier]) throw new Error(`Missing mock for ${specifier} (${file})`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      Object.entries(exports).forEach(([name,value])=> this.setExport(name,value));
    }, { context, identifier: specifier });
  });
  await module.evaluate();
  return module.namespace;
}
const result = async (response) => ({ status:response.status, body:await response.json() });
let checks=0;
function check(label, callback) { callback(); checks++; console.log(`PASS ${label}`); }

saved.set('portfolioPositions/pos_A', {
  investorId: investor.id, productType:'stock_delivery', quantity:10,
  currentRate:120, averageBuyRate:100, stockName:'Test Stock', source:'manual'
});
const sales = await load('src/app/api/portfolio/positions/[positionId]/sell/route.js');
const salePayload = { operationId:'stock_sale_operation_0123456', quantity:3, sellRate:130, charges:5, sellDate:'2026-11-17' };
const postSale = async (body=salePayload) => result(await sales.POST({ json:async()=>body }, {params:Promise.resolve({positionId:'pos_A'})}));
snapshotFailures=1;
let sale = await postSale();
check('sale commits before snapshot failure and reports saved-pending', ()=> {
  assert.equal(sale.status, 200);
  assert.equal(sale.body.success, true);
  assert.equal(sale.body.snapshotPending, true);
  assert.equal(saved.get('portfolioPositions/pos_A').quantity, 7);
  assert.equal(rows('investmentTransactions').length,1);
});
sale = await postSale();
check('same stock sale retry neither duplicates nor decrements shares again',()=> {
  assert.equal(sale.body.alreadyRecorded,true);
  assert.equal(sale.body.snapshotPending,false);
  assert.equal(saved.get('portfolioPositions/pos_A').quantity,7);
  assert.equal(rows('investmentTransactions').length,1);
});
sale = await postSale({...salePayload,quantity:2});
check('changed details with same sale operation ID rejected',()=> {
  assert.equal(sale.status,409);
  assert.equal(saved.get('portfolioPositions/pos_A').quantity,7);
});
sale = await postSale({...salePayload,operationId:'sale_invalid_date_56789012345',sellDate:'2026-02-30'});
check('impossible delivery sale date rejected without writes',()=>assert.equal(sale.status,400));
sale = await postSale({...salePayload,operationId:'sale_negative_chg_56789012345',charges:-5});
check('negative delivery sale charge rejected',()=>assert.equal(sale.status,400));

const trading = await load('src/app/api/portfolio/trading/manual/route.js');
const tradePayload = { investorId:'client_A', operationId:'intraday_trade_operation_0123', tradeDate:'2026-11-17', stockName:'Test Equity',quantity:10,buyRate:100,sellRate:102,brokerage:2,stt:1 };
const postTrade = async(body=tradePayload)=>result(await trading.POST({json:async()=>body}));
summaryFailures=1;
let trade = await postTrade();
check('intraday trade commit survives summary error with explicit pending status',()=> {
  assert.equal(trade.status,200);
  assert.equal(trade.body.summaryPending,true);
  assert.equal(rows('tradingTransactions').length,1);
});
trade = await postTrade();
check('intraday trade retry does not create duplicate and fixes summary',()=> {
  assert.equal(trade.body.alreadyRecorded,true);
  assert.equal(trade.body.summaryPending,false);
  assert.equal(rows('tradingTransactions').length,1);
  assert.equal(saved.get('tradingMonthlySummaries/client_A_2026-11').totalTrades,1);
});
trade = await postTrade({...tradePayload,quantity:20});
check('changed intraday trade on same operation ID rejected',()=>assert.equal(trade.status,409));
trade = await postTrade({...tradePayload,operationId:'trade_bad_fee_0000000000001',brokerage:-5});
check('negative intraday fees rejected',()=>assert.equal(trade.status,400));
trade = await postTrade({...tradePayload,operationId:'trade_bad_date_000000000001',tradeDate:'2026-13-01'});
check('impossible intraday date rejected',()=>assert.equal(trade.status,400));

// Source-level reset function must refuse existing Wealth Reviews without
// even opening a BulkWriter or modifying any portfolio collection.
saved.set('monthlyReports/oct_A', {investorId:'client_A',reportMonthKey:'2026-10',status:'completed'});
const reset = await load('src/lib/server/portfolioReset.js');
const writerBefore=bulkWriterCreates;
let resetError;
try {await reset.resetInvestorPortfolio({investor:{id:'client_A'},monthlyReports:[{id:'oct_A'}]});} catch(e){resetError=e;}
check('existing October Wealth Review blocks destructive reset before writer',()=> {
  assert.equal(resetError?.statusCode,409);
  assert.equal(bulkWriterCreates,writerBefore);
  assert.equal(saved.get('portfolioPositions/pos_A').quantity,7);
});

// Test the exact report authorisation function with simulated Firebase auth.
const stubAuth = {verifyIdToken:async()=>({uid:'portal_U'})};
saved.set('users/portal_U', {uid:'portal_U',role:'investor',status:'active',portalEnabled:true,investorId:'client_A',accessibleInvestorIds:['client_A','client_B']});
saved.set('investors/client_A', {portalUid:'portal_U',portalEnabled:true});
saved.set('investors/client_B', {portalUid:'portal_U',portalEnabled:true});
saved.set('investorAccessMemberships/portal_U__client_B', {uid:'portal_U',investorId:'client_B',status:'active'});
const adminLib = await load('src/lib/server/firebaseAdmin.js', {
  'firebase-admin/app': {applicationDefault:()=>null,cert:()=>null,getApps:()=>[{name:'test'}],initializeApp:()=>({name:'test'})},
  'firebase-admin/auth':{getAuth:()=>stubAuth},
  'firebase-admin/app-check':{getAppCheck:()=>({verifyToken:async()=>({})})},
  'firebase-admin/firestore':{getFirestore:()=>db},
  'firebase-admin/storage':{getStorage:()=>({bucket:()=>({})})},
  'firebase-admin/messaging':{getMessaging:()=>({})}
});
const request=(id)=>({headers:new Headers({'Authorization':'Bearer testtoken',...(id?{'x-growvest-investor-id':id}:{})})});
let portal = await adminLib.verifyAppRequest(request('client_B'));
check('active family membership permits the matching second investor report only',()=>{
  assert.equal(adminLib.canInvestorAccessReport(portal,{investorId:'client_B',status:'completed',investorVisible:true}),true);
  assert.equal(adminLib.canInvestorAccessReport(portal,{investorId:'client_A',status:'completed',investorVisible:true,investorPortalUid:'portal_U'}),false);
});
saved.set('investorAccessMemberships/portal_U__client_B', {uid:'portal_U',investorId:'client_B',status:'inactive'});
let revokedError;
try {await adminLib.verifyAppRequest(request('client_B'));}catch(e){revokedError=e;}
check('revoked membership denies B despite cached accessibleInvestorIds',()=>assert.equal(revokedError?.statusCode,403));
portal = await adminLib.verifyAppRequest(request());
check('original investor A remains authorised after revoking B',()=>{
  assert.equal(adminLib.canInvestorAccessReport(portal,{investorId:'client_A',status:'completed',investorVisible:true}),true);
  assert.equal(adminLib.canInvestorAccessReport(portal,{investorId:'client_B',status:'completed',investorVisible:true,investorPortalUid:'portal_U'}),false);
});
console.log(`Stabilization financial-access fixture: ${checks} checks passed.`);

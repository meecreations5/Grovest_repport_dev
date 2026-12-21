import {test} from 'node:test';import assert from 'node:assert/strict';import {position,aggregate,planPosition,applyMovement,date,registerPurchase} from '../../src/lib/financial-core/engine.mjs';import {parseTables,sourceDate} from '../../src/lib/financial-core/import.mjs';
const row={investorId:'i1',source:'manual',product:'PMS',name:'Example',provider:'Provider',account:'A1',mode:'Lump Sum',date:'2026-12-10',cost:1000,value:1200,units:10,nav:120};const p=position(row);const start='2026-12-10';
test('opening is not a cash movement',()=>assert.equal(planPosition(null,p,'opening',start).openingDate,start));
test('duplicate opening fails',()=>assert.throws(()=>planPosition(p,p,'opening',start)));
test('opening retains source date before commencement',()=>{const r=planPosition(null,{...p,date:'2026-12-09'},'opening',start);assert.equal(r.date,'2026-12-09');assert.equal(r.openingDate,start);});
test('ordinary pre-commencement valuation rejected',()=>assert.throws(()=>planPosition(p,{...p,date:'2026-12-09'},'valuation',start),/precedes/));
test('daily valuation only',()=>assert.equal(planPosition(p,{...p,date:'2026-12-11',nav:130,value:1300},'valuation',start).value,1300));
test('capital change not inferred',()=>assert.throws(()=>planPosition(p,{...p,cost:2000},'valuation',start)));
test('same date conflict rejected',()=>assert.throws(()=>planPosition(p,{...p,value:1300},'valuation',start)));
test('purchase',()=>{const r=applyMovement(p,{type:'purchase',date:start,amount:120,units:1,nav:120,externalRef:'p1'},start);assert.equal(r.next.cost,1120);assert.equal(r.next.value,1320)});
test('partial redemption',()=>{const r=applyMovement(p,{type:'redemption',date:start,amount:240,units:2,nav:120,costReleased:200,externalRef:'r1'},start);assert.equal(r.next.cost,800);assert.equal(r.next.units,8);assert.equal(r.next.value,960)});
test('over redemption',()=>assert.throws(()=>applyMovement(p,{type:'redemption',date:start,amount:1320,units:11,nav:120,costReleased:1000,externalRef:'r1'},start)));
test('full redemption',()=>assert.equal(applyMovement(p,{type:'redemption',date:start,amount:1200,units:10,nav:120,costReleased:1000,externalRef:'r1'},start).next.value,0));
test('invalid date',()=>assert.throws(()=>date('2026-02-30')));
test('source date',()=>assert.equal(sourceDate('13 Nov 26'),'2026-11-13'));
test('manual format',()=>{const t=[['Investor Name','PAN Number','Investment Type','Product / Investment Name','Provider / Platform','Folio / Account / Policy No.','Investment Mode','Investment Date','Invested Amount (₹)','Investment NAV','Units / Quantity','Current NAV / Rate (₹)','Current Value (₹)'],['Example Investor','not stored','PMS','Example','Provider','A1','Lump Sum','2026-01-01',1000,100,10,120,1200]];assert.equal(parseTables([t],'manual',start,{'EXAMPLE INVESTOR':'i1'})[0].value,1200);assert.throws(()=>parseTables([t],'manual',start,{}));});
test('fundbazaar consolidates lots',()=>{const a={...row,source:'fundbazaar',mode:'SIP'};const result=aggregate([a,{...a,mode:'Lump Sum'}]);assert.equal(result.length,1);assert.equal(result[0].cost,2000);assert.equal(result[0].mode,'Both');});
test('manual duplicate rejected',()=>assert.throws(()=>aggregate([row,row])));
test('bad valuation math rejected',()=>assert.throws(()=>position({...row,value:2500})));

test('new purchase records actual cash flow',()=>{const r=registerPurchase(null,row,{date:start,amount:1000,externalRef:'new1'},start);assert.equal(r.transaction.amount,1000);assert.equal(r.next.cost,1000)});
test('new purchase cannot overwrite opening balance',()=>assert.throws(()=>registerPurchase(p,row,{date:start,amount:1000,externalRef:'new1'},start)));
test('new purchase requires matching cost',()=>assert.throws(()=>registerPurchase(null,row,{date:start,amount:800,externalRef:'new1'},start)));
test('new purchase requires evidence reference',()=>assert.throws(()=>registerPurchase(null,row,{date:start,amount:1000},start)));
test('later investor opening date reflects actual source',()=>assert.equal(planPosition(null,{...p,date:'2026-12-12'},'opening',start).openingDate,'2026-12-12'));

test('manual instruction row reports row and product',()=>{const t=[['Investor Name','Investment Type','Product / Investment Name','Provider / Platform','Folio / Account / Policy No.','Investment Mode','Invested Amount (₹)','Units / Quantity','Current NAV / Rate (₹)','Current Value (₹)'],['Example Investor','Select the relevant product as PMS','Fund name to be inputed manually','Provider','A1','Lump Sum',100000,'Column J / Column I','To be entered as per current date','Column L * Column K']];assert.throws(()=>parseTables([t],'manual',start,{'EXAMPLE INVESTOR':'i1'}),/row 2.*Investment Type/);t[1][1]='PMS';t[1][2]='Example Fund';assert.throws(()=>parseTables([t],'manual',start,{'EXAMPLE INVESTOR':'i1'}),/row 2.*Units \/ Quantity/);t[1][7]=1000;t[1][8]=110;assert.throws(()=>parseTables([t],'manual',start,{'EXAMPLE INVESTOR':'i1'}),/row 2.*Current Value/);t[1][9]=110000;assert.equal(parseTables([t],'manual',start,{'EXAMPLE INVESTOR':'i1'})[0].value,110000);t[1][7]='';t[1][8]='';assert.equal(parseTables([t],'manual',start,{'EXAMPLE INVESTOR':'i1'})[0].units,null);});

test('manual discovery validates instructional rows before investor matching',()=>{
 const header=['Investor Name','Investment Type','Product / Investment Name','Provider / Platform','Folio / Account / Policy No.','Investment Mode','Invested Amount (₹)','Units / Quantity','Current NAV / Rate (₹)','Current Value (₹)'];
 const bad=['Example Investor','Select the relevant product as PMS','Example Fund','Provider','A1','Lump Sum',100000,1000,110,110000];
 assert.throws(()=>parseTables([[header,bad]],'manual',start,{},true),/row 2.*Investment Type/);
 const good=[...bad];good[1]='PMS';assert.deepEqual(parseTables([[header,good]],'manual',start,{},true),['EXAMPLE INVESTOR']);
 good[8]='Enter NAV';assert.throws(()=>parseTables([[header,good]],'manual',start,{},true),/row 2.*Current NAV/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {buildInvestorView} from '../../src/lib/financial-core/investor-view.mjs';
test('empty fresh core has no legacy data',()=>{const v=buildInvestorView([],[]);assert.deepEqual(v.positions,[]);assert.deepEqual(v.reports,[]);assert.equal(v.asOfDate,'');});
test('fresh holdings map and show oldest mixed valuation date',()=>{const v=buildInvestorView([{id:'x',name:'MF',value:120,cost:100,units:2,date:'2026-12-10'},{id:'y',value:10,cost:9,date:'2026-12-09'},{id:'closed',value:0,cost:0,units:0}],[]);assert.equal(v.positions.length,2);assert.equal(v.positions[0].currentValue,120);assert.equal(v.asOfDate,'2026-12-09');assert.equal(v.mixedValuationDates,true);});
test('investor sees only completed published reports',()=>{const r=[{id:'a',status:'completed',investorVisible:true,activePublishedVersionId:'v'},{id:'b',status:'completed'},{id:'c',status:'preview'}];assert.deepEqual(buildInvestorView([],r,true).reports.map(x=>x.id),['a']);assert.equal(buildInvestorView([],r).reports.length,2);});

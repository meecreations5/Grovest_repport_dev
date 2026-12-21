import test from 'node:test';
import assert from 'node:assert/strict';
import {directFields,directReady,directPayload,summaryOfPreviews,selectPlans,pendingAmount,nextAction,targetAllocation,directAllocationAmount,selectDirectInvestment} from '../../src/lib/financial-core/withdrawal-experience.mjs';
import {withdrawalExportRows,withdrawalCsv} from '../../src/lib/financial-core/withdrawal-operations.mjs';
import {historicalValuations,historicalValuationObservations} from '../../src/lib/financial-core/historical-valuations.mjs';
import {monthlyReview} from '../../src/lib/financial-core/monthly.mjs';
import {withdrawalTotals} from '../../src/lib/financial-core/withdrawal-planning.mjs';
const date='2026-12-18',h={id:'h',investorId:'qa',product:'Mutual Fund',units:100,cost:10000,value:11000,nav:110,date,openingDate:'2026-12-01',name:'Fund A',entries:[{date:'2026-12-01',units:100,amount:10000,purchaseNav:100}]},form={mode:'amount',date,reference:'REF',amount:'2200',units:'',nav:'',costReleased:'',value:''},shared={purposeId:'purpose-1',evidence:'confirmed',consentDate:date,attested:true,providerConfirmed:true,remarks:'',goalId:'',consentMethod:'email'};
test('amount-first verified mutual fund: no required unit, released cost or duplicate NAV entry',()=>{assert.equal(directFields(h,form).needsCost,false);assert.equal(directFields(h,form).sameDateNav,110);assert.ok(directReady(h,form,shared,date));assert.deepEqual(directPayload(h,form,shared,'qa',date).movement,{type:'redemption',investmentId:'h',date,externalRef:'REF',amount:'2200'});});
test('different NAV date or missing lots requires provider evidence',()=>{assert.equal(directReady(h,{...form,date:'2026-12-19'},shared,date),false);assert.equal(directReady({...h,entries:[]},form,shared,date),false);assert.equal(directReady({...h,entries:[]},{...form,costReleased:'0'},shared,date),true);});
test('PMS value only requires actual proceeds, remaining value and capital; full closes value',()=>{const p={...h,product:'PMS',units:null,nav:null,entries:[]};assert.equal(directReady(p,form,shared,date),false);assert.ok(directReady(p,{...form,value:'9000',costReleased:'2000'},shared,date));assert.equal(directPayload(p,{...form,mode:'full'},shared,'qa',date).movement.value,0);});
test('full and units modes avoid inconsistent gross amount',()=>{assert.equal(directPayload(h,{...form,mode:'full'},shared,'qa',date).movement.amount,undefined);assert.equal(directPayload(h,{...form,mode:'units',units:'20'},shared,'qa',date).movement.units,'20');});
test('consent, provider attestation, bucket and other-purpose evidence are required',()=>{assert.equal(directReady(h,form,{...shared,attested:false},date),false);assert.equal(directReady(h,form,{...shared,providerConfirmed:false},date),false);assert.equal(directReady(h,form,{...shared,purposeId:'purpose-2'},date),false);assert.equal(directReady(h,form,{...shared,purposeId:'purpose-12'},date),false);});
test('combined preview counts only validated rows, not failed/saved/duplicate',()=>{const preview={withdrawal:{amount:2200,costDelta:2000,realisedGainBeforeCharges:200}};assert.deepEqual(summaryOfPreviews([{status:'ready',preview},{status:'ready',preview},{status:'failed',preview},{status:'saved',preview}]),{amount:4400,costDelta:4000,realisedGainBeforeCharges:400});});
test('open versus completed filters preserve search and pending reinvestment',()=>{const a={id:'1',plannedDate:date,status:'awaiting_reinvestment',investmentId:'h',amount:5000,executedAmount:5000,internalReceived:5000,reinvested:1000},b={...a,id:'2',status:'reversed',executedAmount:0,internalReceived:0,reinvested:0};assert.deepEqual(selectPlans([a,b],[h],'open','Fund A').map(p=>p.id),['1']);assert.deepEqual(selectPlans([a,b],[h],'completed').map(p=>p.id),['2']);assert.equal(nextAction(a),'Continue');assert.equal(pendingAmount(a),4000);assert.equal(withdrawalTotals([b]).executedExternal,0);});
test('Excel structured rows and CSV formula escaping',()=>{const p={id:'1',purpose:'=unsafe',plannedDate:date,status:'completed',amount:22,executedAmount:22};assert.equal(withdrawalExportRows([p])[1][1],'=unsafe');assert.ok(withdrawalCsv([p]).includes('"\'=unsafe"'));});
test('voided records are excluded from both historical observations and monthly cash flows',()=>{const opening={investorId:'qa',investmentId:'h',date:'2026-12-01',cost:10000,value:10000,kind:'opening'},wrong={...opening,date,cost:8000,value:8800,voidedAt:'2026-12-20'},t={investorId:'qa',investmentId:'h',type:'redemption',amount:2200,date,voidedAt:'2026-12-20'};const history=historicalValuations([h],[opening,wrong],[t],date,date);assert.equal(history.series[0].withdrawals,0);assert.equal(history.series[0].value,10000);assert.equal(historicalValuationObservations([h],[opening,wrong],[t]).length,1);assert.equal(monthlyReview({month:'2026-12',commencement:'2026-12-01',investorId:'qa',valuations:[opening,wrong],transactions:[t]}).withdrawals,0);});

test('optional target preserves legacy amount entry; ₹1 lakh allocation is exact',()=>{
 assert.equal(targetAllocation('',[null]).balanced,true);
 const s=targetAllocation('100000',[40000,30000,20000,10000]);assert.equal(s.balanced,true);assert.equal(s.allocated,100000);assert.equal(s.difference,0);
});
test('under, excess, incomplete and invalid targets cannot be reviewed',()=>{
 assert.equal(targetAllocation('100000',[30000,40000]).difference,30000);
 assert.equal(targetAllocation('100000',[80000,40000]).difference,-20000);
 assert.equal(targetAllocation('100000',[100000,null]).balanced,false);
 for(const t of ['0','-1','1e4','NaN','1.001','1000000000001'])assert.equal(targetAllocation(t,[100000]).balanced,false);
 assert.equal(targetAllocation('100000',[0,100000]).balanced,false);
 assert.equal(targetAllocation('100000',[]).balanced,false);
});
test('paise tracking handles decimal precision and multiple amounts without float drift',()=>{
 assert.equal(targetAllocation('0.30',['0.10','0.20']).balanced,true);
 assert.equal(targetAllocation('10.01',['10','0.01']).balanced,true);
 assert.equal(targetAllocation('10.01',['10']).difference,.01);
});
test('only actual provider amount or verified same-date NAV used for gross tracking',()=>{
 const r={...form,status:'draft',investmentId:h.id};
 assert.equal(directAllocationAmount(h,r),2200);
 assert.equal(directAllocationAmount(h,{...r,mode:'units',units:'20'}),2200);
 assert.equal(directAllocationAmount(h,{...r,mode:'full'}),11000);
 assert.equal(directAllocationAmount(h,{...r,mode:'full',date:'2026-12-19'}),null);
 assert.equal(directAllocationAmount(h,{...r,mode:'full',date:'2026-12-19',nav:'115'}),11500);
 assert.equal(directAllocationAmount({...h,product:'PMS',units:null},{...r,mode:'full',amount:'12000'}),12000);
 assert.equal(directAllocationAmount({...h,product:'PMS'},{...r,mode:'full',nav:''}),null);
});
test('server validated or recorded gross overrides draft before confirmation, including on retry',()=>{
 const r={...form,investmentId:h.id,status:'ready',preview:{withdrawal:{amount:2210}}};
 assert.equal(directAllocationAmount(h,r),2210);
 assert.equal(targetAllocation('3200',[directAllocationAmount(h,r),1000]).balanced,false);
 assert.equal(directAllocationAmount(undefined,{...r,status:'saved'}),2210);
 assert.equal(directAllocationAmount(h,{...r,status:'duplicate',preview:null}),null);
 assert.equal(targetAllocation('3210',[directAllocationAmount(h,{...r,status:'saved'}),1000]).balanced,true);
});
test('multi-selection reuses empty row, prevents repeated holdings, and caps at 20',()=>{
 let rows=[{key:'empty',investmentId:'',status:'draft'}];
 const a={key:'a',investmentId:'a',status:'draft'};
 rows=selectDirectInvestment(rows,a);assert.deepEqual(rows,[a]);
 assert.equal(selectDirectInvestment(rows,{key:'another',investmentId:'a'}),rows);
 rows=selectDirectInvestment(rows,{key:'b',investmentId:'b',status:'draft'});assert.equal(rows.length,2);
 for(let i=2;i<20;i++)rows=selectDirectInvestment(rows,{key:String(i),investmentId:String(i)});
 assert.equal(rows.length,20);assert.equal(selectDirectInvestment(rows,{key:'overflow',investmentId:'overflow'}),rows);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {withdrawalTotals} from '../../src/lib/financial-core/withdrawal-planning.mjs';
import {cashBalance} from '../../src/lib/financial-core/reallocation.mjs';
test('mixed plans retain external proceeds and pending internal cash in dashboard',()=>{const p={destination:'mixed',status:'awaiting_reinvestment',amount:100,executedAmount:100,externalExecuted:20,internalReceived:80,reinvested:30,reinvestmentAmount:80};assert.deepEqual(withdrawalTotals([p]),{open:1,remaining:0,plannedInternal:50,executedExternal:20,pendingReinvestment:50});});
test('completed external and internal plans are not counted as open commitments',()=>{assert.deepEqual(withdrawalTotals([{status:'completed',destination:'external',executedAmount:25},{status:'completed',destination:'internal',executedAmount:100,internalReceived:100,reinvested:100}]),{open:0,remaining:0,plannedInternal:0,executedExternal:25,pendingReinvestment:0});});
test('pending cash is derived from actual movements, not planned amount',()=>{assert.equal(cashBalance([{cashFlow:'reallocation',type:'redemption',amount:100,externalAmount:20,internalAmount:80},{cashFlow:'reallocation',type:'purchase',amount:30,externalAmount:0,internalAmount:30}]),50);});

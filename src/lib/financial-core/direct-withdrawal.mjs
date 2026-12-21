// A direct withdrawal records a provider-confirmed external redemption, never an instruction to trade.
// All money, cost basis, remaining positions and dates use the same Financial Core movement engine.
import {applyMovement,date,money,number,text} from './engine.mjs';
import {approvePlan,linkRedemption,planLines} from './withdrawal.mjs';
import {planningDetails} from './withdrawal-planning.mjs';

export function directWithdrawalMovement(holding,raw,details,commencement,today) {
 if(!holding||holding.investorId!==details.investorId||holding.id!==raw.investmentId)throw Error('Select a holding belonging to this investor');
 if(raw.type!=='redemption'||details.providerConfirmed!==true)throw Error('Confirm actual provider execution before recording a withdrawal');
 if(!['amount','units','full'].includes(details.mode))throw Error('Select Amount, Units or Full withdrawal');
 const d=date(raw.date);if(d>today)throw Error('Future transaction not allowed');
 const full=details.mode==='full',unitBased=holding.units!==null&&holding.units!==undefined;
 if(!unitBased&&details.mode==='units')throw Error('This is a value-only investment; enter amount or full withdrawal');
 // Do not let supplied amount, units or remaining value override the selected mode.
 const movement={type:'redemption',automatic:true,full,date:d,investmentId:holding.id,externalRef:text(raw.externalRef)};
 if(unitBased){
  const nav=number(text(raw.nav)||(holding.product==='Mutual Fund'&&holding.date===d?holding.nav:null),'actual redemption NAV');
  if(nav<=0)throw Error('Actual redemption NAV must be positive');
  movement.nav=nav;
  if(full||details.mode==='units'){
   movement.units=full?holding.units:number(raw.units,'redeemed units');
   if(movement.units<=0)throw Error('Positive redeemed units required');
   movement.amount=money(movement.units*nav);
   if(text(raw.amount)&&money(number(raw.amount,'confirmed gross amount'))!==movement.amount)throw Error('Confirmed gross amount does not match redeemed units and NAV');
  }else{
   movement.amount=money(number(raw.amount,'gross redemption amount'));
   if(text(raw.units))movement.units=number(raw.units,'confirmed units');
  }
 }else{
  movement.amount=money(number(raw.amount,'provider-confirmed gross redemption amount'));
  // Even a full value-only redemption requires actual proceeds and confirmation of zero remaining value.
  movement.value=number(raw.value,'provider-confirmed remaining value');
  if(full&&movement.value!==0)throw Error('Full withdrawal requires provider-confirmed zero remaining value');
 }
 if(text(raw.costReleased))movement.costReleased=number(raw.costReleased,'released cost');
 const result=applyMovement(holding,movement,commencement);
 const fullyClosed=result.next.cost===0&&result.next.value===0&&(result.next.units===null||result.next.units===0);
 if(full!==fullyClosed)throw Error(full?'Full withdrawal must close the holding':'This closes the holding; select Full withdrawal');
 return result;
}

export function assertNoWithdrawalReservation(plans,holding) {
 // An approved/planned execution remains on its existing workflow. Prevent the direct path from
 // bypassing consent, conflicting full approvals or consuming amounts reserved for reinvestment.
 if(plans.some(p=>['approved','partially_executed','awaiting_reinvestment'].includes(p.status)&&planLines(p).some(l=>l.investmentId===holding.id&&l.executedAmount<l.amount)))
  throw Error('This holding has an existing approved withdrawal or reallocation. Record execution against that plan instead.');
}

export function completedDirectWithdrawal(holding,result,transactionId,details,purposes,goals,today) {
 const t=result.transaction, full=details.mode==='full';
 if(['purpose-4','purpose-5','purpose-6','purpose-9'].includes(details.purposeId))throw Error('Use Plan withdrawal / reallocation for switching or reallocation.');
 // A completed historical transaction is not a future plan. Approval evidence still has to
 // predate or coincide with the recorded execution, and is saved with the completed record.
 const line={investmentId:holding.id,amount:t.amount,executedAmount:0,redemptionType:full?'full':'partial',...(full?{approvedUnits:holding.units??null,approvedCost:holding.cost}:{})};
 const base={investorId:holding.investorId,investmentId:holding.id,amount:t.amount,plannedDate:t.date,status:'requested',executedAmount:0,transactionIds:[],lines:[line]};
 const approved=approvePlan({...base,...planningDetails({...details,destination:'external',lines:[line],targets:[]},[holding],goals,purposes,t.amount)},details,today);
 return {...linkRedemption(approved,t,transactionId,result.next),recordingMode:'direct',providerConfirmed:true};
}

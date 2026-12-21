import {date,money,number,applyMovement,hash,position,registerPurchase,text} from './engine.mjs';
import {checkClassification,DEFAULT_CATALOG} from './catalog.mjs';
import {linkRedemption,planLines} from './withdrawal.mjs';
export const isReallocation=p=>['internal','mixed'].includes(p.destination);
export function reallocationState(p){return {externalExecuted:p.externalExecuted||0,internalReceived:p.internalReceived||0,reinvested:p.reinvested||0,pending:money((p.internalReceived||0)-(p.reinvested||0)),targets:(p.targets||[]).map(t=>({...t,executedAmount:t.executedAmount||0}))};}
export function newDestination(plan,raw,commencement,catalog=DEFAULT_CATALOG){
 const target=plan.targets?.[raw.targetIndex];if(raw.type!=='purchase'||!Number.isInteger(raw.targetIndex)||target?.kind!=='new'||target.investmentId)throw Error('Select a planned new destination');
 const details=raw.newInvestment||{},product=catalog.products.find(p=>p.id===details.product&&p.enabled);if(!product)throw Error('Select an enabled investment product');
 const unitBased=product.valuation==='units_nav'||product.valuation==='units_price'||(product.valuation==='optional_units'&&details.unitBased===true);
 const amount=money(number(raw.amount,'purchase amount')),nav=unitBased?number(raw.nav,'purchase NAV / price'):null;
 if(unitBased&&nav<=0)throw Error('Purchase NAV must be positive');
 const units=unitBased?(text(raw.units)?number(raw.units,'confirmed units'):Math.round(amount/nav*1e8)/1e8):null;
 if(unitBased&&Math.abs(units*nav-amount)>.02)throw Error('Confirmed purchase amount does not match units and purchase NAV');
 const p=position({investorId:plan.investorId,source:'manual',product:product.id,name:target.name,provider:details.provider,account:details.account,code:details.code,mode:raw.investmentMode||'Lump Sum',date:raw.date,cost:amount,value:unitBased?money(units*nav):number(raw.value,'confirmed resulting value'),units,nav});
 checkClassification(p,catalog);return registerPurchase(null,p,raw,commencement);
}
export function executeReallocation(plan,holding,raw,commencement,today,newPurchase=null){
 if(!isReallocation(plan)||!['approved','partially_executed','awaiting_reinvestment'].includes(plan.status))throw Error('Approved reallocation required');
 if(!holding||holding.investorId!==plan.investorId||holding.id!==raw.investmentId)throw Error('Select an investor-owned holding');
 const d=date(raw.date);if(d>today||d<plan.consentDate||(plan.lastMovementDate&&d<plan.lastMovementDate))throw Error('Execution date is outside the confirmed chronological period');
 const state=reallocationState(plan);const m=newPurchase||applyMovement(holding,raw,commencement);const id=hash([holding.investorId,holding.id,m.transaction.externalRef]);
 if((plan.transactionIds||[]).includes(id))throw Error('Transaction already linked');
 let next,transaction;
 if(raw.type==='redemption'){
  const line=planLines(plan).find(l=>l.investmentId===holding.id);if(!line||line.executedAmount>=line.amount)throw Error('Select an outstanding source holding');
  if(line.redemptionType==='full'){
   if(line.approvedCost!==holding.cost||line.approvedUnits!==(holding.units??null))throw Error('Holding cost or units changed after approval; obtain updated consent');
   if(m.next.cost!==0||m.next.value!==0||(m.next.units!==null&&m.next.units!==0))throw Error('Full redemption requires zero remaining holding');
   if(m.transaction.amount!==line.amount){
    // Only an unambiguous all-proceeds instruction may automatically absorb a variance.
    if(plan.destination!=='internal'||state.targets.length!==1||planLines(plan).length!==1||state.internalReceived!==0||state.reinvested!==0||plan.executedAmount!==0||plan.fullProceedsConsent!==true)throw Error('Actual proceeds differ from the approved estimate; updated investor instructions required');
    const revisedAmount=m.transaction.amount;
    plan={...plan,amount:revisedAmount,reinvestmentAmount:revisedAmount,approvedEstimate:plan.amount,lines:planLines(plan).map(l=>({...l,approvedEstimate:l.amount,amount:revisedAmount})),targets:state.targets.map(t=>({...t,approvedEstimate:t.amount,amount:revisedAmount}))};
    state.targets=plan.targets;
   }
  }
  const external=money(number(raw.externalAmount??0,'external proceeds'));const internal=money(m.transaction.amount-external);
  if(external>m.transaction.amount||external>money(plan.externalAmount-state.externalExecuted)||internal>money(plan.reinvestmentAmount-state.internalReceived))throw Error('Confirmed split exceeds approved external or reinvestment balance');
  const linked=linkRedemption({...plan,destination:'external',status:plan.status==='awaiting_reinvestment'?'partially_executed':plan.status},m.transaction,id,m.next);
  next={...linked,destination:plan.destination,externalAmount:plan.externalAmount,reinvestmentAmount:plan.reinvestmentAmount,externalExecuted:money(state.externalExecuted+external),internalReceived:money(state.internalReceived+internal),reinvested:state.reinvested,targets:state.targets};
  transaction={...m.transaction,externalAmount:external,internalAmount:internal};
 }else if(raw.type==='purchase'){
  const i=raw.targetIndex;const target=state.targets[i];if(!Number.isInteger(i)||!target||!(newPurchase?target.kind==='new'&&!target.investmentId:target.kind==='existing'&&target.investmentId===holding.id))throw Error('Select an existing planned destination investment');
  if(m.transaction.amount>state.pending||m.transaction.amount>money(target.amount-target.executedAmount))throw Error('Purchase exceeds confirmed pending cash or approved destination amount');
  state.targets[i]={...target,kind:'existing',investmentId:holding.id,executedAmount:money(target.executedAmount+m.transaction.amount)};
  next={...plan,externalExecuted:state.externalExecuted,internalReceived:state.internalReceived,reinvested:money(state.reinvested+m.transaction.amount),targets:state.targets,transactionIds:[...plan.transactionIds,id]};
  transaction={...m.transaction,externalAmount:0,internalAmount:m.transaction.amount};
 }else throw Error('Unsupported reallocation movement');
 const pending=money(next.internalReceived-next.reinvested);if(next.executedAmount===next.amount)next.status=pending===0&&next.reinvested===next.reinvestmentAmount?'completed':'awaiting_reinvestment';else next.status='partially_executed';
 return {plan:{...next,pendingReinvestment:pending,lastMovementDate:d},holding:m.next,id,transaction:{...transaction,cashFlow:'reallocation'}};
}
export function cashBalance(transactions){let balance=0;for(const t of transactions){if(t.cashFlow!=='reallocation')continue;const amount=t.internalAmount;if(!Number.isFinite(amount)||amount<0||money(amount+(t.externalAmount||0))!==money(t.amount))throw Error('Invalid internal movement evidence');balance=money(balance+(t.type==='redemption'?amount:-amount));}return balance;}

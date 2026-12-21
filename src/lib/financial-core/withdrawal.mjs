import {assertExternalExecution} from './withdrawal-planning.mjs';
import {date,number,money,text} from './engine.mjs';
export function createPlan(raw,holding,today){
 if(!holding||holding.id!==raw.investmentId||holding.investorId!==raw.investorId)throw Error('Holding does not belong to investor');
 const amount=money(number(raw.amount,'planned amount'));if(amount<=0||amount>holding.value)throw Error('Planned amount exceeds available value or is zero');
 const plannedDate=date(raw.plannedDate);if(plannedDate<today)throw Error('Planned date is in the past');
 const purpose=text(raw.purpose);if(!purpose||purpose.length>1000)throw Error('Purpose required');
 return {investorId:holding.investorId,investmentId:holding.id,amount,plannedDate,purpose,status:'requested',executedAmount:0,transactionIds:[]};
}
export function approvePlan(plan,raw,today){
 if(plan.status!=='requested')throw Error('Only a requested withdrawal can be approved');
 const consentMethod=text(raw.consentMethod), evidence=text(raw.evidence), consentDate=date(raw.consentDate);
 if(!['email','whatsapp','phone','meeting','other'].includes(consentMethod)||!evidence||evidence.length>1000||consentDate>today||raw.attested!==true)throw Error('Documented investor consent and attestation required');
 return {...plan,status:'approved',consentMethod,evidence,consentDate,...(raw.fullProceedsConsent===true&&plan.destination==='internal'&&planLines(plan).length===1&&planLines(plan)[0].redemptionType==='full'&&plan.targets?.length===1?{fullProceedsConsent:true}:{})};
}
export function linkRedemption(plan,transaction,transactionId,remainingHolding=null){
 assertExternalExecution(plan);
 if(!['approved','partially_executed'].includes(plan.status))throw Error('Withdrawal must be approved');
 if(!transaction||transaction.voidedAt||transaction.type!=='redemption'||transaction.investorId!==plan.investorId||!planLines(plan).some(l=>l.investmentId===transaction.investmentId))throw Error('Confirmed matching redemption required');
 if(transaction.date<plan.consentDate)throw Error('Redemption predates documented approval');
 if(plan.transactionIds.includes(transactionId))throw Error('Transaction already linked');
 const amount=money(number(transaction.amount,'redemption amount'));
 const line=planLines(plan).find(l=>l.investmentId===transaction.investmentId);
 if(line?.redemptionType==='full'){
  if(line.executedAmount||!remainingHolding||remainingHolding.id!==line.investmentId||remainingHolding.investorId!==plan.investorId||remainingHolding.value!==0||remainingHolding.cost!==0||(remainingHolding.units!==null&&remainingHolding.units!==0))throw Error('Full redemption requires confirmed zero remaining holding and released cost');
  const revised={...plan,amount:money(plan.amount-line.amount+amount),lines:plan.lines.map(l=>l.investmentId===line.investmentId?{...l,approvedEstimate:l.amount,amount}:l)};
  if(plan.destination==='external')revised.externalAmount=revised.amount;
  const linked=linkRedemption({...revised,lines:revised.lines.map(l=>l.investmentId===line.investmentId?{...l,redemptionType:'partial'}:l)},transaction,transactionId);return {...linked,lines:linked.lines.map(l=>l.investmentId===line.investmentId?{...l,redemptionType:'full'}:l)};
 }
 const executedAmount=money(plan.executedAmount+amount);
 if(!canLink(plan,transaction)||executedAmount>plan.amount)throw Error('Redemption exceeds remaining approved amount');
 return {...plan,...(plan.lines?{lines:plan.lines.map(l=>l.investmentId===transaction.investmentId?{...l,executedAmount:money(l.executedAmount+amount)}:l)}:{}),executedAmount,transactionIds:[...plan.transactionIds,transactionId],status:executedAmount===plan.amount?'completed':'partially_executed'};
}
export function cancelPlan(plan){if(!['requested','approved','partially_executed'].includes(plan.status))throw Error('Plan cannot be cancelled');return {...plan,status:plan.executedAmount?'partially_executed_closed':'cancelled'};}

// Single-holding plans remain readable without migration.
export function planLines(plan){return plan.lines||[{investmentId:plan.investmentId,amount:plan.amount,executedAmount:plan.executedAmount||0}];}
export function createMultiPlan(raw,holdings,today){
 if(!Array.isArray(raw.lines)||raw.lines.length<1||raw.lines.length>20)throw Error('Select 1 to 20 investments');
 const seen=new Set();const lines=raw.lines.map(line=>{if(seen.has(line.investmentId))throw Error('Select each investment only once');seen.add(line.investmentId);const holding=holdings.find(h=>h.id===line.investmentId);const type=line.redemptionType||'partial';if(!['partial','full'].includes(type))throw Error('Invalid redemption type');const p=createPlan({...raw,investmentId:line.investmentId,amount:type==='full'?holding?.value:line.amount},holding,today);return {investmentId:p.investmentId,amount:p.amount,executedAmount:0,...(line.redemptionType?{redemptionType:type}:{})};});
 const base=createPlan({...raw,investmentId:lines[0].investmentId,amount:lines[0].amount},holdings.find(h=>h.id===lines[0].investmentId),today);
 return {...base,lines,amount:money(lines.reduce((n,l)=>n+l.amount,0))};
}
export function canLink(plan,t){const line=planLines(plan).find(l=>l.investmentId===t.investmentId);return !!line&&t.investorId===plan.investorId&&t.type==='redemption'&&t.date>=plan.consentDate&&t.amount>0&&money(t.amount)<=money(line.amount-line.executedAmount);}

// Recover a previously recorded external redemption using exact provider evidence.
// Never apply another holding movement in this path.
export function recoverRedemption(plan, transaction, transactionId, holding, raw, planId){
 if(!transaction||transaction.voidedAt||transaction.type!=='redemption'||transaction.investorId!==plan.investorId||transaction.investmentId!==raw.investmentId||transaction.externalRef!==text(raw.externalRef)||transaction.date!==date(raw.date)||money(transaction.amount)!==money(number(raw.amount,'actual redemption amount'))||transaction.cashFlow==='reallocation'||transaction.internal===true||transaction.flow==='internal'||transaction.flowType==='internal'||transaction.reallocationId)throw Error('Existing transaction reference does not match this external redemption');
 if(transaction.withdrawalPlanId){if(transaction.withdrawalPlanId===planId&&plan.transactionIds.includes(transactionId))return {duplicate:true,plan};throw Error('Transaction already belongs to a withdrawal plan');}
 const line=planLines(plan).find(l=>l.investmentId===transaction.investmentId);
 if(!line)throw Error('Transaction does not belong to this withdrawal');
 if(line.redemptionType==='full'&&(!holding||holding.date!==transaction.date||line.approvedCost!==transaction.costDelta||line.approvedUnits!==(transaction.units??null)))throw Error('Cannot verify the original full redemption from the recorded transaction and holding');
 return {duplicate:false,plan:linkRedemption(plan,transaction,transactionId,holding)};
}

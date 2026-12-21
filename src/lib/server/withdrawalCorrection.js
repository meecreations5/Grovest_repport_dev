import {getFinancialCoreDb,FC_COLLECTIONS as C} from './financialCoreDb';
import {reversalPreview,fingerprint} from '../financial-core/withdrawal-correction.mjs';
import {hash} from '../financial-core/engine.mjs';
export async function reverseWithdrawal(actor,raw){
 if(actor.role!=='super_admin')throw Error('Super administrator required');
 if(!/^[a-f0-9]{64}$/.test(raw.planId||'')||typeof raw.investorId!=='string'||!raw.investorId||raw.investorId.includes('/'))throw Error('Invalid withdrawal');
 const db=getFinancialCoreDb(),ref=(k,id)=>db.collection(C[k]).doc(id);
 return db.runTransaction(async tx=>{
  const pd=await tx.get(ref('withdrawals',raw.planId));const plan={...pd.data(),id:raw.planId};
  if(!pd.exists||plan.investorId!==raw.investorId||plan.status!=='completed'||plan.correctionVersion!==1||!plan.operationId||!plan.transactionIds?.[0])throw Error('Withdrawal is not eligible for reversal');
  const ad=await tx.get(ref('auditLogs',plan.operationId));const audit=ad.data();
  if(!ad.exists||!audit.valuationId||!plan.investmentId)throw Error('Original withdrawal evidence is incomplete');
  const [hd,td,vd,ud]=await Promise.all([tx.get(ref('investments',plan.investmentId)),tx.get(ref('transactions',plan.transactionIds[0])),tx.get(ref('valuations',audit.valuationId)),tx.get(ref('uploads',plan.operationId))]);
  if(!hd.exists||!td.exists||!vd.exists||!ud.exists)throw Error('Original withdrawal evidence is incomplete');
  const q=(c,k,v,n=5001)=>tx.get(db.collection(c).where(k,'==',v).limit(n));
  const snaps=await Promise.all([q(C.transactions,'investmentId',plan.investmentId),q(C.valuations,'investmentId',plan.investmentId),q(C.withdrawals,'investorId',plan.investorId),q(C.monthlyReports,'investorId',plan.investorId),q('monthlyReports','investorId',plan.investorId)]);
  if(snaps.some(s=>s.size>5000))throw Error('History exceeds safe correction limit');
  const [transactions,valuations,plans,...reports]=snaps.map(s=>s.docs.map(d=>({...d.data(),id:d.id})));
  const result=reversalPreview({plan,holding:hd.data(),audit,transaction:td.data(),valuation:vd.data(),transactions,valuations,plans,reports:reports.flat(),reason:raw.reason});
  if(raw.preview===true)return result;
  if(raw.confirmation!=='REVERSE'||raw.previewId!==result.previewId)throw Error('Review the exact reversal before confirming');
  const stamp=new Date().toISOString(),id=hash(['withdrawal_reverse',raw.planId]),reason=raw.reason.trim();
  // Restore precisely the prior holding, with a new modification timestamp.
  tx.set(ref('investments',plan.investmentId),{...audit.holdingBefore,updatedAt:stamp});
  const mark={voidedAt:stamp,voidedBy:actor.uid,reversalId:id};
  tx.update(ref('transactions',plan.transactionIds[0]),mark);tx.update(ref('valuations',audit.valuationId),mark);
  tx.update(ref('uploads',plan.operationId),{reversedAt:stamp,reversalId:id});
  tx.update(ref('withdrawals',raw.planId),{status:'reversed',reversedAmount:plan.executedAmount,executedAmount:0,lines:(plan.lines||[]).map(l=>({...l,executedAmount:0})),reversedAt:stamp,reversalId:id,correctionReason:reason,restoredFingerprint:fingerprint({...audit.holdingBefore,updatedAt:stamp}),updatedAt:stamp,updatedBy:actor.uid});
  tx.create(ref('auditLogs',id),{kind:'withdrawal_reverse',planId:raw.planId,investorId:plan.investorId,transactionId:plan.transactionIds[0],reason,originalTransaction:td.data(),originalValuation:vd.data(),createdAt:stamp,actorUid:actor.uid});
  return {...result,reversed:true};
 });
}

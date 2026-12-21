// Only a latest, independently recorded external withdrawal can be reversed.
// The original transaction and valuation remain in the audit ledger.
import {hash} from './engine.mjs';
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
export const fingerprint=v=>hash(sorted(v));
export function reversalPreview({plan,holding,audit,transaction,valuation,transactions,valuations,plans,reports,reason}){
 if(typeof reason!=='string'||reason.trim().length<5||reason.length>500)throw Error('Enter a correction reason of 5 to 500 characters');
 if(plan.status!=='completed'||plan.recordingMode!=='direct'||plan.correctionVersion!==1||!audit?.holdingBefore||!audit?.holdingAfter||audit.planId!==plan.id||audit.transactionId!==plan.transactionIds?.[0])throw Error('Only independently recorded FC 1.4.9.7 withdrawals can be reversed');
 if(transaction?.withdrawalPlanId!==plan.id||transaction.voidedAt||transaction.type!=='redemption'||transaction.cashFlow==='reallocation'||valuation?.operationId!==plan.operationId||valuation.voidedAt||holding?.investorId!==plan.investorId||transaction.investmentId!==holding.id||valuation.investmentId!==holding.id)throw Error('Original withdrawal evidence is incomplete');
 if(fingerprint(holding)!==fingerprint(audit.holdingAfter))throw Error('Holding changed after withdrawal; contact administrator for ledger review');
 if(transactions.some(t=>t.id!==audit.transactionId&&!t.voidedAt&&(t.date>transaction.date||!t.createdAt||t.createdAt>=audit.createdAt))||valuations.some(v=>v.id!==audit.valuationId&&!v.voidedAt&&(v.date>transaction.date||!v.recordedAt||v.recordedAt>=audit.createdAt)))throw Error('Later or ambiguous ledger activity exists; reversal blocked');
 if(plans.some(p=>p.id!==plan.id&&!['cancelled','reversed'].includes(p.status)&&((p.lines||[{investmentId:p.investmentId}]).some(l=>l.investmentId===holding.id)||(p.targets||[]).some(t=>t.investmentId===holding.id))&&(['requested','approved','partially_executed','awaiting_reinvestment'].includes(p.status)||!p.updatedAt||p.updatedAt>=audit.createdAt)))throw Error('A dependent withdrawal or reallocation exists; reversal blocked');
 if(reports.some(r=>{const m=String(r.month||r.reportMonthKey||r.statementDate||'').slice(0,7);return !/^\d{4}-\d{2}$/.test(m)||m>=transaction.date.slice(0,7);}))throw Error('A report exists for an affected month; review reports before correction');
 return {previewId:fingerprint([plan,holding,audit,transaction,valuation,reason.trim()]),currentValue:holding.value,restoredValue:audit.holdingBefore.value,restoredCost:audit.holdingBefore.cost};
}

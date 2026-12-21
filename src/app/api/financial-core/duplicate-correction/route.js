import {NextResponse} from 'next/server';
import {verifyStaffRequest,AppRequestError,appRequestErrorStatus} from '@/lib/server/firebaseAdmin';
import {getFinancialCoreDb,FC_COLLECTIONS as C} from '@/lib/server/financialCoreDb';
import {planDuplicateCorrection} from '@/lib/financial-core/holding-identity.mjs';
import {resetFingerprint,withdrawalDependencies} from '@/lib/financial-core/reset.mjs';
export const runtime='nodejs';
export async function POST(request){try{
 const actor=await verifyStaffRequest(request);if(actor.role!=='super_admin')throw new AppRequestError('Super Admin required',403);
 const b=await request.json(),id=b.investorId;
 if(typeof id!=='string'||!id||id.includes('/')||id.length>128||![b.keeperId,b.duplicateId].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||b.keeperId===b.duplicateId)throw Error('Select an original and a duplicate holding.');
 const db=getFinancialCoreDb();
 const result=await db.runTransaction(async tx=>{
  const pair=await Promise.all([b.keeperId,b.duplicateId].map(i=>tx.get(db.collection(C.investments).doc(i))));
  if(pair.some(d=>!d.exists||d.data().investorId!==id))throw Error('Both holdings must belong to this investor.');
  const [keeper,duplicate]=pair.map(d=>({...d.data(),id:d.id}));
  const sets={};for(const k of ['valuations','transactions','goalAllocations','sipPlans','withdrawals','monthlyReports']){
   const q=await tx.get(db.collection(C[k]).where('investorId','==',id).limit(4001));
   if(q.size>4000)throw Error('History exceeds safe correction limit; no changes made.');
   sets[k]=q.docs;
  }
  const ids=new Set([keeper.id,duplicate.id]);
  const vals=sets.valuations.filter(d=>ids.has(d.data().investmentId));
  const moving=vals.filter(d=>d.data().investmentId===duplicate.id);
  // Preserve original allocations and ledger; never remove a duplicate carrying independent activity.
  const deps=[...sets.transactions.filter(d=>d.data().investmentId===duplicate.id),...sets.goalAllocations.filter(d=>d.data().investmentId===duplicate.id),...sets.sipPlans.filter(d=>d.data().investmentId===duplicate.id),...sets.withdrawals.filter(d=>withdrawalDependencies(d.data()).includes(duplicate.id)),...sets.monthlyReports];
  const planned=planDuplicateCorrection(keeper,duplicate,vals.map(d=>d.data()),deps);
  const ops=[...new Set(moving.map(d=>d.data().operationId).filter(Boolean))];
  if(ops.length+moving.length>390)throw Error('Correction exceeds safe atomic write limit.');
  const uploads=[];for(const op of ops){const u=await tx.get(db.collection(C.uploads).doc(op));if(u.exists)uploads.push(u);}
  const previewId=resetFingerprint([...pair,...vals,...uploads,...sets.transactions,...sets.goalAllocations,...sets.sipPlans,...sets.withdrawals,...sets.monthlyReports]);
  const summary={previewId,keeperId:keeper.id,duplicateId:duplicate.id,beforeValue:planned.beforeValue,afterValue:planned.afterValue,valuationRecords:moving.length,uploads:uploads.length,latestDate:planned.holding.date};
  if(b.preview===true)return summary;
  if(b.previewId!==previewId||b.confirmation!=='CORRECT'||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500)throw Error('Review a fresh preview, enter a reason and type CORRECT.');
  const stamp=new Date().toISOString();
  tx.set(pair[0].ref,{...planned.holding,updatedAt:stamp});
  for(const d of moving)tx.update(d.ref,{investmentId:keeper.id,correctedFromInvestmentId:duplicate.id,correctedAt:stamp});
  for(const u of uploads){const old=u.data();if(Array.isArray(old.investmentIds)){const investmentIds=[...new Set(old.investmentIds.map(i=>i===duplicate.id?keeper.id:i))];tx.update(u.ref,{investmentIds,duplicateCorrected:true});}else tx.update(u.ref,{duplicateCorrected:true});}
  tx.delete(pair[1].ref);
  tx.create(db.collection(C.auditLogs).doc(),{kind:'duplicate_holding_correction',investorId:id,keeperId:keeper.id,duplicateId:duplicate.id,before:{keeper,duplicate},after:planned.holding,valuationRecords:moving.length,reason:b.reason.trim(),actorUid:actor.uid,createdAt:stamp});
  return {...summary,corrected:true};
 });return NextResponse.json(result);
}catch(e){return NextResponse.json({error:e instanceof AppRequestError?e.message:e.code?'Unable to safely correct duplicate. No partial correction was committed.':e.message},{status:appRequestErrorStatus(e,400)});}}

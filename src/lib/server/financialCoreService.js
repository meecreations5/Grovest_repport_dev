import {fingerprint} from '../financial-core/withdrawal-correction.mjs';
import {valuationChangeWarnings} from '../financial-core/financial-validation.mjs';
import {directWithdrawalMovement,completedDirectWithdrawal,assertNoWithdrawalReservation} from '../financial-core/direct-withdrawal.mjs';
import {resolveHolding,sameInstrument,canonicalHolding} from '../financial-core/holding-identity.mjs';
import {linkRedemption,planLines,recoverRedemption} from '../financial-core/withdrawal.mjs';
import {goalMaster,validateAllocations} from '../financial-core/allocations.mjs';
import {DEFAULT_CATALOG,validateCatalog,checkClassification} from '../financial-core/catalog.mjs';
import { getFinancialCoreDb, FC_COLLECTIONS as C } from './financialCoreDb';
import { aggregate, hash, date, planPosition, applyMovement, registerPurchase } from '../financial-core/engine.mjs';
import { classifyUpload } from '../financial-core/operations.mjs';
import { resetEpochId } from '../financial-core/reset.mjs';
import { planConfirmedAdditions, planNewHoldingPurchases, assertStablePurchaseDates } from '../financial-core/purchase-intelligence.mjs';
const db=getFinancialCoreDb();
const ref=(c,id)=>db.collection(C[c]).doc(id);
const now=()=>new Date().toISOString();
export async function commitFinancialCore(actor, body, preview=false, archive=null){
 const commencement=date(body.commencement); const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(commencement>today)throw Error('Future commencement is not allowed');
 const kind=body.kind;if(!['opening','valuation','movement','purchase','auto'].includes(kind))throw Error('Unsupported operation');
 const rows=kind==='movement'?[]:aggregate(body.rows||[]);if(kind==='purchase'&&rows.length!==1)throw Error('New purchase requires exactly one holding');
 if(kind!=='movement'&&(!rows.length||rows.length>100))throw Error('Enter 1–100 consolidated holdings per batch');
 if(rows.some(r=>r.date>today))throw Error('Future valuation not allowed');
 const hasGoal=Object.prototype.hasOwnProperty.call(body,'goalId');if(hasGoal&&(!['opening','purchase'].includes(kind)||rows.length!==1||rows[0].source!=='manual'||typeof body.goalId!=='string'))throw Error('Goal assignment is only available for a new manual investment');
 const operationKey=[kind,commencement,kind==='movement'?body.movement:kind==='purchase'?[rows,body.movement]:rows];if(hasGoal)operationKey.push(body.goalId);const planId=body.withdrawalPlanId;if(planId!==undefined){if(kind!=='movement'||body.movement?.type!=='redemption'||typeof planId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(planId))throw Error('Invalid withdrawal execution request');operationKey.push(planId);}
 const direct=body.directWithdrawal;
 if(direct!==undefined){if(!direct||typeof direct!=='object'||Array.isArray(direct)||planId!==undefined||kind!=='movement'||body.movement?.type!=='redemption'||typeof direct.investorId!=='string'||!direct.investorId||direct.investorId.includes('/')||direct.investorId.length>128)throw Error('Invalid direct withdrawal request');operationKey.push('direct-withdrawal',direct);}
 return db.runTransaction(async tx=>{
  const catalogDoc=await tx.get(ref('settings','catalog'));const catalog=catalogDoc.exists?validateCatalog(catalogDoc.data().catalog):DEFAULT_CATALOG;const setting=await tx.get(ref('settings','core'));const epochs=[];for(const id of [...new Set(rows.map(r=>r.investorId))].sort()){const epoch=await tx.get(ref('settings',resetEpochId(id)));if(epoch.exists)epochs.push([id,epoch.data().generation]);}const operationId=hash(epochs.length?[...operationKey,epochs]:operationKey);const prior=await tx.get(ref('uploads',operationId));
  if(setting.exists&&setting.data().commencement!==commencement)throw Error('Commencement is locked to '+setting.data().commencement);
  if(!setting.exists&&!['opening','auto'].includes(kind))throw Error('Register opening balances first');
  if(prior.exists)return {duplicate:true,operationId,rows:[]};
  // Read each investor's existing holdings within the transaction, preserving legacy document IDs.
  const existingByInvestor=new Map(), resolvedIds=new Set();
  for(const investorId of new Set(rows.map(r=>r.investorId))){
   const snapshot=await tx.get(db.collection(C.investments).where('investorId','==',investorId).limit(5001));
   if(snapshot.size>5000)throw Error('Holding history exceeds safe matching limit');
   existingByInvestor.set(investorId,snapshot.docs.map(d=>({...d.data(),id:d.id})));
  }
  const resolved=rows.map((raw,i)=>{
   if(rows.slice(0,i).some(previous=>sameInstrument(previous,raw)))throw Error('Multiple upload rows identify the same investment: '+raw.name);
   const match=resolveHolding(raw,existingByInvestor.get(raw.investorId)||[]);
   if(resolvedIds.has(match.row.id))throw Error('Multiple upload rows match the same existing holding: '+match.row.name);
   resolvedIds.add(match.row.id);return match;
  });
  for(const {row,current} of resolved){if(!current&&(await tx.get(ref('investments',row.id))).exists)throw Error('Holding changed during matching; preview again');}
  let changes=[],movement=null, before=[],rowKinds=[], importedTransactions=[], correctionPlan=null, correctionOriginal=null;
  if(kind==='purchase'){
   const {row,current}=resolved[0];before.push(current);
   checkClassification(row,catalog);movement=registerPurchase(current,row,body.movement||{},commencement);
   movement.id=hash([row.investorId,row.id,movement.transaction.externalRef]);
   if((await tx.get(ref('transactions',movement.id))).exists)throw Error('External transaction reference already recorded');
   changes=[movement.next];
  }else if(kind==='movement'){
   const m=body.movement||{};if(!/^[a-f0-9]{64}$/.test(m.investmentId||''))throw Error('Invalid investment ID');if(date(m.date)>today)throw Error('Future transaction not allowed');
   const old=await tx.get(ref('investments',m.investmentId));if(!old.exists)throw Error('Holding not found');
   // Check the provider reference before calculating a second redemption.
   if(planId){
    const holding=old.data(), reference=String(m.externalRef??'').trim();
    if(!reference||reference.length>200)throw Error('Confirmed external transaction reference required');
    const trId=hash([holding.investorId,holding.id,reference]), existingTr=await tx.get(ref('transactions',trId));
    if(existingTr.exists){
     const planDoc=await tx.get(ref('withdrawals',planId));if(!planDoc.exists)throw Error('Withdrawal plan not found');
     const investor=await tx.get(db.collection('investors').doc(holding.investorId));if(!investor.exists||investor.data().isDeleted||investor.data().status==='inactive'||['deleted','disabled'].includes(investor.data().lifecycleStatus))throw Error('Investor not active');
     const recorded=existingTr.data(), recovered=recoverRedemption(planDoc.data(),recorded,trId,holding,m,planId);
     if(recovered.duplicate)return {duplicate:true,operationId,rows:[]};
     const previewId=hash(['existing-redemption',operationId,holding,recorded,planDoc.data()]);
     if(preview)return {operationId,previewId,alreadyRecorded:true,rows:[holding]};
     if(body.previewId!==previewId)throw Error('Preview this exact operation before confirmation');
     const stamp=now();tx.update(ref('transactions',trId),{withdrawalPlanId:planId});tx.set(ref('withdrawals',planId),{...recovered.plan,updatedAt:stamp,updatedBy:actor.uid});
     tx.create(ref('auditLogs',operationId),{kind:'withdrawal_auto_link',investorId:holding.investorId,withdrawalPlanId:planId,transactionId:trId,createdAt:stamp,actorUid:actor.uid});
     return {operationId,alreadyRecorded:true,rows:[holding]};
    }
   }
   if(m.type==='purchase'&&m.investmentMode)checkClassification({...old.data(),mode:m.investmentMode},catalog,old.data());before.push(old.data());const holding=canonicalHolding({...old.data(),id:old.id});movement=direct?directWithdrawalMovement(holding,m,direct,commencement,today):applyMovement(holding,m,commencement);const trId=hash([movement.transaction.investorId,movement.transaction.investmentId,movement.transaction.externalRef]);
   const priorTransaction=await tx.get(ref('transactions',trId));
   if(direct?.correctionOf){
    if(actor.role!=='super_admin'||!/^[a-f0-9]{64}$/.test(direct.correctionOf))throw Error('Super administrator correction required');
    correctionPlan=await tx.get(ref('withdrawals',direct.correctionOf));correctionOriginal=priorTransaction.data();
    if(!correctionPlan.exists||correctionPlan.data().status!=='reversed'||correctionPlan.data().correctedByPlanId||correctionPlan.data().investorId!==holding.investorId||correctionPlan.data().investmentId!==holding.id||correctionPlan.data().transactionIds?.[0]!==trId||!correctionOriginal?.voidedAt||correctionOriginal.withdrawalPlanId!==direct.correctionOf)throw Error('Select an uncorrected reversed withdrawal and its original provider reference');
    if(fingerprint(old.data())!==correctionPlan.data().restoredFingerprint)throw Error('Holding changed after reversal; correction blocked');
    const reportQueries=await Promise.all([C.monthlyReports,'monthlyReports'].map(c=>tx.get(db.collection(c).where('investorId','==',holding.investorId).limit(5001))));
    if(reportQueries.some(q=>q.size>5000||q.docs.some(d=>{const r=d.data(),month=String(r.reportMonthKey||r.month||r.statementDate||'').slice(0,7);return !/^\d{4}-\d{2}$/.test(month)||month>=m.date.slice(0,7)||month>=correctionOriginal.date.slice(0,7);})))throw Error('An affected report exists; correction blocked');
   }else if(priorTransaction.exists)throw Error('External transaction reference already recorded');movement.id=trId;changes=[movement.next];
  }else{for(const {row,current} of resolved){before.push(current);checkClassification(row,catalog,current);if(kind==='auto'){assertStablePurchaseDates(current,row);const additions=current?planConfirmedAdditions(current,row,commencement):planNewHoldingPurchases(row,commencement);if(additions){const existing=await tx.get(db.collection(C.transactions).where('investmentId','==',row.id).limit(5001));if(existing.size>5000)throw Error('Transaction history exceeds supported limit');const recorded=existing.docs.map(d=>d.data());for(const t of additions.transactions){if(recorded.some(r=>r.type==='purchase'&&r.date===t.date))throw Error('Purchase already recorded or ambiguous; review transaction history before upload');const id=hash([t.investorId,t.investmentId,t.externalRef]);if((await tx.get(ref('transactions',id))).exists)throw Error('Purchase reference already recorded');importedTransactions.push({id,transaction:t});}changes.push(additions.position);rowKinds.push(current?'confirmed purchases':'new confirmed purchases');}else{const planned=classifyUpload(current,row,commencement);changes.push(planned.position);rowKinds.push(planned.kind);}}else changes.push(planPosition(current,row,kind,commencement));}}
  let withdrawal=null,withdrawalBefore=null;if(planId){const p=await tx.get(ref('withdrawals',planId));if(!p.exists)throw Error('Withdrawal plan not found');withdrawalBefore=p.data();const line=planLines(withdrawalBefore).find(l=>l.investmentId===movement.transaction.investmentId);if(line?.redemptionType==='full'&&(line.approvedCost!==before[0]?.cost||line.approvedUnits!==(before[0]?.units??null)))throw Error('Holding changed since full redemption approval; cancel and replan');withdrawal=linkRedemption(withdrawalBefore,movement.transaction,movement.id,movement.next);}
  let directPlanId=null;
  if(direct){
   const holding=canonicalHolding({...before[0],id:movement.transaction.investmentId});
   const investor=await tx.get(db.collection('investors').doc(holding.investorId));
   if(!investor.exists||investor.data().isDeleted||investor.data().status==='inactive'||['deleted','disabled'].includes(investor.data().lifecycleStatus))throw Error('Investor not active');
   const plans=await tx.get(db.collection(C.withdrawals).where('investorId','==',holding.investorId).limit(501));
   if(plans.size>500)throw Error('Too many withdrawal plans to verify existing commitments');
   assertNoWithdrawalReservation(plans.docs.map(d=>d.data()),holding);
   directPlanId=hash(['direct-withdrawal',movement.id,...(direct.correctionOf?[direct.correctionOf]:[])]);
   if((await tx.get(ref('withdrawals',directPlanId))).exists)throw Error('Withdrawal already recorded');
   withdrawal={...completedDirectWithdrawal(holding,movement,movement.id,direct,catalog.withdrawalPurposes,goalMaster(investor.data()),today),correctionVersion:1,operationId,providerReference:movement.transaction.externalRef,...(direct.correctionOf?{correctionOf:direct.correctionOf}:{})};
  }
  const linkedPlanId=directPlanId||planId;
  let goalAllocation=null;for(const investorId of new Set(changes.map(r=>r.investorId))){const inv=await tx.get(db.collection('investors').doc(investorId));if(!inv.exists||inv.data().isDeleted||inv.data().status==='inactive'||['deleted','disabled'].includes(inv.data().lifecycleStatus))throw Error('Investor is not active: '+investorId);if(hasGoal){const p=changes[0];const existing=await tx.get(ref('goalAllocations',p.id));if(existing.exists)throw Error('Existing allocation found; review before creating investment');goalAllocation={investorId,investmentId:p.id,allocations:validateAllocations(body.goalId?[{goalId:body.goalId,percentage:100}]:[],goalMaster(inv.data()))};}}
  if(importedTransactions.length+changes.length*2+4>450)throw Error('Split this upload into smaller batches');
  const previewId=hash([operationId,before,importedTransactions,catalogDoc.data()?.revision||0,...(hasGoal?[goalAllocation]:[]),...(planId?[withdrawalBefore]:[]),...(direct?[withdrawal]:[])]);
  if(preview)return {operationId,previewId,transactions:importedTransactions.map(t=>t.transaction),...(kind==='auto'?{valuationWarnings:changes.flatMap((p,i)=>valuationChangeWarnings(before[i],p))}:{}),...(direct?{withdrawal:movement.transaction,withdrawalPlanId:directPlanId}:{}),rows:changes.map((p,i)=>({...p,operation:rowKinds[i]||kind}))};
  if(body.previewId!==previewId)throw Error('Preview this exact operation before confirmation');
  if(archive&&archive.operationId!==operationId)throw Error("Upload changed; preview again");
  const stamp=now();if(goalAllocation)tx.create(ref('goalAllocations',goalAllocation.investmentId),{...goalAllocation,updatedAt:stamp,updatedBy:actor.uid});if(!setting.exists)tx.create(ref('settings','core'),{commencement,createdAt:stamp,createdBy:actor.uid});
  for(const [i,p] of changes.entries()){tx.set(ref('investments',p.id),{...p,updatedAt:stamp});tx.set(ref('valuations',hash([p.id,p.date,operationId])),{investmentId:p.id,investorId:p.investorId,date:p.date,value:p.value,cost:p.cost,units:p.units,nav:p.nav,kind:rowKinds[i]||kind,operationId,recordedAt:stamp});}
  for(const t of importedTransactions)tx.create(ref('transactions',t.id),{...t.transaction,createdAt:stamp,createdBy:actor.uid});
  if(movement){const record={...movement.transaction,...(linkedPlanId?{withdrawalPlanId:linkedPlanId}:{}),createdAt:stamp,createdBy:actor.uid};if(correctionPlan){tx.set(ref('transactions',movement.id),record);tx.update(ref('withdrawals',direct.correctionOf),{correctedByPlanId:directPlanId,updatedAt:stamp,updatedBy:actor.uid});}else tx.create(ref('transactions',movement.id),record);}
  if(withdrawal){const record={...withdrawal,updatedAt:stamp,updatedBy:actor.uid};if(direct)tx.create(ref('withdrawals',linkedPlanId),{...record,createdAt:stamp,createdBy:actor.uid});else tx.set(ref('withdrawals',linkedPlanId),record);}
  tx.create(ref('uploads',operationId),{kind,count:changes.length,investmentIds:changes.map(p=>p.id),investorIds:[...new Set(changes.map(p=>p.investorId))],source:changes.every(p=>p.source===changes[0].source)?changes[0].source:"mixed",valuationDate:changes.map(p=>p.date).sort().at(-1),valuationFrom:changes.map(p=>p.date).sort()[0],...(archive?{archive:{name:archive.name,path:archive.path,sha256:archive.sha256,size:archive.size},...(archive.validationReview?{validationReview:archive.validationReview}:{})}:{}),createdAt:stamp,createdBy:actor.uid});tx.create(ref('auditLogs',operationId),{kind:direct?'withdrawal_direct':kind,count:changes.length,...(archive?.validationReview?{validationReview:archive.validationReview}:{}),...(linkedPlanId?{withdrawalPlanId:linkedPlanId,transactionId:movement.id}:{}),...(direct?{investorId:movement.transaction.investorId,planId:linkedPlanId,holdingBefore:before[0],holdingAfter:{...changes[0],updatedAt:stamp},valuationId:hash([changes[0].id,changes[0].date,operationId]),...(correctionOriginal?{correctedOriginal:correctionOriginal}: {})}:{}),createdAt:stamp,actorUid:actor.uid});return {operationId,rows:changes,...(direct?{withdrawal:movement.transaction,withdrawalPlanId:directPlanId}:{})};
 });
}

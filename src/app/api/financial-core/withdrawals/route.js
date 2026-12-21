import {resolveHolding} from '@/lib/financial-core/holding-identity.mjs';
import {executeReallocation,isReallocation,reallocationState,newDestination} from '@/lib/financial-core/reallocation.mjs';
import {hash} from '@/lib/financial-core/engine.mjs';
import {validateAllocations} from '@/lib/financial-core/allocations.mjs';
import { NextResponse } from 'next/server';
import { verifyStaffRequest, AppRequestError, appRequestErrorStatus } from '@/lib/server/firebaseAdmin';
import { getFinancialCoreDb, FC_COLLECTIONS as C } from '@/lib/server/financialCoreDb';
import { createMultiPlan,planLines,approvePlan,recoverRedemption,cancelPlan } from '@/lib/financial-core/withdrawal.mjs';
import {DEFAULT_CATALOG,validateCatalog} from '@/lib/financial-core/catalog.mjs';
import {planningDetails,assertExternalExecution} from '@/lib/financial-core/withdrawal-planning.mjs';
import {goalMaster} from '@/lib/financial-core/allocations.mjs';
export const runtime='nodejs';
async function admin(request){const actor=await verifyStaffRequest(request);if(!['admin','super_admin'].includes(actor.role))throw new AppRequestError('Administrator required',403);return actor;}
const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export async function GET(request){try{await admin(request);const investorId=new URL(request.url).searchParams.get('investorId');if(!validId(investorId))throw new AppRequestError('Investor ID required',400);const db=getFinancialCoreDb();const snap=await db.collection(C.withdrawals).where('investorId','==',investorId).limit(501).get();if(snap.size>500)throw new AppRequestError('Too many withdrawal plans',409);const movements=await db.collection(C.transactions).where('investorId','==',investorId).limit(5001).get();if(movements.size>5000)throw new AppRequestError('Transaction list exceeds supported limit',409);const audit=await db.collection(C.auditLogs).where('investorId','==',investorId).limit(2001).get();if(audit.size>2000)throw new AppRequestError('Activity history exceeds workspace limit',409);return NextResponse.json({activity:audit.docs.map(d=>({id:d.id,...d.data()})).filter(e=>e.kind?.startsWith('withdrawal_')).map(e=>({id:e.id,kind:e.kind,planId:e.planId||e.withdrawalPlanId||'',createdAt:e.createdAt,actorUid:e.actorUid})),rows:snap.docs.map(d=>({id:d.id,...d.data()})),redemptions:movements.docs.map(d=>({...d.data(),id:d.id})).filter(t=>t.type==='redemption'&&!t.voidedAt&&!t.withdrawalPlanId)},{headers:{'Cache-Control':'private, no-store'}});}catch(e){return NextResponse.json({error:e instanceof AppRequestError?e.message:'Unable to load withdrawals'},{status:appRequestErrorStatus(e,400)});}}
export async function POST(request){try{const actor=await admin(request);const raw=await request.json();if(!validId(raw.planId))throw new AppRequestError('Unique plan ID required',400);const db=getFinancialCoreDb(),ref=db.collection(C.withdrawals).doc(raw.planId);const result=await db.runTransaction(async tx=>{
 const existing=await tx.get(ref);let plan,transactionRef;
 if(raw.action==='create'){
  if(existing.exists)throw new AppRequestError('Plan already exists',409);
  const lines=raw.lines||[{investmentId:raw.investmentId,amount:raw.amount}];
  if(!validId(raw.investorId)||!Array.isArray(lines)||!lines.length||lines.length>20||lines.some(l=>!l||!validId(l.investmentId)))throw new AppRequestError('Invalid investor or holding ID',400);
  const investor=await tx.get(db.collection('investors').doc(raw.investorId));
  if(!investor.exists||investor.data().isDeleted||investor.data().status==='inactive'||['deleted','disabled'].includes(investor.data().lifecycleStatus))throw new AppRequestError('Investor not active',409);
  const holdings=await Promise.all(lines.map(l=>tx.get(db.collection(C.investments).doc(l.investmentId))));
  const catalogDoc=await tx.get(db.collection(C.settings).doc('catalog'));const catalog=catalogDoc.exists?validateCatalog(catalogDoc.data().catalog):DEFAULT_CATALOG;
  const purpose=catalog.withdrawalPurposes.find(p=>p.id===raw.purposeId&&p.enabled);if(!purpose)throw Error('Select an enabled withdrawal purpose');
  plan=createMultiPlan({...raw,purpose:purpose.label,lines},holdings.filter(h=>h.exists).map(h=>h.data()),today());
  const all=await tx.get(db.collection(C.investments).where('investorId','==',raw.investorId).limit(5001));if(all.size>5000)throw Error('Too many holdings');
  plan={...plan,...planningDetails({...raw,lines},all.docs.map(d=>({...d.data(),id:d.id})),goalMaster(investor.data()),catalog.withdrawalPurposes,plan.amount)};

 }else{
  if(!existing.exists)throw new AppRequestError('Plan not found',404);const current=existing.data();
  if(raw.action==='approve'){
   if(isReallocation(current)&&(!current.targets?.length||current.targets.some(t=>!['existing','new'].includes(t.kind))))throw Error('Select existing or named new destination investments before approval');plan=approvePlan(current,raw,today());
   const investor=await tx.get(db.collection('investors').doc(plan.investorId));
   if(!investor.exists||investor.data().isDeleted||investor.data().status==='inactive'||['deleted','disabled'].includes(investor.data().lifecycleStatus))throw new AppRequestError('Investor not active',409);
   const holdings=await Promise.all(planLines(plan).map(l=>tx.get(db.collection(C.investments).doc(l.investmentId))));
   const other=await tx.get(db.collection(C.withdrawals).where('investorId','==',plan.investorId).limit(501));
   if(other.size>500)throw Error('Too many plans to verify available value');
   for(const line of planLines(plan)){const h=holdings.find(x=>x.id===line.investmentId);const reserved=other.docs.filter(d=>d.id!==raw.planId&&['approved','partially_executed'].includes(d.data().status)).flatMap(d=>planLines(d.data())).filter(l=>l.investmentId===line.investmentId).reduce((n,l)=>n+l.amount-l.executedAmount,0);const conflictingFull=other.docs.filter(d=>d.id!==raw.planId&&['approved','partially_executed'].includes(d.data().status)).flatMap(d=>planLines(d.data())).some(l=>l.investmentId===line.investmentId&&l.executedAmount<l.amount&&l.redemptionType==='full');if(!h?.exists||h.data().investorId!==plan.investorId||conflictingFull||(line.redemptionType==='full'?(reserved>0||h.data().value<=0):line.amount+reserved>h.data().value+0.000001))throw Error('Approved withdrawals exceed available holding value');}
   if(plan.lines)plan={...plan,lines:plan.lines.map(l=>{if(l.redemptionType!=='full')return l;const h=holdings.find(x=>x.id===l.investmentId).data();return {...l,approvedCost:h.cost,approvedUnits:h.units??null};})};
  }
  else if(raw.action==='cancel'){if(isReallocation(current)&&current.executedAmount&&reallocationState(current).pending!==0)throw Error('Complete the confirmed pending reinvestment before closing the remaining instructions');plan=cancelPlan(current);}
  else if(raw.action==='reallocate'){
   const m={...raw.movement};const creating=m.type==='purchase'&&current.targets?.[m.targetIndex]?.kind==='new';if(!creating&&!validId(m.investmentId))throw Error('Invalid holding');
   const inv=await tx.get(db.collection('investors').doc(current.investorId));if(!inv.exists||inv.data().isDeleted||inv.data().status==='inactive'||['deleted','disabled'].includes(inv.data().lifecycleStatus))throw Error('Investor not active');
   const setting=await tx.get(db.collection(C.settings).doc('core'));if(!setting.exists)throw Error('Register opening balances first');
   let purchase=null;
   if(creating){const catalogDoc=await tx.get(db.collection(C.settings).doc('catalog'));purchase=newDestination(current,m,setting.data().commencement,catalogDoc.exists?validateCatalog(catalogDoc.data().catalog):DEFAULT_CATALOG);m.investmentId=purchase.next.id;}
   if(creating){const existing=await tx.get(db.collection(C.investments).where('investorId','==',current.investorId).limit(5001));if(existing.size>5000)throw Error('Too many holdings for safe destination matching');const match=resolveHolding(purchase.next,existing.docs.map(d=>({...d.data(),id:d.id})));if(match.current)throw Error('Destination already exists; use an existing holding plan');}
   const hRef=db.collection(C.investments).doc(m.investmentId),h=await tx.get(hRef);if(creating?h.exists:!h.exists)throw Error(creating?'Destination already exists; use an existing holding plan':'Holding not found');
   const result=executeReallocation(current,creating?purchase.next:h.data(),m,setting.data().commencement,today(),purchase);
   const trRef=db.collection(C.transactions).doc(result.id);if((await tx.get(trRef)).exists)throw Error('Transaction reference already recorded');
   const aRef=db.collection(C.goalAllocations).doc(m.investmentId);let allocation=null;
   if(m.type==='purchase'){
    const target=current.targets[m.targetIndex];const existing=await tx.get(aRef);const old=existing.data()?.allocations||[];
    if(target.allocation==='retain'&&creating){const sourceAllocations=await Promise.all(planLines(current).map(l=>tx.get(db.collection(C.goalAllocations).doc(l.investmentId))));const lists=sourceAllocations.map(a=>validateAllocations(a.data()?.allocations||[],goalMaster(inv.data())));const signature=a=>JSON.stringify(a.map(x=>[x.goalId,x.percentage]).sort());if(lists.some(a=>signature(a)!==signature(lists[0])))throw Error('Source goals differ; select an explicit destination goal or General Wealth in the plan');allocation=lists[0]||[];}
    else if(target.allocation==='retain'){/* Existing target allocation is retained. */}
    else {const desired=validateAllocations(target.allocation==='goal'?[{goalId:target.goalId,percentage:100}]:[],goalMaster(inv.data()));if(!creating&&h.data().value>0&&JSON.stringify(old.map(a=>[a.goalId,a.percentage]))!==JSON.stringify(desired.map(a=>[a.goalId,a.percentage])))throw Error('Destination has existing wealth with a different allocation; assign separately before reinvesting');allocation=desired;}
   }
   const previewId=hash([current,h.data()||null,m,allocation]);if(raw.preview===true)return {previewId,rows:[result.holding],plan:result.plan};if(raw.previewId!==previewId)throw Error('Preview this exact execution before confirming');
   const stamp=new Date().toISOString();plan=result.plan;tx.set(hRef,{...result.holding,updatedAt:stamp});tx.create(trRef,{...result.transaction,withdrawalPlanId:raw.planId,createdAt:stamp,createdBy:actor.uid});tx.create(db.collection(C.valuations).doc(hash([result.id,result.holding.date])),{investmentId:m.investmentId,investorId:current.investorId,date:result.holding.date,value:result.holding.value,cost:result.holding.cost,units:result.holding.units,nav:result.holding.nav,kind:creating?'initial_purchase':'movement',operationId:result.id,recordedAt:stamp});if(allocation!==null)tx.set(aRef,{investorId:current.investorId,investmentId:m.investmentId,allocations:allocation,updatedAt:stamp,updatedBy:actor.uid});
  }
  else if(raw.action==='link'){
   if(!validId(raw.transactionId))throw new AppRequestError('Invalid transaction ID',400);
   transactionRef=db.collection(C.transactions).doc(raw.transactionId);const tr=await tx.get(transactionRef);
   if(!tr.exists||tr.data().withdrawalPlanId)throw new AppRequestError('Transaction missing or already assigned',409);
   const recorded=tr.data();if(!validId(recorded.investmentId))throw Error('Invalid recorded holding');const h=await tx.get(db.collection(C.investments).doc(recorded.investmentId));if(!h.exists||h.data().investorId!==current.investorId)throw Error('Holding not found');plan=recoverRedemption(current,recorded,raw.transactionId,h.data(),recorded,raw.planId).plan;
  }else throw new AppRequestError('Unknown action',400);
 }
 const stamp=new Date().toISOString();if(transactionRef)tx.update(transactionRef,{withdrawalPlanId:raw.planId});
 tx.set(ref,{...plan,updatedAt:stamp,updatedBy:actor.uid,...(!existing.exists?{createdAt:stamp,createdBy:actor.uid}:{})});
 tx.create(db.collection(C.auditLogs).doc(),{kind:'withdrawal_'+raw.action,planId:raw.planId,investorId:plan.investorId,actorUid:actor.uid,createdAt:stamp});return {id:raw.planId,...plan};
 });return NextResponse.json(result);}catch(e){return NextResponse.json({error:e instanceof AppRequestError?e.message:(e.code?'Withdrawal operation failed':e.message)},{status:appRequestErrorStatus(e,400)});}}

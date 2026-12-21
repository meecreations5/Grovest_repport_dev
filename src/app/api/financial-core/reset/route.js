import {NextResponse} from 'next/server';
import {verifyStaffRequest,AppRequestError,appRequestErrorStatus} from '@/lib/server/firebaseAdmin';
import {getFinancialCoreDb,FC_COLLECTIONS as C} from '@/lib/server/financialCoreDb';
import {resetSelection,withdrawalDependencies,resetFingerprint,resetEpochId} from '@/lib/financial-core/reset.mjs';
export const runtime='nodejs';
export async function POST(request){try{
 const actor=await verifyStaffRequest(request);if(actor.role!=='super_admin')throw new AppRequestError('Super Admin required',403);
 const b=await request.json(),id=b.investorId,scope=b.scope;
 if(typeof id!=='string'||!id||id.includes('/')||id.length>128)throw Error('Invalid investor');
 const db=getFinancialCoreDb();const result=await db.runTransaction(async tx=>{
  const investor=await tx.get(db.collection('investors').doc(id));if(!investor.exists)throw Error('Investor not found');
  const keys=['investments','transactions','valuations','goalAllocations','sipPlans','withdrawals','trading','monthlyReports'];
  const sets={};for(const k of keys){const q=await tx.get(db.collection(C[k]).where('investorId','==',id).limit(451));if(q.size>450)throw Error('Too many records for a safe single reset. No changes made.');sets[k]=q.docs;}
  const epochRef=db.collection(C.settings).doc(resetEpochId(id));const epoch=await tx.get(epochRef);
  let selected;
  if(scope==='upload'){
   if(!/^[a-f0-9]{64}$/.test(b.uploadId||''))throw Error('Enter the upload reference');
   const initial=sets.valuations.filter(d=>d.data().operationId===b.uploadId);
   selected=new Set(initial.map(d=>d.data().investmentId));
   if(!selected.size||initial.some(d=>d.data().kind!=='opening')||sets.valuations.some(d=>selected.has(d.data().investmentId)&&d.data().operationId!==b.uploadId)||sets.transactions.some(d=>selected.has(d.data().investmentId))||sets.goalAllocations.some(d=>selected.has(d.data().investmentId))||sets.sipPlans.some(d=>selected.has(d.data().investmentId))||sets.withdrawals.some(d=>withdrawalDependencies(d.data()).some(x=>selected.has(x))))throw Error('Only an untouched initial opening upload can be reversed here. Later activity or allocations must be handled with portfolio reset.');
  }else selected=resetSelection(sets.investments.map(d=>({...d.data(),id:d.id})),scope,b.investmentId);
  const all=scope==='all';const records=[];const counts={};
  const add=(k,docs)=>{counts[k]=docs.length;records.push(...docs);};
  for(const k of ['investments','transactions','valuations','goalAllocations','sipPlans'])add(k,sets[k].filter(d=>all||selected.has(k==='investments'?d.id:d.data().investmentId)));
  const plans=sets.withdrawals.filter(d=>all||withdrawalDependencies(d.data()).some(x=>selected.has(x)));
  if(!all&&plans.some(d=>withdrawalDependencies(d.data()).some(x=>!selected.has(x))))throw Error('This investment has a linked multi-investment withdrawal or reallocation. Use a complete portfolio reset instead.');
  add('withdrawals',plans);add('trading',all?sets.trading:[]);
  if(sets.monthlyReports.length)throw Error('Monthly reports exist. Preserve reporting records; reset is blocked until an authorised retention workflow is available.');
  // Upload records have no investor field in older releases. Discover them via valuations.
  const ops=[...new Set(sets.valuations.filter(d=>all||selected.has(d.data().investmentId)).map(d=>d.data().operationId).filter(Boolean))];
  if(ops.length>150)throw Error('Too many upload batches for a safe reset. No changes made.');
  const uploads=[],sharedUploads=[];const removal=new Set(records.map(d=>d.ref.path));
  for(const op of ops){const upload=await tx.get(db.collection(C.uploads).doc(op));if(!upload.exists)continue;
   const linked=await tx.get(db.collection(C.valuations).where('operationId','==',op).limit(451));
   if(linked.size>450)throw Error('Shared upload exceeds safe review limit');if(linked.docs.some(d=>!removal.has(d.ref.path))){sharedUploads.push(upload);continue;}uploads.push(upload);
  }
  add('uploads',uploads);if(records.length+sharedUploads.length>400)throw Error('Reset exceeds atomic safety limit (400 records). No changes made.');
  const previewId=resetFingerprint([...records,...sharedUploads,...(epoch.exists?[epoch]:[])]);if(b.preview===true)return {counts,previewId,total:records.length,sharedUploads:sharedUploads.length};
  if(b.confirmation!=='RESET'||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500||b.previewId!==previewId)throw Error('Review current reset preview, enter reason and type RESET.');
  if(!records.length)throw Error('No records to reset');
  for(const d of records)tx.delete(d.ref);
  for(const d of sharedUploads)tx.update(d.ref,{partiallyReset:true});
  tx.set(epochRef,{generation:previewId,updatedAt:new Date().toISOString()});
  tx.create(db.collection(C.auditLogs).doc(),{kind:'portfolio_reset',investorId:id,scope,counts,reason:b.reason.trim(),actorUid:actor.uid,createdAt:new Date().toISOString()});
  return {counts,total:records.length,reset:true};
 });return NextResponse.json(result);
}catch(e){return NextResponse.json({error:e instanceof AppRequestError?e.message:e.code?'Unable to safely reset portfolio. No partial reset was committed.':e.message},{status:appRequestErrorStatus(e,400)});}}

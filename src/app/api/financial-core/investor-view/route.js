import { NextResponse } from 'next/server';
import { verifyAppRequest, canStaffAccessRecord, AppRequestError, appRequestErrorStatus } from '@/lib/server/firebaseAdmin';
import { getFinancialCoreDb, FC_COLLECTIONS as C } from '@/lib/server/financialCoreDb';
import { buildInvestorView } from '@/lib/financial-core/investor-view.mjs';
import {cashBalance} from '@/lib/financial-core/reallocation.mjs';
import {goalMaster} from '@/lib/financial-core/allocations.mjs';
export const runtime = 'nodejs';
export async function GET(request) {
 try {
  const actor = await verifyAppRequest(request);
  const id = new URL(request.url).searchParams.get('investorId') || actor.activeInvestorId;
  if (typeof id !== 'string' || !id || id.includes('/') || id.length > 128) throw new AppRequestError('Invalid investor ID',400);
  const db = getFinancialCoreDb();
  const result = await db.runTransaction(async tx => {
   const investor = await tx.get(db.collection('investors').doc(id));
   if (!investor.exists || investor.data().isDeleted || investor.data().lifecycleStatus === 'deleted') throw new AppRequestError('Investor not found',404);
   const own = actor.role === 'investor' && actor.portalEnabled !== false && actor.activeInvestorId === id;
   const staff = ['admin','super_admin','advisor'].includes(actor.role) && canStaffAccessRecord(actor,investor.data());
   if (!own && !staff) throw new AppRequestError('Investor access denied',403);
   const p = await tx.get(db.collection(C.investments).where('investorId','==',id).limit(5001));
   const r = await tx.get(db.collection(C.monthlyReports).where('investorId','==',id).limit(501));
   if(p.size>5000 || r.size>500) throw new AppRequestError('Financial view exceeds supported limit',409);
   const extra=await Promise.all(['goalAllocations','sipPlans','trading'].map(k=>tx.get(db.collection(C[k]).where('investorId','==',id).limit(5001))));
   if(extra.some(s=>s.size>5000))throw new AppRequestError('Financial view exceeds supported limit',409);
   const rows=s=>s.docs.map(d=>({...d.data(),id:d.id}));
   const view=buildInvestorView(rows(p),rows(r),own,rows(extra[0]),rows(extra[1]),goalMaster(investor.data()),rows(extra[2]));
   // Legacy published PDFs remain discoverable without supplying their historical
   // values to the Financial Core calculation engine.
   const legacy=await tx.get(db.collection('monthlyReports').where('investorId','==',id).limit(501));
   if(legacy.size<=500)for(const d of legacy.docs){const l=d.data();if(l.status==='completed'&&l.investorVisible===true&&typeof l.pdfStoragePath==='string'&&l.pdfStoragePath.startsWith('monthly-reports/')&&!l.pdfStoragePath.includes('..')&&!view.reports.some(r=>r.id===d.id))view.reports.push({id:d.id,reportMonthKey:l.reportMonthKey||l.month||'',status:'completed',legacy:true});}
   if(!own){const movements=await tx.get(db.collection(C.transactions).where('investorId','==',id).limit(5001));if(movements.size>5000)throw new AppRequestError('Transaction list exceeds supported limit',409);const pending=cashBalance(rows(movements));if(pending<0)throw new AppRequestError('Invalid negative pending reinvestment balance',409);view.pendingReinvestment=pending;}
   return view;
  },{readOnly:true});
  return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
 } catch(e) {return NextResponse.json({error:e instanceof AppRequestError?e.message:'Unable to load Financial Core portfolio'},{status:appRequestErrorStatus(e)});}
}

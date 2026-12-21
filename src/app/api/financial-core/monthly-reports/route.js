import {verifyAppRequest,AppRequestError,appRequestErrorStatus,adminBucket} from '@/lib/server/firebaseAdmin';
import {generateMonthlyReportPdf} from '@/lib/server/reportPdf';
import {createHash} from 'node:crypto';
import {isMonthlyAdmin,previewMonthly,closePolicy,generateMonthly,approveMonthly,publishMonthly,discardMonthlyDraft,listMonthly,getMonthly} from '@/lib/server/monthlyReviewService';
export const runtime='nodejs';
export const maxDuration=60;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const error=e=>{console.error('Monthly review:',e.message);return json({error:e instanceof AppRequestError?e.message:'Unable to complete monthly review. Check dates and try again.'},appRequestErrorStatus(e,400));};
export async function GET(request){
 try{
  const actor=await verifyAppRequest(request),q=new URL(request.url).searchParams,reportId=q.get('reportId'),id=q.get('investorId')||actor.activeInvestorId,month=q.get('month');
  if(reportId&&q.has('draftPdf')){if(!isMonthlyAdmin(actor))throw new AppRequestError('Administrator required',403);const d=await getMonthly(actor,reportId,q.get('version'));if(!d.report||!['draft','approved'].includes(d.status))throw new AppRequestError('Unpublished report not found',404);const bytes=await generateMonthlyReportPdf({...d.report,draftPreview:true});return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="GrowVest-DRAFT-Wealth-Review.pdf"','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}});}
  if(reportId&&q.has('pdf')){const {path,sha256}=await getMonthly(actor,reportId,q.get('version'),true),[bytes]=await adminBucket.file(path).download();if(sha256&&createHash('sha256').update(bytes).digest('hex')!==sha256)throw new AppRequestError('PDF integrity check failed',409);return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="GrowVest-Wealth-Review.pdf"','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff'}});}
  if(reportId)return json(await getMonthly(actor,reportId,q.get('version')));
  if(q.has('policy'))return json({entries:await closePolicy(actor,month)});
  if(q.has('list'))return json({reports:await listMonthly(actor,id)});
  return json(await previewMonthly(actor,id,month));
 }catch(e){return error(e);}
}
export async function POST(request){
 try{
  const actor=await verifyAppRequest(request);if(!isMonthlyAdmin(actor))throw new AppRequestError('Administrator required',403);
  const b=await request.json();
  if(b.action==='policy')return json({entries:await closePolicy(actor,b.month,b.entries)});
  if(b.action==='generate')return json(await generateMonthly(actor,b));
  if(b.action==='approve')return json(await approveMonthly(actor,b));
  if(b.action==='publish')return json(await publishMonthly(actor,b));
  if(b.action==='discard')return json(await discardMonthlyDraft(actor,b));
  if(b.action==='bulk'&&Array.isArray(b.items)&&b.items.length&&b.items.length<=10&&['generate','approve','publish'].includes(b.operation)){
   const operation={generate:generateMonthly,approve:approveMonthly,publish:publishMonthly}[b.operation],results=[];
   for(const item of b.items){try{results.push({investorId:item.investorId,reportId:item.reportId,...await operation(actor,item)});}catch(e){results.push({investorId:item.investorId,reportId:item.reportId,error:e instanceof AppRequestError?e.message:'Operation failed'});}}
   return json({results});
  }
  throw new AppRequestError('Invalid monthly review action',400);
 }catch(e){return error(e);}
}

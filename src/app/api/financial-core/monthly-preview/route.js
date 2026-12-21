import {verifyStaffRequest,AppRequestError,appRequestErrorStatus} from '@/lib/server/firebaseAdmin';
import {previewMonthly} from '@/lib/server/monthlyReviewService';
export const runtime='nodejs';
export async function GET(request){
 try{const actor=await verifyStaffRequest(request),q=new URL(request.url).searchParams;
 const {review}=await previewMonthly(actor,q.get('investorId'),q.get('month'));
 return Response.json({...review,valueMovement:review.gain,issues:review.issues.map(i=>({...i,reason:i.message})),status:'preview',publishable:false},{headers:{'Cache-Control':'private,no-store'}});
 }catch(e){return Response.json({error:e instanceof AppRequestError?e.message:'Unable to generate financial preview'},{status:appRequestErrorStatus(e,400)});}
}

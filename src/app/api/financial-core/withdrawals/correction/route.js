import {NextResponse} from 'next/server';
import {verifyStaffRequest,AppRequestError,appRequestErrorStatus} from '@/lib/server/firebaseAdmin';
import {reverseWithdrawal} from '@/lib/server/withdrawalCorrection';
export const runtime='nodejs';
export async function POST(request){try{const actor=await verifyStaffRequest(request);if(actor.role!=='super_admin')throw new AppRequestError('Super administrator required',403);return NextResponse.json(await reverseWithdrawal(actor,await request.json()));}catch(e){return NextResponse.json({error:e instanceof AppRequestError?e.message:e.code?'Withdrawal correction failed':e.message},{status:appRequestErrorStatus(e,400)});}}

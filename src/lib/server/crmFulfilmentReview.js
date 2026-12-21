import { FieldValue } from "firebase-admin/firestore";
import { adminDb, AppRequestError } from "@/lib/server/firebaseAdmin";

// Called only inside the Admin source-verification transaction and before its
// first write. Review completion and lead conversion succeed/fail together.
export async function markFulfilmentReview(txn,{requestId="",leadId,evidenceType="",evidenceId="",actorUid}){
  if(!requestId)return;
  if(!/^[a-zA-Z0-9_-]{4,170}$/.test(requestId))throw new AppRequestError("Invalid verification request ID.",400);
  const ref=adminDb.collection("crmFulfilmentRequests").doc(requestId),snap=await txn.get(ref);
  if(!snap.exists)throw new AppRequestError("Fulfilment review request was not found.",404);
  const data=snap.data();
  if(data.leadId!==leadId||data.evidenceType!==evidenceType||data.status!=="pending_review")throw new AppRequestError("This source evidence does not match an open review request.",409);
  if(data.sourceReference&&data.sourceReference!==evidenceId)throw new AppRequestError("The selected source ID differs from the submitted evidence request.",409);
  return {ref,updates:{status:"verified",verifiedEvidenceId:evidenceId,verifiedByUid:actorUid,verifiedAt:FieldValue.serverTimestamp()}};
}

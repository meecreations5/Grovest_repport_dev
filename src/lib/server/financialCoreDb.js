import { adminDb } from "./firebaseAdmin";

export const FINANCIAL_CORE_DATABASE_ID = "(default)";
export const FC_COLLECTIONS = Object.freeze({
  investments: "fc_investments", transactions: "fc_transactions",
  valuations: "fc_valuations", uploads: "fc_uploads",
  sipPlans: "fc_sip_plans", trading: "fc_trading",
  goalAllocations: "fc_goal_allocations", withdrawals: "fc_withdrawals",
  monthlyReports: "fc_monthly_reports", settings: "fc_settings",
  auditLogs: "fc_audit_logs"
});
export function getFinancialCoreDb() { return adminDb; }
export function getFinancialCoreCollection(key) {
  if (!Object.hasOwn(FC_COLLECTIONS, key)) throw new Error("Unknown Financial Core collection");
  return adminDb.collection(FC_COLLECTIONS[key]);
}

import { BUSINESS_METRICS, leadTypeOf } from "@/lib/constants/lead";

// Never infer business from a valuation, holding, SIP schedule, order, or a
// CRM stage. Only a confirmed, external-money purchase may be credited.
const POSITIVE_KINDS = /(?:^|[^a-z])(sip|purchase|fresh|additional|buy|lump(?:sum)?|investment|subscription)(?:[^a-z]|$)/i;
const NEGATIVE_KINDS = /switch|transfer|internal|sell|redempt|withdraw|refund|cancel|pause|stop|dividend|interest|reversal|failed|pending/i;
export const INVESTMENT_EVIDENCE_TYPES = Object.freeze(["investment_transaction", "sip_registration"]);
export function isConfirmedPurchase(transaction = {}) {
  const kind = String(transaction.transactionKind || transaction.transactionType || transaction.sourceTransactionType || "");
  const cash = String(transaction.cashFlowType || "").trim().toLowerCase();
  const status = String(transaction.financialImpactStatus || transaction.transactionStatus || "").toLowerCase();
  const date = String(transaction.transactionDate || "");
  const amount = Number(transaction.amount ?? transaction.purchaseAmount ?? transaction.transactionAmount ?? transaction.netAmount);
  if (NEGATIVE_KINDS.test(kind) || NEGATIVE_KINDS.test(cash) || !POSITIVE_KINDS.test(kind)) return false;
  if (!["new_money", "inflow", "investment", "purchase", "capital_contribution"].includes(cash)) return false;
  if (transaction.signedUnits !== undefined && Number(transaction.signedUnits) < 0) return false;
  if (!["confirmed", "settled", "completed"].includes(status) || !Number.isFinite(amount) || amount <= 0) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed=new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10)===date;
}
export function validateInvestmentBusinessEvidence({lead={}, transaction={}, schedule=null, evidenceType="investment_transaction",allowHistorical=false}={}) {
  if (leadTypeOf(lead) !== "existing_investor" || !lead.linkedInvestorId) throw new Error("Only an existing-investor opportunity can use this confirmation path.");
  if (!INVESTMENT_EVIDENCE_TYPES.includes(evidenceType)) throw new Error("Unsupported investment evidence type.");
  if (!["MF/SIP", "Portfolio Management", "PMS", "AIF", "Debt Management"].includes(String(lead.serviceType))) throw new Error("This lead is not an investment opportunity.");
  if (String(transaction.investorId || "") !== String(lead.linkedInvestorId)) throw new Error("The transaction belongs to a different investor.");
  if (!isConfirmedPurchase(transaction)) throw new Error("The source must be a confirmed external-money purchase, not a holding, switch, withdrawal or pending instruction.");
  const leadDate=String(lead.dateReceived||"").slice(0,10);
  if(/^\d{4}-\d{2}-\d{2}$/.test(leadDate)&&transaction.transactionDate<leadDate&&!allowHistorical)
    throw new Error("Historical purchases before this lead require a documented late-lead exception approved by Admin.");
  const type=String(transaction.productType||"").toLowerCase();
  if(lead.serviceType==="MF/SIP"&&type!=="mutual_fund") throw new Error("This is not a classified mutual fund purchase.");
  if(["PMS","Portfolio Management"].includes(lead.serviceType)&&(type!=="pms"||transaction.cashFlowType!=="capital_contribution"))
    throw new Error("PMS business requires an independently identified PMS capital-contribution record; portfolio trading is not new business.");
  if(lead.serviceType==="AIF"&&type!=="aif") throw new Error("AIF business requires a matching classified AIF purchase record.");
  if(lead.serviceType==="Debt Management") throw new Error("Debt-service implementation is not a confirmed investment inflow.");
  const amount = Number(transaction.amount ?? transaction.purchaseAmount ?? transaction.transactionAmount ?? transaction.netAmount);
  if (evidenceType === "sip_registration") {
    if (!schedule || String(schedule.investorId || "") !== String(lead.linkedInvestorId) || schedule.active === false || !(Number(schedule.sipAmount)>0)) {
      throw new Error("An active SIP schedule for this investor is required.");
    }
    if (schedule.scheduleSource==="portfolio_inferred" || schedule.registrationStatus!=="confirmed" || !String(schedule.registrationConfirmationId||"").trim()
      || !/^\d{4}-\d{2}-\d{2}$/.test(String(schedule.registrationDate||"")))
      throw new Error("A SIP reminder schedule is not confirmation of a new SIP registration. Obtain the independent verified mandate/AMC registration reference first.");
    if (!schedule.positionId || String(schedule.positionId) !== String(transaction.positionId || transaction.relatedInvestmentId || "")) {
      throw new Error("The SIP schedule and confirmed purchase must refer to the same holding.");
    }
    const kind = String(transaction.transactionKind || transaction.transactionType || transaction.investmentMode || "");
    if (!/sip|systematic/i.test(kind)) throw new Error("Use an actual SIP purchase as registration evidence.");
    return {amount:Number(Number(schedule.sipAmount).toFixed(2)),metric:"sip_registration",currency:"INR",sourceDate:transaction.transactionDate};
  }
  return {amount:Number(amount.toFixed(2)),metric:"investment_inflow",currency:"INR",sourceDate:transaction.transactionDate};
}
// Cross-import duplicate guard: the same purchase uploaded through two separate
// providers cannot count as two business conversions. Identical same-day buys
// with no unique source reference require human reconciliation, never guesses.
export function externalPurchaseIdentity(transaction={}) {
  const clean=value=>String(value??"").trim().toUpperCase().replace(/\s+/g," ");
  const external=clean(transaction.externalTransactionId||transaction.transactionReference||"");
  const holding=clean(transaction.isin||transaction.folioNo||transaction.positionId||transaction.relatedInvestmentId||transaction.instrumentName||"");
  const amount=Number(transaction.amount??transaction.purchaseAmount??transaction.transactionAmount??transaction.netAmount);
  const units=Number(transaction.units??transaction.signedUnits??transaction.quantity??0);
  const date=clean(transaction.transactionDate);
  return [clean(transaction.investorId),holding,date,Number.isFinite(amount)?amount.toFixed(2):"",Number.isFinite(units)?Math.abs(units).toFixed(6):"",external].join("|");
}
export function verifiedBusinessMetrics(leads=[]) {
  // Premium values with different billing frequencies are *not* comparable.
  // Never sum Monthly and Annual premiums into one misleading sales figure.
  const values=Object.fromEntries(BUSINESS_METRICS.filter(m=>!["none","insurance_premium"].includes(m)).map(m=>[m,0]));
  const conversions=Object.fromEntries(BUSINESS_METRICS.filter(m=>m!=="none").map(m=>[m,0]));
  const insurancePremiumByFrequency={};
  const validPremiumFrequencies=["Monthly","Quarterly","Half-Yearly","Annual","Single Premium","Other"];
  for(const lead of leads) {
    if(lead.status!=="CONVERTED"||lead.fulfilmentStatus!=="verified"||!lead.fulfilmentReferenceId||!lead.verifiedAt) continue;
    const metric=String(lead.actualBusinessMetric||"none"),amount=Number(lead.actualBusinessAmount);
    if(!Number.isFinite(amount)||amount<0) continue;
    if(metric==="insurance_premium") {
      const freq=validPremiumFrequencies.includes(lead.actualBusinessFrequency)?lead.actualBusinessFrequency:"Unclassified";
      insurancePremiumByFrequency[freq]=(insurancePremiumByFrequency[freq]||0)+amount;
      conversions[metric]++;
    } else if(metric in values){values[metric]+=amount;conversions[metric]++;}
  }
  return {
    values:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Math.round(v*100)/100])),
    conversions,
    insurancePremiumByFrequency:Object.fromEntries(Object.entries(insurancePremiumByFrequency).map(([k,v])=>[k,Math.round(v*100)/100]))
  };
}

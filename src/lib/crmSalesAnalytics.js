import { verifiedBusinessMetrics } from "@/lib/crmBusinessEvidence";
import { leadTypeOf } from "@/lib/constants/lead";
export function summarizeSalesLeads(rows=[],{includeFinancials=false}={}){
 const leads=[...new Map(rows.filter(l=>l&&l.id&&l.isDeleted!==true).map(l=>[l.id,l])).values()];
 const owners={};const products={};const nature={};const introducers={};
 let newProspects=0,existingInvestor=0,verifiedConversions=0,newInvestorAcquisitions=0,open=0,pendingFollowUps=0;
 let crmConversions=0,verifiedBusinessConversions=0,unverifiedConvertedLeads=0;
 // Reporting due dates follow the GrowVest operations timezone (IST), not UTC.
 const today=new Date(Date.now()+330*60*1000).toISOString().slice(0,10);
 for(const lead of leads){
  const kind=leadTypeOf(lead);if(kind==="existing_investor")existingInvestor++;else newProspects++;
  const isBusinessVerified=lead.status==="CONVERTED" && lead.fulfilmentStatus==="verified" && !!lead.fulfilmentReferenceId && !!lead.verifiedAt;
  if(lead.status==="CONVERTED") {crmConversions++; if(!isBusinessVerified && kind==="existing_investor") unverifiedConvertedLeads++;}
  if(isBusinessVerified) verifiedBusinessConversions++;
  const isVerified=lead.status==="CONVERTED" && (kind==="existing_investor"?lead.fulfilmentStatus==="verified"&&!!lead.fulfilmentReferenceId&&!!lead.verifiedAt:!!lead.convertedInvestorId);
  if(isVerified){verifiedConversions++;if(kind==="new_prospect")newInvestorAcquisitions++;}
  if(lead.status!=="CONVERTED" && !["DROPPED","NOT QUALIFIED","LAPSE — CLIENT SIDE","LAPSE — COMPANY SIDE"].includes(lead.status))open++;
  if(lead.status!=="CONVERTED" && lead.followUpDue && String(lead.followUpDue).slice(0,10)<=today)pendingFollowUps++;
  const owner=String(lead.salesOwnerUid||lead.assignedAdvisorUid||"unassigned");
  owners[owner]??={ownerUid:owner,total:0,converted:0,existing:0};owners[owner].total++;if(isVerified)owners[owner].converted++;if(kind==="existing_investor")owners[owner].existing++;
  const product=String(lead.serviceType||"Unspecified");products[product]??={total:0,converted:0};products[product].total++;if(isVerified)products[product].converted++;
  const bn=kind==="existing_investor"?String(lead.businessNature||"new_requirement"):"new_acquisition";
  nature[bn]??={total:0,converted:0};nature[bn].total++;if(isVerified)nature[bn].converted++;
  const intro=String(lead.introducedByUid||lead.generatedByUid||"unattributed");introducers[intro]??={total:0,converted:0};introducers[intro].total++;if(isVerified)introducers[intro].converted++;
 }
 return {total:leads.length,newProspects,existingInvestor,crmConversions,verifiedBusinessConversions,unverifiedConvertedLeads,
  // Backward-compatible combined acquisition + verified fulfilment indicator. Do not label it financial verification.
  verifiedConversions,newInvestorAcquisitions,open,pendingFollowUps,
  ownerPerformance:Object.values(owners),products,nature,introducers,
  ...(includeFinancials?{verifiedMetrics:verifiedBusinessMetrics(leads)}:{})};
}

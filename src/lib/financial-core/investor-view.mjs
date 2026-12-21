import {normalizeClassification} from './classification.mjs';
import {goalSummary} from './allocations.mjs';
export function buildInvestorView(holdings,reports,investorOnly=false,allocations=[],plans=[],goals=null,trades=[]){
 const summary=goalSummary(holdings,allocations,plans,goals);
 const positions=holdings.filter(p=>p.value>0||p.cost>0||p.units>0).map(p=>({id:p.id,investorId:p.investorId,instrumentName:p.name,provider:p.provider,productType:normalizeClassification(p,{strict:false}).product,productSubcategory:normalizeClassification(p,{strict:false}).productSubcategory||'',managementModel:normalizeClassification(p,{strict:false}).managementModel||'',source:p.source,investmentMode:p.mode,valuationDate:p.date,currentValue:p.value,totalInvested:p.cost,units:p.units,nav:p.nav,account:p.account,code:p.code,monthlySip:plans.filter(s=>s.investmentId===p.id&&s.investorId===p.investorId&&s.status==='active').reduce((n,s)=>n+Number(s.amount||0),0),entries:p.entries||[],goalAllocations:summary.byHolding.get(p.id)||[]}));
 const dates=[...new Set(positions.map(p=>p.valuationDate).filter(Boolean))].sort();
 const visibleReports=reports.filter(r=>r.status==='completed'&&(!investorOnly||(r.investorVisible===true&&r.activePublishedVersionId))).map(r=>({id:r.id,reportMonthKey:r.reportMonthKey||r.month||'',status:r.status,...(r.summary?{summary:r.summary}:{}),...(r.publishedVersion?{publishedVersion:r.publishedVersion}:{})}));
 return {positions,reports:visibleReports,asOfDate:dates[0]||'',mixedValuationDates:dates.length>1,snapshots:[],transactions:[],trades,goalTotals:summary.goalTotals,goalInvestments:summary.goalInvestments,sipPlans:plans,manualAccounts:[],ulipPolicies:[]};
}

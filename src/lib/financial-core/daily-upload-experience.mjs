import {isUploadReady} from './upload-review.mjs';
// Presentation only: active holdings, not all registered investor profiles.
const activeHoldings=rows=>rows.filter(p=>p.investorId&&(Number(p.cost)>0||Number(p.value)>0||Number(p.units)>0));
const isCurrent=(p,asOf)=>typeof p.date==='string'&&p.date>=asOf;
function groupActive(rows){
 const groups=new Map();for(const p of activeHoldings(rows)){const a=groups.get(p.investorId)||[];a.push(p);groups.set(p.investorId,a);}return groups;
}
export function pendingValuationInvestors(rows=[],asOf){
 return [...groupActive(rows)].flatMap(([investorId,holdings])=>{
  const pending=holdings.filter(p=>!isCurrent(p,asOf));
  return pending.length?[{investorId,holdings:pending,total:holdings.length,manual:pending.filter(p=>p.source==='manual').length,fundbazaar:pending.filter(p=>p.source==='fundbazaar').length}]:[];
 });
}
export function dailyCoverage(rows=[],asOf){
 const open=activeHoldings(rows),groups=groupActive(rows);
 const updated=[...groups.values()].filter(holdings=>holdings.every(p=>isCurrent(p,asOf))).length;
 const manual=open.filter(p=>p.source==='manual');
 return {investors:groups.size,updated,pending:groups.size-updated,manual:manual.length,manualUpdated:manual.filter(p=>isCurrent(p,asOf)).length};
}
export const uploadTerminal=x=>['Saved','Duplicate'].includes(x.status);
export function queueStatus(x){
 if(x.status==='Preview ready')return isUploadReady(x)?'Ready to confirm':'Review warnings';
 if(x.status==='Ready')return 'Selected';
 return x.status;
}
export function queueCounts(files){
 return {total:files.length,ready:files.filter(isUploadReady).length,review:files.filter(x=>['Review warnings','Review matches','Mapping required'].includes(queueStatus(x))).length,failed:files.filter(x=>x.status==='Failed').length,saved:files.filter(x=>x.status==='Saved').length,duplicate:files.filter(x=>x.status==='Duplicate').length};
}
export function queueFilter(files,filter){
 return files.filter(x=>filter==='all'||(filter==='ready'&&isUploadReady(x))||(filter==='review'&&['Review warnings','Review matches','Mapping required'].includes(queueStatus(x)))||(filter==='failed'&&x.status==='Failed')||(filter==='completed'&&uploadTerminal(x)));
}
export function uploadResult(result,action,x){
 if(result.duplicate)return {status:'Duplicate',preview:null,validation:null,reviewed:false,error:''};
 if(result.requiresMapping)return {matches:result.matches,status:result.matches.some(m=>!m.investorId)?'Mapping required':'Review matches',preview:null,validation:result.validation,reviewed:false,error:''};
 if(action==='confirm')return {status:'Saved',appliedSummary:operationSummary(x.preview),preview:null,validation:null,reviewed:false,error:''};
 if(!result.previewId)throw Error('Preview not available. Validate the file again.');
 return {matches:result.matches||x.matches,preview:result,validation:result.validation,reviewed:false,status:'Preview ready',error:''};
}
export function eligibleUploads(files,action){
 return files.filter(x=>!uploadTerminal(x)&&(action!=='confirm'||isUploadReady(x)));
}
export function resetUploadPreview(change={}){
 return {preview:null,validation:null,reviewed:false,error:'',status:'Ready',...change};
}
export function uploadFormFields(x,action,commencement){
 return {file:x.file,kind:'auto',source:x.source,valuationDate:x.valuation,commencement,mapping:JSON.stringify(Object.fromEntries(x.matches.filter(m=>m.investorId).map(m=>[m.id,m.investorId]))),discover:'false',confirm:String(action==='confirm'),previewId:x.preview?.previewId||'',acknowledgeWarnings:String(x.reviewed===true),...(action==='preview'&&x.source==='manual'&&!x.dateChecked&&x.suggestDate===true?{suggestValuationDate:'true'}:{})};
}

// Preview categories come from the existing server classifications, not a
// comparison of spreadsheet amounts. Overlapping files count previewed rows,
// not distinct holdings; only eligible files enter the ready total.
export function operationSummary(preview){
 const out={rows:0,newHoldings:0,valuations:0,additionalHoldings:0,purchases:0};
 if(!Array.isArray(preview?.rows))return out;
 for(const row of preview.rows){out.rows++;if(row.operation==='opening'||row.operation==='new confirmed purchases')out.newHoldings++;else if(row.operation==='valuation')out.valuations++;else if(row.operation==='confirmed purchases')out.additionalHoldings++;}
 out.purchases=Array.isArray(preview.transactions)?preview.transactions.length:0;return out;
}
export function combinedUploadSummary(files,mode){
 const out=operationSummary(null);
 for(const f of files){
  const s=mode==='saved'?(f.status==='Saved'?f.appliedSummary:null):isUploadReady(f)?operationSummary(f.preview):null;
  if(s)for(const key of Object.keys(out))out[key]+=Number(s[key]||0);
 }
 return out;
}
// Server suggestion is advisory and preview-only. Retain date on all preview
// responses (including mapping/error), so confirm uses the exact preview date.
export function applyDateSuggestion(x,suggestion){
 if(x.source!=='manual'||x.dateChecked||!suggestion)return {};
 if(suggestion.status==='suggested'&&typeof suggestion.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(suggestion.date)&&Number.isFinite(Date.parse(suggestion.date))&&new Date(suggestion.date).toISOString().slice(0,10)===suggestion.date)return {valuation:suggestion.date,dateChecked:true,dateSuggestion:suggestion};
 return {dateChecked:true,dateSuggestion:suggestion.status==='unclear'?{status:'unclear'}:null};
}

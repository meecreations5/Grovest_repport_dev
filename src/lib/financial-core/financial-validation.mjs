// Diagnostic suggestions never modify supplied financial values or weaken the
// Financial Core's authoritative parser/transaction safeguards.
import {text,number,money} from './engine.mjs';
import {normalizeStatementHeader,requiredStatementHeaders,parseStatementTables} from './import.mjs';
import {readStatementPan} from './pan-identity.mjs';
const MAX_FINDINGS=200;
const validNumber=v=>{if(text(v)==='')return null;try{return number(v,'financial value');}catch{return null;}};
const printable=v=>Number.isFinite(v)?Number(v.toFixed(8)).toLocaleString('en-IN',{maximumFractionDigits:8}):'unavailable';
const rupees=v=>Number.isFinite(v)?'₹'+money(v).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}):'unavailable';
const positive=v=>v!==null&&v>0;
const valuationClose=(units,nav,value)=>Math.abs(units*nav-value)<=Math.max(1,units*.0001+nav*.0005);
const capitalClose=(units,nav,cost)=>Math.abs(units*nav-cost)<=Math.max(1,cost*.005,units*.0005+nav*.0005);
const percentage=r=>Number(((r-1)*100).toFixed(2));
const decimalFactor=ratio=>[.001,.01,.1,10,100,1000].find(f=>ratio>=f*.8&&ratio<=f*1.2);
const message=(severity,code,location,holding,detail,suggestion='')=>({severity,code,location,holding,detail,suggestion});
const rowValues=(get,source)=>source==='manual'?{cost:validNumber(get('INVESTEDAMOUNT')),units:validNumber(get('UNITSQUANTITY')),purchaseNav:validNumber(get('INVESTMENTNAV')),nav:validNumber(get('CURRENTNAVRATE')),value:validNumber(get('CURRENTVALUE'))}:{cost:validNumber(get('PURAMT')),units:validNumber(get('UNITS')),purchaseNav:validNumber(get('PURNAV')),nav:validNumber(get('CURRNAV')),value:validNumber(get('CURRAMT'))};

function explainMismatch(v,source){
 if(v.units===null||v.nav===null||v.value===null)return null;
 if(valuationClose(v.units,v.nav,v.value))return null;
 const expected=v.units*v.nav;
 let suggestion='Verify Units / Quantity and Current NAV against the original statement. If both are correct, Current Value should be '+rupees(expected)+'.';
 let code='value_mismatch';
 if(source==='manual'&&positive(v.purchaseNav)&&positive(v.cost)&&v.units!==v.purchaseNav&&
  valuationClose(v.purchaseNav,v.nav,v.value)&&capitalClose(v.units,v.purchaseNav,v.cost)){
   code='possible_swapped_units_nav';
   suggestion='Investment NAV and Units may be interchanged. If confirmed against purchase records, Investment NAV = '+printable(v.units)+', Units = '+printable(v.purchaseNav)+', Current Value = '+rupees(v.value)+'. Otherwise verify inputs; expected current value from the entered units is '+rupees(expected)+'.';
 }else if(positive(v.value)&&positive(expected)&&decimalFactor(v.value/expected)){
   code='possible_value_scale_error';
   suggestion+=' The mismatch is approximately a decimal-place factor; check units, NAV and value for an extra or missing zero.';
 }
 return {code,detail:'Units × Current NAV = '+rupees(expected)+', but entered Current Value = '+rupees(v.value)+'.',suggestion};
}
function inspectValidRow(v,position,source,location,holding,get){
 const out=[];
 const add=(severity,code,detail,suggestion='')=>out.push(message(severity,code,location,holding,detail,suggestion));
 const {cost,units,nav,value}=position, purchaseNav=v.purchaseNav;
 if(source==='manual'){
  if(text(get('UNITSQUANTITY'))===''&&units!==null)add('info','units_calculated','Units calculated from Invested Amount ÷ Investment NAV: '+printable(units)+'.','Verify calculated units against the purchase record.');
  if(text(get('CURRENTVALUE'))===''&&units!==null&&nav!==null)add('info','value_calculated','Current Value calculated from Units × Current NAV: '+rupees(value)+'.');
 }
 if(purchaseNav!==null&&purchaseNav===0&&positive(cost))add('warning','zero_purchase_nav','Investment NAV is zero for a positive invested amount.','Verify the actual purchase NAV; do not enter a guessed price.');
 if(positive(cost)&&positive(units)&&positive(purchaseNav)&&!capitalClose(units,purchaseNav,cost))add('warning','purchase_cost_mismatch','Units × Investment NAV = '+rupees(units*purchaseNav)+', while Invested Amount = '+rupees(cost)+'.','Check weighted purchase NAV, actual units and invested balance; fees or past withdrawals may explain a difference.');
 if(cost===0&&value>0)add('warning','zero_cost_positive_value','Invested Amount is zero but Current Value is '+rupees(value)+'.','Verify the invested balance or documented zero-cost holding.');
 if(cost>0&&value===0)add('warning','zero_value_positive_cost','A positive invested balance has a zero current value.','Verify the latest provider valuation; do not infer a full withdrawal from zero value.');
 if(value>0&&cost>0){
  const ratio=value/cost,factor=decimalFactor(ratio);
  if(factor){
   let suggestion='Check for an extra or missing zero in invested amount, units, purchase NAV or current value. A genuine large gain or loss is possible.';
   if(source==='manual'&&positive(purchaseNav)&&positive(units)&&positive(nav)&&capitalClose(units,purchaseNav,cost)){
    const suggestedPurchaseNav=purchaseNav*factor,suggestedUnits=units/factor;
    if(Number.isFinite(suggestedPurchaseNav)&&Number.isFinite(suggestedUnits)&&suggestedPurchaseNav<=1e12&&suggestedUnits<=1e12)suggestion+=' If only the purchase NAV/units scale is wrong, one possible correction is Investment NAV '+printable(suggestedPurchaseNav)+', Units '+printable(suggestedUnits)+', value '+rupees(suggestedUnits*nav)+'. Verify the actual purchase record before using these figures.';
   }
   add('warning','possible_decimal_scale_error','Current value is approximately '+printable(ratio)+'× invested balance (return '+percentage(ratio)+'%).',suggestion);
  }else if(ratio<=.5||ratio>=2)add('warning','unusual_return','Current value implies a '+percentage(ratio)+'% absolute return.','Verify actual purchase and valuation evidence. Genuine long-term gains or losses may be correct.');
 }
 if(units===0&&cost>0)add('warning','zero_units_positive_cost','Units are zero but invested balance is positive.','Check the actual units and confirmed transactions.');
 if(nav===0&&units>0&&value===0)add('warning','zero_nav','Current NAV is zero for a positive number of units.','Verify the latest actual NAV or valuation evidence.');
 return out;
}
export function summarizeFinancialValidation(findings){
 const errors=findings.filter(f=>f.severity==='error'),warnings=findings.filter(f=>f.severity==='warning'),infos=findings.filter(f=>f.severity==='info');
 if(findings.length>MAX_FINDINGS)return {errors:[message('error','too_many_findings','Workbook','','More than '+MAX_FINDINGS+' validation findings. Split the statement into smaller files and review every entry.')],warnings:[],infos:[],errorCount:errors.length+1,warningCount:warnings.length,infoCount:infos.length};
 return {errors,warnings,infos,errorCount:errors.length,warningCount:warnings.length,infoCount:infos.length};
}
export function validateStatementFinancials(tables,source,valuationDate){
 const findings=[],required=requiredStatementHeaders(source);
 for(const [tableIndex,table] of tables.entries()){
  let header=null,rawHeader=null;
  for(const [rowIndex,row] of table.entries()){
   const cells=row.map(normalizeStatementHeader);
   if(required.every(k=>cells.includes(k))){header=cells;rawHeader=row;continue;}
   if(!header)continue;
   const get=k=>row[header.indexOf(k)],name=text(get(required[0]));
   if(/^total\b/i.test(name))continue;
   let pan;const location='Table '+(tableIndex+1)+', row '+(rowIndex+1),holding=text(get(source==='manual'?'PRODUCTINVESTMENTNAME':'SCHEME')).slice(0,250);
   try{pan=readStatementPan(header,row);}catch(e){findings.push(message('error','identity_columns',location,holding,e.message));continue;}
   if(!name&&pan.panStatus==='missing')continue;
   const raw=rowValues(get,source);
   try{
    const [p]=parseStatementTables([[rawHeader,row]],source,valuationDate,{'identity-1':'validation-only'});
    findings.push(...inspectValidRow(raw,p,source,location,holding,get));
   }catch(e){
    const mismatch=explainMismatch(raw,source);
    if(mismatch&&String(e.message).includes('Units × NAV does not match current value'))findings.push(message('error',mismatch.code,location,holding,mismatch.detail,mismatch.suggestion));
    else{
     const detail=String(e.message).replace(/^Manual upload, row \d+ \([^)]*\):\s*/,'');
     let suggestion='';
     if(detail.includes('both units and NAV'))suggestion='Provide both verified Units and Current NAV, or leave both blank for a value-based manual holding. If Units are missing, provide the actual Investment NAV so units can be calculated.';
     else if(/numeric|Invalid (cost|value|units|NAV|purchase NAV)/i.test(detail))suggestion='Enter the actual numeric value, or recalculate and save Excel formulas before uploading.';
     else if(/date/i.test(detail))suggestion='Verify actual purchase and valuation dates. Unknown purchase dates can remain blank.';
     else if(/Current Value or valid units/i.test(detail))suggestion='Enter confirmed Current Value, or both units and current NAV.';
     findings.push(message('error','invalid_row',location,holding,detail,suggestion));
    }
   }
   if(findings.length>MAX_FINDINGS)return summarizeFinancialValidation(findings);
  }
 }
 return summarizeFinancialValidation(findings);
}
// Compare actual confirmed previous and new values only for unchanged capital/units;
// the existing movement engine remains solely responsible for capital changes.
export function valuationChangeWarnings(current,next){
 if(!current||!next||current.cost!==next.cost||current.units!==next.units||!(current.value>0)||!(next.date>current.date))return [];
 const gap=(Date.parse(next.date)-Date.parse(current.date))/86400000;
 if(gap<1||gap>7)return [];
 const ratio=next.value/current.value;
 if(ratio>.7&&ratio<1.3)return [];
 return [message('warning','large_recent_valuation_change','Existing holding',next.name,
  'Value changed from '+rupees(current.value)+' ('+current.date+') to '+rupees(next.value)+' ('+next.date+'), a '+percentage(ratio)+'% change over '+gap+' calendar day(s).',
  'Verify the actual NAV/value and any provider adjustment. Capital and units are unchanged.')];
}
export function mergeFinancialValidation(validation,additional=[]){
 if(validation.errors.length)return validation;
 return summarizeFinancialValidation([...validation.errors,...validation.warnings,...validation.infos,...additional]);
}
export function requireFinancialWarningReview(validation,acknowledged){
 if(validation.errors.length)throw Error('Correct the financial validation errors before uploading.');
 if(validation.warningCount&&acknowledged!==true)throw Error('Review the financial warnings and confirm that the values are verified before saving.');
}

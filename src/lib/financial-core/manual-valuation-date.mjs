// Advisory date detection only. A suggestion is made from explicit valuation labels
// in supported Manual holding tables; never from investment date, filename or upload time.
import {normalizeStatementHeader,requiredStatementHeaders,sourceDate} from './import.mjs';
import {excelCalendarDate} from './workbook.mjs';
const labels=new Set(['VALUATIONDATE','ACTUALVALUATIONDATE','CURRENTVALUATIONDATE','NAVDATE','CURRENTNAVDATE','ASOFVALUATIONDATE']);
const required=requiredStatementHeaders('manual');
const blank=v=>v==null||String(v).trim()==='';
const strictDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function parse(v,epoch){
 try{
  if(typeof v==='number')return typeof epoch==='boolean'?excelCalendarDate(v,epoch):null;
  if(typeof v!=='string')return null;
  const s=v.trim();if(strictDay(s))return s;
  // Only a named month with a four-digit year is unambiguous. Never infer
  // DD/MM vs MM/DD or century from a two-digit year.
  if(/^\d{1,2}[ -][a-z]{3}[ -]\d{4}$/i.test(s))return sourceDate(s);
 }catch{}
 return null;
}
export function suggestManualValuationDate(tables,{date1904,today}={}){
 const found=new Set();let explicit=false,uncertain=false,missing=false,holdingCount=0;
 const accept=v=>{explicit=true;const d=parse(v,date1904);if(!d||!strictDay(d)||strictDay(today)&&d>today){uncertain=true;return null;}found.add(d);return d;};
 for(const table of tables){
  let header=null,headerRow=-1;
  for(let i=0;i<table.length;i++){const cols=table[i].map(normalizeStatementHeader);if(required.every(k=>cols.includes(k))){header=cols;headerRow=i;break;}}
  if(!header)continue; // ignore instructions/other worksheets
  const meta=[];
  for(const row of table.slice(0,headerRow))for(let j=0;j<row.length;j++)if(labels.has(normalizeStatementHeader(row[j]))){
   explicit=true;const next=row[j+1];meta.push(accept(next));
  }
  for(let i=headerRow+1;i<table.length;i++){
   const row=table[i],cols=row.map(normalizeStatementHeader);
   if(required.every(k=>cols.includes(k))){header=cols;continue;}
   const name=String(row[header.indexOf('INVESTORNAME')]??'').trim();
   const instrument=row[header.indexOf('PRODUCTINVESTMENTNAME')];
   if(/^total\b/i.test(name)||blank(name)&&blank(instrument))continue;
   holdingCount++;
   const dateCols=header.flatMap((h,j)=>labels.has(h)?[j]:[]);
   const rowDates=[];
   for(const col of dateCols){if(blank(row[col]))continue;rowDates.push(accept(row[col]));}
   if(!rowDates.length&&!meta.some(Boolean))missing=true;
   if(dateCols.length&&rowDates.length!==dateCols.length&&rowDates.length)uncertain=true;
  }
 }
 if(!explicit||!holdingCount)return {status:'none'};
 if(uncertain||missing||found.size!==1)return {status:'unclear'};
 return {status:'suggested',date:[...found][0]};
}

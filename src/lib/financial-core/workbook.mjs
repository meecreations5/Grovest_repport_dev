import {posix} from 'node:path';
// Fundbazaar exports HTML fragments disguised as .xls, including nested layout tables.
// Preserve cell text (especially folio identifiers); never execute markup.
function decode(s){return s.replace(/&(#x[0-9a-f]+|#\d+|nbsp|amp|lt|gt|quot|apos);?/gi,(m,k)=>{if(k[0]==='#'){const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):m;}return ({nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[k.toLowerCase()]??m;});}
export function htmlTables(html){
 const stack=[],tables=[];let ignored=null;
 for(const token of html.match(/<!--[\s\S]*?-->|<[^>]*>|[^<]+|</g)||[]){
  if(token.startsWith('<!--'))continue;
  const tag=token.match(/^<\s*(\/?)\s*([a-z][\w:-]*)\b/i);
  if(!tag){const t=stack.at(-1);if(!ignored&&t?.cell)t.cell.push(decode(token));continue;}
  const end=!!tag[1],name=tag[2].toLowerCase();
  if(ignored){if(end&&name===ignored)ignored=null;continue;}
  if(!end&&['script','style'].includes(name)){ignored=name;continue;}
  const t=stack.at(-1);
  if(name==='table'){if(!end){if(t?.row){if(!t.cell&&t.row.length>=10)finishRow(t);else t.nested=true;}stack.push({rows:[],row:null,cell:null,nested:false});}else if(t){finishRow(t);tables.push(t.rows);stack.pop();}continue;}
  if(!t)continue;
  if(name==='tr'){finishRow(t);if(!end){t.row=[];t.nested=false;}continue;}
  if(name==='td'||name==='th'){finishCell(t);if(!end&&t.row)t.cell=[];continue;}
  if(name==='br'&&t.cell)t.cell.push(' ');
 }
 for(const t of stack.reverse()){if(t.row||t.cell)throw Error('Incomplete HTML row in valuation report. Download the complete report again.');tables.push(t.rows);}
 return tables.filter(rows=>rows.length);
}
function finishCell(t){if(t.cell){if(t.row)t.row.push(t.cell.join('').replace(/\s+/g,' ').trim());t.cell=null;}}
function finishRow(t){finishCell(t);if(t.row&&!t.nested&&t.row.length)t.rows.push(t.row);t.row=null;t.nested=false;}
// Excel stores calendar dates as serial numbers, not timestamps. Read raw serials and
// convert recognised financial-date columns with UTC-only arithmetic, including the 1904 epoch.
export function excelCalendarDate(serial,date1904=false){
 if(typeof serial!=='number'||!Number.isFinite(serial)||serial<0||serial>2958465)throw Error('Invalid Excel calendar date');
 const day=Math.floor(serial);
 if(!date1904&&(day<1||day===60))throw Error('Invalid Excel calendar date');
 const epoch=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,31);
 const time=epoch+(day-(!date1904&&day>60?1:0))*86400000;
 const iso=new Date(time).toISOString().slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))throw Error('Invalid Excel calendar date');
 return iso;
}
// OOXML additionally permits ISO date cells (t="d"). SheetJS may normalise them to a
// serial using a local timezone even with cellDates:false. Preserve the original lexical
// calendar day from the package XML, before sheet_to_json turns cells into row values.
const attr=(tag,name)=>{const escaped=name.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');const m=tag.match(new RegExp('(?:^|\\s)'+escaped+'\\s*=\\s*(["\'])(.*?)\\1','i'));return m?decode(m[2]):'';};
function xmlFile(book,path){
 const files=book.files||{},key=Object.keys(files).find(k=>k.replace(/^Root Entry\//,'').replace(/^\//,'')===path);
 if(!key)return '';
 const f=files[key],value=f?.content??f?.data??(typeof f==='string'?f:null);
 return value==null?'':typeof value==='string'?value:Buffer.from(value).toString('utf8');
}
function preserveIsoDates(book){
 if(!book.files)return;
 const root=xmlFile(book,'_rels/.rels');
 const doc=(root.match(/<(?:[\w-]+:)?Relationship\b[^>]*>/gi)||[]).find(t=>/\/officeDocument$/i.test(attr(t,'Type')));
 const wbPath=doc?posix.normalize(attr(doc,'Target').replace(/^\//,'')):'xl/workbook.xml';
 const wb=xmlFile(book,wbPath);
 if(!wb)return; // Non-OOXML binary or OpenDocument input has no workbook XML.
 const relPath=posix.join(posix.dirname(wbPath),'_rels',posix.basename(wbPath)+'.rels');
 const rels=xmlFile(book,relPath),paths=new Map();
 for(const tag of rels.match(/<(?:[\w-]+:)?Relationship\b[^>]*>/gi)||[]){
  const target=attr(tag,'Target');if(!target||attr(tag,'TargetMode').toLowerCase()==='external')continue;
  paths.set(attr(tag,'Id'),target.startsWith('/')?posix.normalize(target.slice(1)):posix.normalize(posix.join(posix.dirname(wbPath),target)));
 }
 for(const tag of wb.match(/<(?:[\w-]+:)?sheet\b[^>]*>/gi)||[]){
  const name=attr(tag,'name'),relationship=attr(tag,'r:id'),sheet=book.Sheets[name];
  if(!sheet||!paths.has(relationship))continue;
  const xml=xmlFile(book,paths.get(relationship));
  for(const cell of xml.matchAll(/<(?:[\w-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?c\s*>)/gi)){
   if(attr(cell[1],'t')!=='d')continue;
   const address=attr(cell[1],'r'),v=(cell[2]||'').match(/<(?:[\w-]+:)?v\b[^>]*>([^<]+)<\/(?:[\w-]+:)?v\s*>/i);
   if(!v)continue; // Empty date cells remain empty.
   if(!address||!/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(v[1]))throw Error('Invalid Excel ISO calendar date');
   const day=v[1].slice(0,10);
   if(!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)throw Error('Invalid Excel ISO calendar date');
   if(sheet[address]){sheet[address]={...sheet[address],t:'s',v:day};delete sheet[address].w;}
  }
 }
}
function calendarColumns(rows,date1904){
 const norm=v=>String(v??'').toUpperCase().replace(/[^A-Z0-9]/g,'');
 let cols=[];
 return rows.map(row=>{
  const labels=row.map(norm);
  if((labels.includes('INVESTORNAME')&&labels.some(x=>['INVESTMENTTYPE','PRODUCT','PRODUCTTYPE','INVESTMENTPRODUCT'].includes(x))||labels.includes('CLIENT')&&labels.includes('SCHEME'))){
   cols=labels.flatMap((label,i)=>['INVESTMENTDATE','NAVDATE','TRANDATE'].includes(label)?[i]:[]);
   return row;
  }
  return row.map((v,i)=>cols.includes(i)&&typeof v==='number'?excelCalendarDate(v,date1904):v);
 });
}
export function readWorkbookTables(buffer,XLSX,metadata){const html=buffer.toString('utf8').replace(/^\uFEFF/,'');if(/^\s*(?:<!DOCTYPE\s+html|<html\b|<table\b|<div\b|<head\b|<body\b)/i.test(html)){const tables=htmlTables(html);if(!tables.length)throw Error('No readable tables found in HTML valuation report.');return tables;}const book=XLSX.read(buffer,{type:'buffer',cellDates:false,raw:true,bookFiles:true});preserveIsoDates(book);const date1904=book.Workbook?.WBProps?.date1904===true||book.Workbook?.WBProps?.date1904===1||book.Workbook?.WBProps?.date1904==='1'||book.Workbook?.WBProps?.date1904==='true';if(metadata)metadata.date1904=date1904;return book.SheetNames.map(n=>calendarColumns(XLSX.utils.sheet_to_json(book.Sheets[n],{header:1,defval:'',raw:true}),date1904));}

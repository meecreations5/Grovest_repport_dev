import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {monthlyReviewV2,buildMonthlyReport,reportIdentity} from '../../src/lib/financial-core/monthly-review-v2.mjs';
registerHooks({resolve(spec,ctx,next){
 if(spec==='pdf-lib'&&process.env.GV_PDF_LIB)return next(pathToFileURL(process.env.GV_PDF_LIB).href,ctx);
 if(spec.startsWith('@/')||spec.startsWith('.')&&ctx.parentURL?.startsWith(pathToFileURL(resolve('src')).href)){
  let path=spec.startsWith('@/')?resolve('src',spec.slice(2)):resolve(dirname(fileURLToPath(ctx.parentURL)),spec);
  if(!existsSync(path)&&existsSync(path+'.js'))path+='.js';
  if(existsSync(path)&&/\.(js|mjs)$/.test(path))return next(pathToFileURL(path).href,ctx);
 }
 return next(spec,ctx);
}});
const {generateMonthlyReportPdf}=await import('../../src/lib/server/reportPdf.js');
const {PDFDocument}=await import('pdf-lib');
const holdings=[],valuations=[],transactions=[];
for(let i=0;i<23;i++){holdings.push({id:'h'+i,investorId:'qa',name:'QA Mutual Fund – '+i,source:'manual',product:'Mutual Fund',account:'Folio '+i,openingDate:'2026-11-01'});valuations.push({investmentId:'h'+i,investorId:'qa',date:'2026-11-30',cost:100000,value:100000,units:null},{investmentId:'h'+i,investorId:'qa',date:'2026-12-31',cost:100000,value:110000,units:null});}
const r=monthlyReviewV2({month:'2026-12',commencement:'2026-11-01',investorId:'qa',holdings,valuations,transactions,today:'2027-01-01'});
assert.equal(r.ready,true);
const report=buildMonthlyReport(r,{name:'Suraj ₹ Test'},reportIdentity('qa','2026-12'),1,'Test note with ₹ and unicode. '.repeat(40));
const bytes=await generateMonthlyReportPdf(report);assert.ok(bytes.length>10000);const pdf=await PDFDocument.load(bytes);assert.ok(pdf.getPageCount()>=6);assert.match(pdf.getTitle(),/Wealth Review/i);
console.log('PASS actual branded PDF: '+pdf.getPageCount()+' pages; '+bytes.length+' bytes; 23 holdings, Indian currency, long note');

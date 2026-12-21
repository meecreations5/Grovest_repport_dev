import {validateStatementFinancials,mergeFinancialValidation,requireFinancialWarningReview} from '@/lib/financial-core/financial-validation.mjs';
import {normalizeClassification} from '@/lib/financial-core/classification.mjs';
import {cashBalance} from '@/lib/financial-core/reallocation.mjs';
import {DEFAULT_CATALOG,validateCatalog} from '@/lib/financial-core/catalog.mjs';
import { NextResponse } from 'next/server';
import { verifyStaffRequest, AppRequestError, appRequestErrorStatus, adminStorage } from '@/lib/server/firebaseAdmin';
import { getFinancialCoreDb, FC_COLLECTIONS as C } from '@/lib/server/financialCoreDb';
import { commitFinancialCore } from '@/lib/server/financialCoreService';
import { matchStatementInvestors } from '@/lib/financial-core/matching.mjs';
import { discoverStatementInvestors,parseStatementTables } from '@/lib/financial-core/import.mjs';
import {createHash} from 'node:crypto';
import * as XLSX from 'xlsx';
import { readWorkbookTables } from '@/lib/financial-core/workbook.mjs';
import { suggestManualValuationDate } from '@/lib/financial-core/manual-valuation-date.mjs';
export const runtime='nodejs';
async function admin(request){const actor=await verifyStaffRequest(request);if(!['admin','super_admin'].includes(actor.role))throw new AppRequestError('Administrator required',403);return actor;}
async function directory(db,forMatching=false){const snap=await db.collection('investors').get();return snap.docs.flatMap(d=>{const v=d.data();const active=!v.isDeleted&&v.status!=='inactive'&&!['deleted','disabled'].includes(v.lifecycleStatus);const profile={id:d.id,name:String(v.fullName||v.name||d.id)};return forMatching?[{...profile,active,panNumber:v.panNumber,panNormalized:v.panNormalized}]:active?[profile]:[];});}
export async function GET(request){try{await admin(request);const db=getFinancialCoreDb();const [s,inv,uploads,catalog,movements]=await Promise.all([db.collection(C.settings).doc('core').get(),db.collection(C.investments).limit(5001).get(),db.collection(C.uploads).orderBy('createdAt','desc').limit(20).get(),db.collection(C.settings).doc('catalog').get(),db.collection(C.transactions).where('cashFlow','==','reallocation').limit(5001).get()]);if(movements.size>5000)throw new AppRequestError("Internal movement history exceeds workspace limit",409);const internalByInvestor={};for(const doc of movements.docs){const t=doc.data();(internalByInvestor[t.investorId]??=[]).push(t);}const pendingByInvestor=Object.fromEntries(Object.entries(internalByInvestor).map(([id,ts])=>[id,cashBalance(ts)]));if(Object.values(pendingByInvestor).some(v=>v<0))throw new AppRequestError("Invalid internal funds balance",409);const pendingReinvestment=Math.round(Object.values(pendingByInvestor).reduce((n,v)=>n+v,0)*100)/100;if(inv.size>5000)throw new AppRequestError("Portfolio exceeds workspace limit",409);return NextResponse.json({pendingReinvestment,pendingByInvestor,catalog:catalog.exists?validateCatalog(catalog.data().catalog):DEFAULT_CATALOG,commencement:s.exists?s.data().commencement:null,rows:inv.docs.map(d=>({...d.data(),...normalizeClassification(d.data(),{strict:false}),id:d.id})),investors:await directory(db),uploads:uploads.docs.map(d=>({id:d.id,...d.data()}))},{headers:{"Cache-Control":"private, no-store"}});}catch(e){return NextResponse.json({error:e.message},{status:appRequestErrorStatus(e)});}}
export async function POST(request){
 let stage='Authentication',dateSuggestion;
 const suggestionFields=()=>dateSuggestion?{dateSuggestion}:{};
 try{
  const actor=await admin(request);let body;
  if(request.headers.get('content-type')?.includes('multipart/form-data')){
   stage='Upload request';const form=await request.formData();const file=form.get('file');
   if(!file||typeof file.arrayBuffer!=='function'||!file.size||file.size>5*1024*1024)throw Error('Select a non-empty Excel file up to 5 MB.');
   if(form.get('kind')!=='auto')throw Error('File uploads support automatic opening balances and valuations only.');
   const source=form.get('source');if(!['manual','fundbazaar'].includes(source))throw Error('Unsupported upload source.');
   stage='Workbook reading';const bytes=Buffer.from(await file.arrayBuffer());const workbookMeta={};const parsed=readWorkbookTables(bytes,XLSX,workbookMeta);
   // Only the opt-in read-only preview may suggest a different Manual date.
   // Confirmation always uses the explicit submitted date and original checks.
   let valuationDate=form.get('valuationDate');
   if(source==='manual'&&form.get('confirm')!=='true'&&form.get('suggestValuationDate')==='true'){
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    dateSuggestion=suggestManualValuationDate(parsed,{...workbookMeta,today});
    if(dateSuggestion.status==='suggested')valuationDate=dateSuggestion.date;
   }
   stage='Spreadsheet validation';let validation=validateStatementFinancials(parsed,source,valuationDate);
   if(validation.errorCount)return NextResponse.json({error:'Correct the financial validation errors in the Excel file before uploading.',validation,...suggestionFields()},{status:400});
   const identities=discoverStatementInvestors(parsed,source,valuationDate);
   stage='Investor directory';const investors=await directory(getFinancialCoreDb(),true);
   stage='Investor matching';const supplied=JSON.parse(form.get('mapping')||'{}');
   if(!supplied||typeof supplied!=='object'||Array.isArray(supplied))throw Error('Invalid investor selection. Select investors again.');
   const {mapping,matches}=matchStatementInvestors(identities,investors,supplied);
   if(form.get('discover')==='true'||matches.some(m=>!m.investorId))return NextResponse.json({matches,requiresMapping:true,validation,...suggestionFields()});
   stage='Financial row validation';body={kind:form.get('kind'),commencement:form.get('commencement'),rows:parseStatementTables(parsed,source,valuationDate,mapping)};
   stage='Financial preview';const preview=await commitFinancialCore(actor,body,true);
   validation=mergeFinancialValidation(validation,preview.valuationWarnings||[]);
   if(validation.errorCount)return NextResponse.json({error:'Correct the financial validation errors before uploading.',validation,...suggestionFields()},{status:400});
   const sha256=createHash('sha256').update(bytes).digest('hex');const filePreviewId=createHash('sha256').update(JSON.stringify([preview.previewId,sha256,matches,validation])).digest('hex');
   if(form.get('confirm')!=='true'||preview.duplicate)return NextResponse.json({...preview,previewId:filePreviewId,input:body,matches,validation,...suggestionFields()});
   if(form.get('previewId')!==filePreviewId)throw Error('Upload changed; preview again');
   if(validation.warningCount&&form.get('acknowledgeWarnings')!=='true')return NextResponse.json({error:'Review the financial warnings and confirm that the values are verified before saving.',validation},{status:400});
   requireFinancialWarningReview(validation,form.get('acknowledgeWarnings')==='true');
   const validationReview=validation.warningCount?{warningCount:validation.warningCount,codes:[...new Set(validation.warnings.map(w=>w.code))]}:null;
   stage='Original statement archive';const path=`financial-core-statements/${preview.operationId}/${sha256}`;const name=String(file.name||'statement.xls').replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,200);if(!/\.xlsx?$/i.test(name))throw Error('Select an XLS or XLSX file');
   const object=adminStorage.bucket().file(path);try{await object.save(bytes,{resumable:false,metadata:{contentType:'application/octet-stream',cacheControl:'private, no-store'},preconditionOpts:{ifGenerationMatch:0}});}catch(e){if(Number(e.code)!==412)throw e;}
   stage='Financial confirmation';return NextResponse.json(await commitFinancialCore(actor,{...body,previewId:preview.previewId},false,{operationId:preview.operationId,name,path,sha256,size:bytes.length,...(validationReview?{validationReview}:{})}));
  }
  stage='Financial request';body=await request.json();if(body.kind==='auto'&&body.preview!==true)throw Error('Confirm the original statement using the file upload screen');stage=body.preview===true?'Financial preview':'Financial confirmation';return NextResponse.json(await commitFinancialCore(actor,body,body.preview===true));
 }catch(e){
  const message=String(e?.message||'Unknown error');
  const infrastructure=stage==='Authentication'||stage==='Investor directory'||(e?.code&&!(e instanceof AppRequestError));
  const detail=e instanceof AppRequestError?message:infrastructure?'Unable to complete this step. Check the server console and permissions.':message==='Invalid value'?'The server rejected a value at this step. Check the workbook format or request and the server console.':message;
  console.error('[financial-core]',stage,e?.name||'Error',e?.code||'',message==='Invalid value'?'Invalid value':infrastructure?'Infrastructure error (details withheld)':'Validation failed');
  return NextResponse.json({error:`${stage}: ${detail}`,stage,...suggestionFields()},{status:appRequestErrorStatus(e,infrastructure?500:400)});
 }
}

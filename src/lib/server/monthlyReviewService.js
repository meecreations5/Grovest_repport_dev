import {randomUUID,createHash} from 'node:crypto';
import {adminBucket,AppRequestError,canStaffAccessRecord,canInvestorAccessReport} from './firebaseAdmin';
import {getFinancialCoreDb,FC_COLLECTIONS as C} from './financialCoreDb';
import {monthlyReviewV2,annualReturn,financialFingerprint,reportIdentity,monthBounds,validateClosePolicy,buildMonthlyReport} from '../financial-core/monthly-review-v2.mjs';
import {generateMonthlyReportPdf} from './reportPdf';
const stamp=()=>new Date().toISOString();
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const fail=(message,status=409)=>{throw new AppRequestError(message,status);};
export const isMonthlyAdmin=a=>['admin','super_admin'].includes(a.role);
export const monthlyId=id=>{if(typeof id!=='string'||!/^[\w-]{1,128}$/.test(id))fail('Invalid identifier',400);return id;};
const docs=s=>s.docs.map(d=>({...d.data(),id:d.id}));
const root=(db,id)=>db.collection(C.monthlyReports).doc(id);
const ver=(ref,id)=>ref.collection('versions').doc(id);
const checkSize=data=>{if(Buffer.byteLength(JSON.stringify(data))>700000)fail('Report exceeds supported document size; contact administrator');};
const listRows=async(tx,db,c,id,limit=10000)=>{const s=await tx.get(db.collection(c).where('investorId','==',id).limit(limit+1));if(s.size>limit)fail('Financial evidence exceeds supported limit');return docs(s);};
async function investorFor(tx,db,actor,id){
 const s=await tx.get(db.collection('investors').doc(monthlyId(id)));if(!s.exists||s.data().isDeleted||s.data().lifecycleStatus==='deleted')fail('Investor not found',404);
 const inv=s.data();if(!isMonthlyAdmin(actor)&&!(actor.role==='advisor'&&canStaffAccessRecord(actor,inv))&&!(actor.role==='investor'&&actor.activeInvestorId===id&&actor.portalEnabled!==false))fail('Investor access denied',403);return inv;
}
async function evidence(tx,db,actor,id,month){
 if(!isMonthlyAdmin(actor))fail('Administrator required',403);
 const investor=await investorFor(tx,db,actor,id),setting=await tx.get(db.collection(C.settings).doc('core'));
 if(!setting.exists||!setting.data().commencement)fail('Register opening balances first');
 if(investor.status==='inactive'||['disabled','deleted'].includes(investor.lifecycleStatus))fail('Investor is not active');
 const {previous}=monthBounds(month),keys=new Set([previous.slice(0,7),month]);
 for(let i=1;i<=+month.slice(5);i++){const k=month.slice(0,4)+'-'+String(i).padStart(2,'0');keys.add(k);keys.add(monthBounds(k).previous.slice(0,7));}
 const [holdings,valuations,transactions,plans,allocations,trades,policyDocs]=await Promise.all([listRows(tx,db,C.investments,id,5000),listRows(tx,db,C.valuations,id),listRows(tx,db,C.transactions,id),listRows(tx,db,C.sipPlans,id,5000),listRows(tx,db,C.goalAllocations,id,5000),listRows(tx,db,C.trading,id,5000),Promise.all([...keys].map(k=>tx.get(db.collection(C.settings).doc('month-close-'+k))))]);
 const policies=Object.fromEntries([...keys].map((k,i)=>[k,policyDocs[i].exists?validateClosePolicy(k,policyDocs[i].data().entries):[]]));
 const input={month,commencement:setting.data().commencement,investorId:id,holdings,valuations,transactions,plans,allocations,trades,policies,today:today()};
 const review=monthlyReviewV2(input);review.ytdReturn=annualReturn(input,review);
 return {investor,review,fingerprint:financialFingerprint(review)};
}
export async function previewMonthly(actor,id,month){
 const db=getFinancialCoreDb();
 return db.runTransaction(async tx=>{const e=await evidence(tx,db,actor,id,month),r=await tx.get(root(db,reportIdentity(id,month))),d=r.data()||{},draft=d.draftVersionId?(await tx.get(ver(root(db,reportIdentity(id,month)),d.draftVersionId))).data():null;return {staleDraft:!!d.draftVersionId&&draft?.fingerprint!==e.fingerprint,investorId:id,name:e.investor.fullName||e.investor.name||id,reportId:reportIdentity(id,month),review:e.review,fingerprint:e.fingerprint,workflowStatus:d.workflowStatus||null,draftVersionId:d.draftVersionId||null,publishedVersion:d.publishedVersion||0};},{readOnly:true});
}
export async function closePolicy(actor,month,entries){
 if(!isMonthlyAdmin(actor))fail('Administrator required',403);monthBounds(month);
 const ref=getFinancialCoreDb().collection(C.settings).doc('month-close-'+month);
 if(entries===undefined){const s=await ref.get();return s.data()?.entries||[];}
 const clean=validateClosePolicy(month,entries);if(clean.some(e=>e.closingDate>today()))fail('Closing evidence date cannot be in the future',400);
 await ref.set({month,entries:clean,updatedAt:stamp(),updatedBy:actor.uid});return clean;
}
export async function generateMonthly(actor,{investorId,month,fingerprint,revision=false}){
 const db=getFinancialCoreDb(),id=reportIdentity(monthlyId(investorId),month),ref=root(db,id);
 return db.runTransaction(async tx=>{
  const e=await evidence(tx,db,actor,investorId,month),s=await tx.get(ref),r=s.data()||{};
  if(!e.review.ready)fail(e.review.issues.filter(i=>i.severity==='block').map(i=>i.message).slice(0,3).join('; '));
  if(fingerprint&&fingerprint!==e.fingerprint)fail('Financial evidence changed; refresh preview');
  if(r.activePublishedVersionId&&!revision&&!r.draftVersionId)return {reportId:id,status:'Published',duplicate:true};
  if(r.draftVersionId){const v=await tx.get(ver(ref,r.draftVersionId));if(v.exists&&v.data().fingerprint===e.fingerprint)return {reportId:id,status:r.workflowStatus,versionId:r.draftVersionId,duplicate:true};}
  const number=(r.versionCounter||0)+1;if(number>100)fail('Report version limit reached');const versionId='v'+number+'_'+randomUUID(),report=buildMonthlyReport(e.review,e.investor,id,number);
  checkSize(report);
  tx.create(ver(ref,versionId),{version:number,status:'draft',fingerprint:e.fingerprint,report,createdAt:stamp(),createdBy:actor.uid});
  tx.set(ref,{investorId,month,reportMonthKey:month,financialCoreVersion:'1.5.0',status:r.activePublishedVersionId?'completed':'draft',investorVisible:!!r.activePublishedVersionId,workflowStatus:'draft',versionCounter:number,draftVersionId:versionId,updatedAt:stamp()},{merge:true});
  return {reportId:id,status:'Draft',versionId};
 });
}
export async function approveMonthly(actor,{reportId,versionId,note}) {
 const db=getFinancialCoreDb(),ref=root(db,monthlyId(reportId));if(!isMonthlyAdmin(actor))fail('Administrator required',403);
 if(note!==undefined&&(typeof note!=='string'||note.length>2000))fail('Advisor note is too long',400);
 return db.runTransaction(async tx=>{
  const s=await tx.get(ref),r=s.data();if(!r||!r.draftVersionId||r.draftVersionId!==versionId)fail('Draft changed; reload');
  const vref=ver(ref,versionId),vs=await tx.get(vref),v=vs.data(),e=await evidence(tx,db,actor,r.investorId,r.month);
  if(!v||!e.review.ready||v.fingerprint!==e.fingerprint)fail('Financial evidence changed; generate a fresh draft');
  note=note??v.report.advisorNote?.content??'';if(v.status==='approved'&&v.report.advisorNote?.content===note)return {status:'Approved'};
  if(!['draft','approved'].includes(v.status))fail('Only a draft may be approved');
  const report={...v.report,advisorNote:{content:note}};checkSize(report);
  tx.update(vref,{status:'approved',report,approvedAt:stamp(),approvedBy:actor.uid});tx.update(ref,{workflowStatus:'approved',updatedAt:stamp()});return {status:'Approved'};
 });
}
export async function publishMonthly(actor,{reportId,versionId}){
 if(!isMonthlyAdmin(actor))fail('Administrator required',403);
 const db=getFinancialCoreDb(),ref=root(db,monthlyId(reportId));monthlyId(versionId);
 const prep=await db.runTransaction(async tx=>{
  const r=(await tx.get(ref)).data();if(!r)fail('Report not found',404);
  if(r.activePublishedVersionId===versionId)return {duplicate:true};
  if(r.draftVersionId!==versionId)fail('Draft changed; reload');
  const v=(await tx.get(ver(ref,versionId))).data(),e=await evidence(tx,db,actor,r.investorId,r.month);
  if(!v||v.status!=='approved'||!e.review.ready||v.fingerprint!==e.fingerprint)fail('Approved report is stale or not ready; regenerate and approve');
  return {v};
 },{readOnly:true});
 if(prep.duplicate)return {status:'Published',duplicate:true};
 const pdf=Buffer.from(await generateMonthlyReportPdf(prep.v.report)),sha256=createHash('sha256').update(pdf).digest('hex'),path='monthly-reports/fc150/'+reportId+'/'+versionId+'/'+randomUUID()+'.pdf';
 await adminBucket.file(path).save(pdf,{resumable:false,metadata:{contentType:'application/pdf',cacheControl:'private,no-store'}});
 try{
  const result=await db.runTransaction(async tx=>{
   const r=(await tx.get(ref)).data();if(r?.activePublishedVersionId===versionId)return {duplicate:true,status:'Published'};
   if(!r||r.draftVersionId!==versionId)fail('Draft changed during PDF generation');
   const vref=ver(ref,versionId),v=(await tx.get(vref)).data(),e=await evidence(tx,db,actor,r.investorId,r.month);
   if(!v||v.status!=='approved'||v.approvedAt!==prep.v.approvedAt||v.report.advisorNote?.content!==prep.v.report.advisorNote?.content||v.fingerprint!==prep.v.fingerprint||!e.review.ready||e.fingerprint!==v.fingerprint)fail('Approval or financial evidence changed during publication');
   tx.update(vref,{status:'published',publishedAt:stamp(),publishedBy:actor.uid,pdfStoragePath:path,sha256});
   tx.update(ref,{status:'completed',workflowStatus:'published',investorVisible:true,activePublishedVersionId:versionId,publishedVersion:v.version,draftVersionId:null,summary:v.report.summary,updatedAt:stamp()});
   const uid=e.investor.portalUid||e.investor.investorPortalUid;
   if(uid&&e.investor.portalEnabled!==false)tx.set(db.collection('notifications').doc(reportId+'_'+versionId),{recipientUid:uid,recipientType:'investor',investorId:r.investorId,title:'Monthly Wealth Review available',message:'Your '+r.month+' Wealth Review is ready.',eventType:'monthly_report_published',link:'/investor/reports/'+reportId,reportId,status:'unread',createdAt:stamp(),readAt:null,createdByUid:actor.uid});
   return {status:'Published'};
  });
  if(result.duplicate)await adminBucket.file(path).delete().catch(()=>{});return result;
 }catch(e){/* A commit response can be ambiguous; retain the private artifact rather than risk deleting a published PDF. */throw e;}
}
export async function discardMonthlyDraft(actor,{reportId,versionId}){
 if(!isMonthlyAdmin(actor))fail('Administrator required',403);
 const db=getFinancialCoreDb(),ref=root(db,monthlyId(reportId));monthlyId(versionId);
 return db.runTransaction(async tx=>{
  const r=(await tx.get(ref)).data();if(!r||r.draftVersionId!==versionId)fail('Draft changed; reload');
  const vref=ver(ref,versionId),v=(await tx.get(vref)).data();if(!v||!['draft','approved'].includes(v.status))fail('Only an unpublished draft may be discarded');
  if(r.activePublishedVersionId){tx.update(vref,{status:'discarded',discardedAt:stamp(),discardedBy:actor.uid});tx.update(ref,{draftVersionId:null,workflowStatus:'published',updatedAt:stamp()});}
  else {const versions=await tx.get(ref.collection('versions').limit(101));if(versions.size>100||versions.docs.some(x=>x.data().status==='published'))fail('Cannot discard report history');for(const doc of versions.docs)tx.delete(doc.ref);tx.delete(ref);}
  tx.create(db.collection(C.auditLogs).doc(randomUUID()),{kind:'monthly_draft_discarded',investorId:r.investorId,reportId,versionId,createdAt:stamp(),actorUid:actor.uid});
  return {status:'Discarded'};
 });
}
const safeLegacy=r=>r?.status==='completed'&&r.investorVisible===true&&typeof r.pdfStoragePath==='string'&&r.pdfStoragePath.startsWith('monthly-reports/')&&!r.pdfStoragePath.includes('..');
export async function listMonthly(actor,id){
 const db=getFinancialCoreDb();return db.runTransaction(async tx=>{await investorFor(tx,db,actor,id);const [r,l]=await Promise.all([listRows(tx,db,C.monthlyReports,id,500),listRows(tx,db,'monthlyReports',id,500)]);
 return [...r.filter(x=>isMonthlyAdmin(actor)||actor.role==='advisor'&&x.activePublishedVersionId||canInvestorAccessReport(actor,x)).map(x=>({id:x.id,month:x.month,status:isMonthlyAdmin(actor)?x.workflowStatus:'published',publishedVersion:x.publishedVersion||0,summary:x.summary||null})),...l.filter(safeLegacy).map(x=>({id:x.id,month:x.reportMonthKey||x.month||'',status:'published',legacy:true,publishedVersion:x.publishedVersion||1}))].sort((a,b)=>String(b.month).localeCompare(String(a.month)));},{readOnly:true});
}
export async function getMonthly(actor,id,requestedVersion=null,pdfOnly=false){
 const db=getFinancialCoreDb();return db.runTransaction(async tx=>{
  const ref=root(db,monthlyId(id)),s=await tx.get(ref);
  if(!s.exists){const l=(await tx.get(db.collection('monthlyReports').doc(id))).data();if(!safeLegacy(l))fail('Published report not found',404);await investorFor(tx,db,actor,l.investorId);if(actor.role==='investor'&&!canInvestorAccessReport(actor,l))fail('Report access denied',403);return {reportId:id,legacy:true,status:'published',month:l.reportMonthKey||l.month||'',...(pdfOnly?{path:l.pdfStoragePath}:{})};}
  const r=s.data();await investorFor(tx,db,actor,r.investorId);if(actor.role==='investor'&&!canInvestorAccessReport(actor,r))fail('Report access denied',403);
  const versionId=requestedVersion?monthlyId(requestedVersion):(pdfOnly?r.activePublishedVersionId:isMonthlyAdmin(actor)?r.draftVersionId||r.activePublishedVersionId:r.activePublishedVersionId);
  if(!versionId)fail('Published report not found',404);
  const v=(await tx.get(ver(ref,versionId))).data();if(!v||((pdfOnly||!isMonthlyAdmin(actor))&&v.status!=='published'))fail('Published version not found',404);
  if(pdfOnly){if(!v.pdfStoragePath?.startsWith('monthly-reports/fc150/'+id+'/'+versionId+'/'))fail('PDF unavailable',404);return {path:v.pdfStoragePath,sha256:v.sha256};}
  const versions=await tx.get(ref.collection('versions').limit(101));if(versions.size>100)fail('Version history exceeds supported limit');
  return {reportId:id,versionId,status:v.status,report:v.report,publishedVersion:r.publishedVersion||0,activePublishedVersionId:r.activePublishedVersionId||null,versions:docs(versions).filter(x=>x.status==='published').map(x=>({id:x.id,version:x.version,publishedAt:x.publishedAt})).sort((a,b)=>b.version-a.version)};
 },{readOnly:true});
}

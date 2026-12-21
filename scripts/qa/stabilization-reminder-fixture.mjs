import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const records = new Map();
const messages = [];
let failAdvisorOnce = true;
let failAuditOnce = false;
let failNotificationOnce = false;
let checks = 0;
const key=(c,id)=>`${c}/${id}`;
const DEL='__DELETE__';
function updateNested(target,field,value){
  const parts=field.split('.');
  let row=target;
  for (const part of parts.slice(0,-1)) row=row[part] ||= {};
  if(value===DEL) delete row[parts.at(-1)]; else row[parts.at(-1)]=value;
}
function makeRef(collection,id){
  return {
    id,
    async get(){const data=records.get(key(collection,id));return {id,ref:this,exists:!!data,data:()=>data};},
    async update(values){let row=records.get(key(collection,id));if(!row)throw Error('not found');for(const [field,value] of Object.entries(values))updateNested(row,field,value);},
    async set(values){const row=records.get(key(collection,id))||{};Object.entries(values).forEach(([field,value])=>updateNested(row,field,value));records.set(key(collection,id),row);},
    async create(data){if(failNotificationOnce&&collection==='notifications'){failNotificationOnce=false;throw Error('simulated Firestore notification failure');}if(records.has(key(collection,id))){const e=Error('already exists');e.code=6;throw e;}records.set(key(collection,id),data);}
  };
}
let autoId=0;
const db={
  collection(collection){return{
    doc(id=`auto_${++autoId}`){return makeRef(collection,id)},
    async add(data){if(failAuditOnce&&collection==='communicationLogs'){failAuditOnce=false;throw Error('simulated audit write failure');}return makeRef(collection,`new_${++autoId}`).set(data);},
    where(){throw Error('whole-collection scan not used in this fixture');}
  }},
  async runTransaction(handler){const actions=[];const tx={get:ref=>ref.get(),update:(ref,data)=>actions.push(()=>ref.update(data))};const result=await handler(tx);for(const act of actions)await act();return result;}
};
const dependencies={
  'node:crypto':{createHash},
  'firebase-admin/firestore':{FieldValue:{delete:()=>DEL}},
  'next/server':{NextResponse:{json:(body,opts)=>Response.json(body,opts)}},
  '@/lib/server/secureCompare':{secureSecretMatch:(given,expected)=>given===expected},
  '@/lib/server/firebaseAdmin':{adminDb:db},
  '@/lib/server/brevoMailer':{sendTransactionalEmail:async({to})=>{const email=to[0].address;messages.push(email);if(failAdvisorOnce&&email==='advisor@growvest.info'){failAdvisorOnce=false;throw Error('temporary SMTP failure');}return{skipped:false,messageId:`smtp_${messages.length}`}}},
  '@/lib/server/ics':{createMeetingIcs:()=> 'BEGIN:VCALENDAR'},
  '@/lib/server/emailTemplates':{meetingEmailContent:()=>({subject:'Meeting Reminder',html:'<p>Reminder</p>',text:'Reminder'})},
  '@/lib/server/settingsServer':{getAdvisorEmailProfile:async()=>({fullName:'Advisor'}),getServerBranding:async()=>({companyName:'GrowVest'}),getServerCommunicationSettings:async()=>({senderName:'GrowVest',senderEmail:'noreply@growvest.info'})}
};
const context=vm.createContext({console,Response,Headers,process:{env:{CRON_SECRET:'QA_SECRET'}},URL,Date,Math,String,Number,Array,Object,Boolean,Promise,Error,Map,Set,RegExp});
const location='src/app/api/cron/meeting-reminders/route.js';
const source=fs.readFileSync(location,'utf8');
const mod=new vm.SourceTextModule(source,{context,identifier:location});
await mod.link((specifier)=>{const dep=dependencies[specifier];if(!dep)throw Error(`Missing mocked import ${specifier}`);return new vm.SyntheticModule(Object.keys(dep),function(){Object.entries(dep).forEach(([name,val])=>this.setExport(name,val))},{context,identifier:specifier})});
await mod.evaluate();
const run=async(id)=>{const resp=await mod.namespace.GET({headers:new Headers({'x-cron-secret':'QA_SECRET'}),url:`http://localhost/api/cron/meeting-reminders?meetingId=${id}`});return {status:resp.status,body:await resp.json()}};
const test=(label,fn)=>{fn();checks++;console.log('PASS',label)};
const meeting=(id,override={})=>({
  title:'Financial Review',investorName:'Client',investorId:'investor_test',investorEmail:'client@example.com',investorVisible:true,investorPortalUid:'portal_investor',
  advisorUid:'advisor_one',advisorName:'Advisor',advisorEmail:'advisor@growvest.info',meetingCode:id,status:'scheduled',startTime:'14:00',
  startAt:new Date(Date.now()+45*60*1000),communicationSettings:{sendInvestorEmail:true,sendAdvisorEmail:true,reminder1Hour:true,reminder24Hours:true},
  ...override
});
const notifications=()=>[...records.keys()].filter(x=>x.startsWith('notifications/'));
records.set(key('meetings','meeting_A'),meeting('meeting_A'));
let response=await run('meeting_A');
test('first reminder is partial when advisor email fails',()=>{assert.equal(response.status,200);assert.equal(response.body.results[0].status,'partial_or_failed');assert.equal(records.get(key('meetings','meeting_A')).reminders?.sent1HourAt,undefined)});
test('successful client message persists its own recipient status',()=>{assert.equal(records.get(key('meetings','meeting_A')).reminderDeliveries['1_hour'].client.status,'sent');assert.equal(records.get(key('meetings','meeting_A')).reminderDeliveries['1_hour'].advisor.status,'failed')});
test('two in-app notifications created, no more',()=>assert.equal(notifications().length,2));
response=await run('meeting_A');
test('retry sends only previously failed advisor email',()=>{assert.equal(response.body.results[0].status,'sent');assert.deepEqual(messages,['client@example.com','advisor@growvest.info','advisor@growvest.info'])});
test('retry does not create duplicate in-app notifications',()=>assert.equal(notifications().length,2));
test('successful retry marks the reminder completed',()=>assert.ok(records.get(key('meetings','meeting_A')).reminders.sent1HourAt));
response=await run('meeting_A');
test('completed reminder is not sent a third time',()=>{assert.equal(response.body.results[0].status,'not_due');assert.equal(messages.length,3)});
// Failure writing a communication audit log must not retry an email that SMTP accepted.
failAuditOnce=true;
records.set(key('meetings','meeting_B'),meeting('meeting_B',{advisorEmail:'',advisorUid:''}));
const beforeAudit=messages.length;
response=await run('meeting_B');
test('successful email remains successful when audit-log write fails',()=>{assert.equal(response.body.results[0].status,'sent');assert.equal(messages.length,beforeAudit+1)});
response=await run('meeting_B');
test('audit-log failure does not cause repeat email',()=>assert.equal(messages.length,beforeAudit+1));
// Notification write failure must not re-email clients when retrying in-app delivery.
failNotificationOnce=true;
records.set(key('meetings','meeting_C'),meeting('meeting_C',{advisorEmail:'',advisorUid:''}));
const beforeNotification=messages.length;
response=await run('meeting_C');
test('failed notification does not falsely mark reminder complete',()=>assert.equal(response.body.results[0].status,'partial_or_failed'));
response=await run('meeting_C');
test('notification-only retry does not re-send accepted email',()=>{assert.equal(messages.length,beforeNotification+1);assert.equal(response.body.results[0].status,'sent')});
console.log(`Reminder resilience fixture: ${checks} checks passed.`);

// Reproduces the import/branding dependency chain without Firebase credentials.
// Run: node --experimental-vm-modules --test scripts/qa/fc1501-storage-initialisation-fixture.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const adminSource=await fs.readFile(new URL('../../src/lib/server/firebaseAdmin.js',import.meta.url),'utf8');
const brandingSource=await fs.readFile(new URL('../../src/lib/server/settingsServer.js',import.meta.url),'utf8');

async function boot(env={}, {existing, sdkError}={}){
 const context=vm.createContext({process:{env},console});
 const calls=[];
 const file={save:async()=>{},download:async()=>[Buffer.from('QA PDF')],delete:async()=>{}};
 const sdkBucket={file(...args){calls.push(['file',...args]);return file;}};
 const sdk={
  'firebase-admin/app':{applicationDefault:()=>({adc:true}),cert:opts=>({opts}),getApps:()=>existing?[existing]:[],initializeApp:options=>({options})},
  'firebase-admin/auth':{getAuth:()=>({})},
  'firebase-admin/app-check':{getAppCheck:()=>({})},
  'firebase-admin/firestore':{getFirestore:()=>({collection:()=>({doc:()=>({get:async()=>({exists:false})})})})},
  'firebase-admin/storage':{getStorage:app=>({bucket(name){
   calls.push(['bucket',name]);
   if(sdkError)throw sdkError;
   if(!(name||app.options.storageBucket))throw Object.assign(new Error('Bucket name not specified or invalid'),{code:'storage/invalid-argument'});
   return sdkBucket;
  }})},
  'firebase-admin/messaging':{getMessaging:()=>({})}
 };
 const admin=new vm.SourceTextModule(adminSource,{context});
 await admin.link(async spec=>{const exports=sdk[spec];assert.ok(exports,spec);return new vm.SyntheticModule(Object.keys(exports),function(){for(const [key,value] of Object.entries(exports))this.setExport(key,value);},{context});});
 await admin.evaluate();
 const branding=new vm.SourceTextModule(brandingSource,{context});
 await branding.link(async spec=>{assert.equal(spec,'@/lib/server/firebaseAdmin');return admin;});
 await branding.evaluate();
 return {api:admin.namespace,branding:branding.namespace,calls,file};
}
const configuredError=e=>e.statusCode===503&&e.code==='storage_bucket_unconfigured';

test('build collection/branding import without a Storage bucket never selects a bucket',async()=>{
 const {api,branding,calls}=await boot();
 assert.deepEqual(calls,[]);
 assert.equal((await branding.getServerBranding()).companyName,'GrowVest');
 assert.deepEqual(calls,[]);
 assert.throws(()=>api.adminBucket.file('private.pdf'),configuredError);
 assert.equal(api.appRequestErrorStatus(new api.AppRequestError('not configured',503)),503);
 assert.deepEqual(calls,[]);
});

test('explicit admin bucket takes precedence and is resolved only when file accessed',async()=>{
 const {api,calls,file}=await boot({FIREBASE_ADMIN_STORAGE_BUCKET:'  qa-admin.firebasestorage.app  ',NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:'qa-public.appspot.com'});
 assert.deepEqual(calls,[]);
 const options={generation:'1'};
 assert.equal(api.adminBucket.file('reports/one.pdf',options),file);
 assert.deepEqual(calls,[['bucket','qa-admin.firebasestorage.app'],['file','reports/one.pdf',options]]);
 assert.equal(api.adminApp.options.storageBucket,'qa-admin.firebasestorage.app');
});

test('falls back to actual public bucket and treats whitespace admin variable as absent',async()=>{
 const {api,calls}=await boot({FIREBASE_ADMIN_STORAGE_BUCKET:'   ',NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:'qa-public.appspot.com'});
 api.adminBucket.file('statements/one.xlsx');
 assert.deepEqual(calls,[['bucket','qa-public.appspot.com'],['file','statements/one.xlsx']]);
});

test('malformed bucket does not break imports, fails closed at runtime',async()=>{
 const {api,calls}=await boot({FIREBASE_ADMIN_STORAGE_BUCKET:'https://bad.example/path',NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:'qa-public.appspot.com'});
 assert.deepEqual(calls,[]);
 assert.throws(()=>api.adminBucket.file('reports/one.pdf'),configuredError);
 assert.deepEqual(calls,[]);
});

test('existing initialized Admin app keeps its configured bucket',async()=>{
 const {api,calls}=await boot({FIREBASE_ADMIN_STORAGE_BUCKET:'qa-env.appspot.com'},{existing:{options:{storageBucket:'qa-existing.appspot.com'}}});
 api.adminBucket.file('reports/one.pdf');
 assert.equal(calls[0][1],'qa-existing.appspot.com');
});

test('existing Admin app without bucket uses explicit configured value on demand',async()=>{
 const {api,calls}=await boot({FIREBASE_ADMIN_STORAGE_BUCKET:'qa-env.appspot.com'},{existing:{options:{}}});
 api.adminBucket.file('reports/one.pdf');
 assert.equal(calls[0][1],'qa-env.appspot.com');
});

test('SDK bucket validation error is translated to 503 only when Storage is needed',async()=>{
 const {api,calls}=await boot({FIREBASE_ADMIN_STORAGE_BUCKET:'qa-valid.appspot.com'},{sdkError:Object.assign(new Error('Bucket name not specified or invalid'),{code:'storage/invalid-argument'})});
 assert.deepEqual(calls,[]);
 assert.throws(()=>api.getAdminBucket(),e=>e.statusCode===503&&e.code==='storage_bucket_invalid');
});

test('unrelated SDK errors are not swallowed',async()=>{
 const sdkError=new Error('Unrelated SDK failure');
 const {api}=await boot({FIREBASE_ADMIN_STORAGE_BUCKET:'qa-valid.appspot.com'},{sdkError});
 assert.throws(()=>api.getAdminBucket(),e=>e===sdkError);
});

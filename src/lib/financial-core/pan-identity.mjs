// Server-side statement identity. PAN values must never be sent to the upload UI.
import {key,text} from './engine.mjs';
export const normalizePan=value=>String(value??'').replace(/\s+/g,'').toUpperCase();
export const validPan=value=>/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(value);
const absent=value=>!value||['-','--','NA','N/A','NOTAVAILABLE','NOTAPPLICABLE','NONE','NULL'].includes(value);
const panHeaders=new Set(['PAN','PANNO','PANNUMBER','CLIENTPAN','CLIENTPANNO','CLIENTPANNUMBER','INVESTORPAN','INVESTORPANNO','INVESTORPANNUMBER','PANNUM']);
export function readStatementPan(header,row){
 const pans=[...new Set(header.map((h,i)=>panHeaders.has(h)?normalizePan(row[i]):'').filter(v=>!absent(v)))];
 if(pans.length>1)throw Error('Conflicting PAN columns in statement. Verify the investor identity before uploading.');
 if(!pans.length)return {pan:'',panStatus:'missing'};
 const pan=pans[0];
 if(validPan(pan))return {pan,panStatus:'valid'};
 if(/^[A-Z0-9*•]+$/.test(pan)&&/[*•]{2,}|X{4,}/.test(pan))return {pan,panStatus:'masked'};
 return {pan,panStatus:'invalid'};
}
// A per-workbook ordinal is not derived from the PAN. Identical names with distinct
// PANs remain separate identities; neither the full PAN nor a PAN hash is returned.
export function statementIdentity(registry,name,identity){
 const nameKey=key(name),signature=JSON.stringify([nameKey,identity.panStatus,identity.pan]);
 if(!registry.has(signature))registry.set(signature,{id:'identity-'+(registry.size+1),name:nameKey,nameKey,...identity});
 return registry.get(signature);
}
export function profilePan(profile){
 const values=[...new Set([profile.panNumber,profile.panNormalized].map(normalizePan).filter(v=>!absent(v)))];
 return {values,pan:values.length===1&&validPan(values[0])?values[0]:'',missing:values.length===0,conflicting:values.length>1||values.some(v=>!validPan(v))};
}

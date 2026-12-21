import {hash} from './engine.mjs';
export const RESET_SCOPES=['all','manual','fundbazaar','investment','upload'];
export function resetSelection(holdings,scope,investmentId){
 if(!RESET_SCOPES.includes(scope)||scope==='upload')throw Error('Select a valid reset scope');
 const selected=holdings.filter(h=>scope==='all'||(scope==='investment'?h.id===investmentId:h.source===scope));
 if(scope==='investment'&&selected.length!==1)throw Error('Investment not found for this investor');
 return new Set(selected.map(h=>h.id));
}
export function withdrawalDependencies(p){return [...new Set([p.investmentId,...(p.lines||[]).map(l=>l.investmentId),...(p.targets||[]).map(l=>l.investmentId)].filter(Boolean))];}
export function resetFingerprint(records){return hash(records.map(d=>[d.ref.path,d.data()]).sort((a,b)=>a[0].localeCompare(b[0])));}

export const resetEpochId=id=>`reset_${hash(id)}`;

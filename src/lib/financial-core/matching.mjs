import {key} from './engine.mjs';
export function matchInvestors(names,investors,supplied={}) {
 const mapping=Object.create(null);
 const matches=names.map(name=>{
  const exact=investors.filter(i=>key(i.name)===name);
  const selected=Object.hasOwn(supplied,name)?investors.find(i=>i.id===supplied[name]):exact.length===1?exact[0]:null;
  if(selected)mapping[name]=selected.id;
  return {name,investorId:selected?.id||'',ambiguous:exact.length>1};
 });
 return {mapping,matches};
}

// PAN-aware upload matching is intentionally separate from the original name-only
// helper, so existing integrations and tests retain their contract.
import {profilePan} from './pan-identity.mjs';
export function matchStatementInvestors(identities,investors,supplied={}){
 const directory=investors.map(i=>({...i,...profilePan(i)})).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 const active=directory.filter(i=>i.active!==false),mapping=Object.create(null);
 const matches=identities.map(identity=>{
  const {id,name,nameKey,pan,panStatus}=identity;
  const exact=active.filter(i=>nameKey&&key(i.name)===nameKey);
  const hasSelection=Object.hasOwn(supplied,id),selectedId=hasSelection?supplied[id]:null;
  let eligible=[],suggested=null,reason='',message='',ambiguous=false,auto=false;
  const sameNameWithDifferentPan=identities.some(i=>i.id!==id&&i.nameKey===nameKey&&i.panStatus==='valid'&&i.pan!==pan);
  if(panStatus==='valid'){
   const owners=directory.filter(i=>i.values.includes(pan));
   const candidates=owners.filter(i=>i.active!==false&&!i.conflicting&&i.pan===pan);
   if(owners.some(i=>i.conflicting)){
    reason='pan_profile_conflict';message='PAN records conflict in the investor directory. Review the KYC record before uploading.';
   }else if(owners.length>1){
    eligible=candidates;ambiguous=true;reason='duplicate_pan';message='PAN matches more than one profile. Verify the investor and select the correct active profile.';
   }else if(candidates.length===1){
    eligible=candidates; suggested=candidates[0];
    const nameConflict=key(suggested.name)!==nameKey&&exact.some(i=>i.id!==suggested.id);
    if(nameConflict){
     reason='pan_name_conflict';message='PAN matches the suggested investor, but the statement name matches another profile. Verify and select the PAN-matched investor.';
    }else{
     auto=true;reason='pan';message=nameKey&&key(suggested.name)!==nameKey?'PAN matched. Statement name differs; verify the registered name.':'Matched by PAN.';
    }
   }else if(owners.length){
    reason='inactive_pan';message='PAN belongs to an inactive investor. Review the investor profile before uploading.';
   }else{
    // A PAN not in the directory cannot be used to overwrite a different known PAN.
    eligible=active.filter(i=>i.missing);
    suggested=exact.length===1&&eligible.some(i=>i.id===exact[0].id)?exact[0]:null;
    reason='unmatched_pan';message='PAN not found. Verify the statement; only a profile without a registered PAN can be selected manually.';
   }
  }else if(panStatus==='invalid'){
   reason='invalid_pan';message='PAN format is invalid. Correct the statement PAN or leave it blank if genuinely unavailable.';
  }else{
   eligible=active;
   if(panStatus==='masked'){
    reason='masked_pan';message='PAN is masked. Verify the investor and select manually.';suggested=exact.length===1?exact[0]:null;
   }else if(sameNameWithDifferentPan){
    reason='mixed_identity';message='Other rows for this name contain PAN information. Verify the investor for the rows without PAN.';suggested=exact.length===1?exact[0]:null;
   }else if(exact.length===1){
    reason='name';message='PAN unavailable. Matched by exact name.';suggested=exact[0];auto=true;
   }else{
    reason=exact.length>1?'duplicate_name':'unmatched_name';ambiguous=exact.length>1;
    message=ambiguous?'More than one investor has this name. Select the correct investor.':'PAN unavailable and no exact name match. Select the investor manually.';
   }
  }
  const eligibleIds=eligible.map(i=>i.id);
  const selection=hasSelection?eligible.find(i=>i.id===selectedId):auto?suggested:null;
  if(hasSelection&&!selection)message='Selected investor is not eligible for this statement identity. '+message;
  if(selection)mapping[id]=selection.id;
  return {id,name:name||'Name not supplied',investorId:selection?.id||'',ambiguous,reason,message,suggestedInvestorId:suggested?.id||'',suggestedName:suggested?.name||'',allowedInvestorIds:(reason==='name'||reason==='duplicate_name'||reason==='unmatched_name'||reason==='masked_pan'||reason==='mixed_identity')?null:eligibleIds,panHint:panStatus==='valid'?'PAN ending '+pan.slice(-4):panStatus==='masked'?'Masked PAN':''};
 });
 return {mapping,matches};
}

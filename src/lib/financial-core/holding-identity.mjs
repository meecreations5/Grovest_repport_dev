import {key,money} from './engine.mjs';
import {normalizeClassification,LEGACY_PMS_AIF} from './classification.mjs';
export function canonicalHolding(p){return {...p,...normalizeClassification(p,{strict:false})};}
export function sameInstrument(a,b){
 if(a.investorId!==b.investorId||key(a.provider)!==key(b.provider)||key(a.account)!==key(b.account))return false;
 if(key(a.code)&&key(b.code))return key(a.code)===key(b.code);
 return key(a.name)===key(b.name);
}
export function resolveHolding(row,holdings){
 const incoming=canonicalHolding(row);
 const matches=holdings.filter(p=>p.id===incoming.id||sameInstrument(p,incoming));
 if(matches.length>1)throw Error('Multiple existing holdings match '+incoming.name+' / '+incoming.account+'. Review duplicate holdings in Portfolio actions before uploading.');
 if(!matches.length)return {row:incoming,current:null};
 const stored=matches[0],current=canonicalHolding(stored);
 if(current.product!==incoming.product){
  // A legacy statement is not evidence that a known PMS/AIF should be reclassified.
  // Only reuse a known category when the same manual instrument/folio was identified.
  if(current.source==='manual'&&incoming.source==='manual'&&incoming.product===LEGACY_PMS_AIF&&['PMS','AIF'].includes(current.product)){
   incoming.product=current.product;
   delete incoming.productSubcategory;delete incoming.managementModel;delete incoming.legacyProductLabel;
  }else if(!(current.source==='manual'&&incoming.source==='manual'&&current.product===LEGACY_PMS_AIF&&['PMS','AIF'].includes(incoming.product))){
   throw Error('Existing holding has a different product classification; review '+incoming.name+' / '+incoming.account+' before uploading.');
  }
 }
 if(current.source!==incoming.source)throw Error('Source mismatch; review holding identity for '+incoming.name);
 return {row:{...normalizeClassification(current,{strict:false}),...incoming,id:stored.id,code:incoming.code||current.code||''},current:stored};
}
export function planDuplicateCorrection(keeper,duplicate,valuations,dependencies=[]){
 if(!keeper||!duplicate||keeper.id===duplicate.id||!sameInstrument(keeper,duplicate))throw Error('Select two existing records of the exact same investor, provider, instrument and folio.');
 const a=canonicalHolding(keeper),b=canonicalHolding(duplicate);
 if(a.product!==b.product||a.source!==b.source)throw Error('Product or source differs; manual review required.');
 if(a.productSubcategory&&b.productSubcategory&&a.productSubcategory!==b.productSubcategory||a.managementModel&&b.managementModel&&a.managementModel!==b.managementModel)throw Error('Classification conflicts; manual review required.');
 if(dependencies.length)throw Error('Duplicate has linked transactions, plans, allocations, withdrawals or reports. Manual review required; no data changed.');
 if(a.cost!==b.cost||(a.units??null)!==(b.units??null))throw Error('Cost or units differ. Do not merge possible separate investments; review transactions manually.');
 if(!valuations.some(v=>v.investmentId===a.id)||!valuations.some(v=>v.investmentId===b.id))throw Error('Both holdings must have original valuation evidence.');
 if(valuations.some(v=>v.cost!==a.cost||(v.units??null)!==(a.units??null)))throw Error('Historical cost or units differ; manual review required.');
 const newest=b.date>a.date||(b.date===a.date&&String(b.updatedAt||'')>String(a.updatedAt||''))?b:a;
 const byDate=new Map();
 for(const v of [...valuations,a,b]){const existing=byDate.get(v.date);if(existing&&(existing.value!==v.value||(existing.nav??null)!==(v.nav??null)))throw Error('Conflicting values for the same valuation date; manual review required.');byDate.set(v.date,v);}
 const fixed={...a,...normalizeClassification(b,{strict:false}),...normalizeClassification(a,{strict:false}),date:newest.date,value:newest.value,nav:newest.nav,openingDate:[a.openingDate||a.date,b.openingDate||b.date].sort()[0],code:a.code||b.code||''};
 if(a.entries?.length&&b.entries?.length&&JSON.stringify(a.entries)!==JSON.stringify(b.entries))throw Error('Dated investment entries differ; manual review required.');
 if(a.remainingLots?.length&&b.remainingLots?.length&&JSON.stringify(a.remainingLots)!==JSON.stringify(b.remainingLots))throw Error('Remaining purchase lots differ; manual review required.');
 if(!a.entries?.length&&b.entries?.length)fixed.entries=b.entries;
 if(!a.remainingLots?.length&&b.remainingLots?.length)fixed.remainingLots=b.remainingLots;
 return {holding:fixed,beforeValue:money(a.value+b.value),afterValue:fixed.value,duplicateId:b.id,keeperId:a.id};
}

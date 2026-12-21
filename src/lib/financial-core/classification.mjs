// Product codes are stable. PMS strategy and management model are descriptive, not identity keys.
export const LEGACY_PMS_AIF='PMS / AIF';
export const PMS_SUBCATEGORIES=['Equity PMS','Debt PMS','Hybrid PMS','Multi-Asset PMS'];
export const PMS_MANAGEMENT_MODELS=['Discretionary','Non-discretionary','Advisory'];
const clean=v=>String(v??'').trim();
const norm=v=>clean(v).toUpperCase().replace(/[^A-Z0-9]/g,'');
const aliases=new Map(Object.entries({
 MUTUALFUND:'Mutual Fund',MUTUALFUNDS:'Mutual Fund',LIQUIDFUND:'Mutual Fund',LIQUIDFUNDS:'Mutual Fund',
 PMS:'PMS',PORTFOLIOMANAGEMENTSERVICE:'PMS',PORTFOLIOMANAGEMENTSERVICES:'PMS',
 PMSAIF:LEGACY_PMS_AIF,AIFPMS:LEGACY_PMS_AIF,PMSAIFLEGACY:LEGACY_PMS_AIF,
 AIF:'AIF',STOCKS:'Stocks',STOCK:'Stocks',DELIVERYSTOCKS:'Stocks',ETF:'ETF',FD:'FD',FIXEDDEPOSIT:'FD',FIXEDDEPOSITS:'FD',BONDS:'Bonds',ULIP:'ULIP',GOLD:'Gold',OTHER:'Other',OTHERINVESTMENTS:'Other'
}));
function pmsSub(v){
 const s=norm(v);
 if(!s)return '';
 if(s.includes('MULTIASSET')&&s.includes('PMS')||s==='MULTIASSET')return 'Multi-Asset PMS';
 if(s.includes('HYBRID')&&s.includes('PMS')||s==='HYBRID')return 'Hybrid PMS';
 if(s.includes('DEBT')&&s.includes('PMS')||s==='DEBT')return 'Debt PMS';
 if(s.includes('EQUITY')&&s.includes('PMS')||s==='EQUITY')return 'Equity PMS';
 return '';
}
export function normalizeClassification(raw,{strict=true}={}){
 const original=clean(raw.product),legacy=norm(original).includes('PMS')?pmsSub(original):'';
 const product=legacy?'PMS':aliases.get(norm(original))||original;
 const supplied=clean(raw.productSubcategory);
 const sub=pmsSub(supplied);
 if(strict&&product==='PMS'&&supplied&&!sub)throw Error('Select a valid PMS subcategory: '+supplied);
 if(strict&&legacy&&sub&&legacy!==sub)throw Error('Investment Type and Product Subcategory conflict');
 if(strict&&product!=='PMS'&&supplied&&sub)throw Error('PMS subcategory requires PMS product');
 const model=clean(raw.managementModel);
 const managementModel=PMS_MANAGEMENT_MODELS.find(v=>norm(v)===norm(model));
 if(strict&&model&&(!managementModel||product!=='PMS'))throw Error('Management Model is optional and must be Discretionary, Non-discretionary or Advisory for PMS');
 // Missing optional values never clear stored classification; keep legacy strategy descriptions.
 const legacyProductLabel=clean(raw.legacyProductLabel)||(legacy&&norm(original)!==norm(legacy)?original:'');
 return {product,...(sub||legacy||supplied?{productSubcategory:product==='PMS'?(sub||legacy||supplied):supplied}:{}),...(managementModel&&product==='PMS'?{managementModel}:{}),...(legacyProductLabel?{legacyProductLabel}:{})};
}

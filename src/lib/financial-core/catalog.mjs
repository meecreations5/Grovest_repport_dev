import {normalizeClassification,LEGACY_PMS_AIF} from './classification.mjs';
export {PMS_SUBCATEGORIES,PMS_MANAGEMENT_MODELS} from './classification.mjs';
import {DEFAULT_PURPOSES,validatePurposes} from './withdrawal-planning.mjs';
// Stable parent product codes; descriptive PMS metadata is independent.
const products = [
 ['Mutual Fund','Mutual Funds','units_nav'],['PMS','PMS','optional_units'],['AIF','AIF','optional_units'],[LEGACY_PMS_AIF,'PMS / AIF (Legacy)','optional_units'],['Stocks','Delivery Stocks','units_price'],['ETF','ETF','units_price'],['FD','Fixed Deposits','provider_value'],['Bonds','Bonds','optional_units'],['ULIP','ULIP','units_nav'],['Gold','Gold','optional_units'],['Other','Other Investments','optional_units']
];
export const MODES=['SIP','Lump Sum','Both','Unknown'];
export const SOURCES=[{id:'manual',label:'Manual',enabled:true},{id:'fundbazaar',label:'Fundbazaar',enabled:true}];
export const DEFAULT_CATALOG={products:products.map(([id,label,valuation])=>({id,label,valuation,enabled:true})),modes:MODES.map(id=>({id,label:id,enabled:true})),sources:SOURCES,withdrawalPurposes:DEFAULT_PURPOSES,providers:['Fundbazaar','GrowVest Advisors','Bajaj Broking','Angel One']};
export function validateCatalog(raw){
 const group=(name,defaults)=>{const list=raw?.[name];if(!Array.isArray(list)||list.length!==defaults.length||new Set(list.map(x=>x?.id)).size!==defaults.length)throw Error('Invalid '+name+' configuration');return defaults.map(d=>{const x=list.find(a=>a?.id===d.id);if(!x||typeof x.enabled!=='boolean'||typeof x.label!=='string'||!x.label.trim()||x.label.trim().length>80)throw Error('Invalid '+name+' entry');return {...d,label:x.label.trim(),enabled:x.enabled};});};
 // Existing saved catalogues predate the compatibility product. Only add the
 // exact missing legacy ID; keep all previously configured options unchanged.
 const savedProducts=raw?.products;
 if(Array.isArray(savedProducts)&&savedProducts.length===DEFAULT_CATALOG.products.length-1&&!savedProducts.some(x=>x?.id===LEGACY_PMS_AIF)){
  const fallback=DEFAULT_CATALOG.products.find(x=>x.id===LEGACY_PMS_AIF);
  const enabled=['PMS','AIF'].every(id=>savedProducts.some(x=>x?.id===id&&x.enabled===true));
  raw={...raw,products:[...savedProducts,{...fallback,enabled}]};
 }
 const p=group('products',DEFAULT_CATALOG.products),m=group('modes',DEFAULT_CATALOG.modes),s=group('sources',DEFAULT_CATALOG.sources);
 if(!p.some(x=>x.enabled)||!m.some(x=>x.enabled)||!s.some(x=>x.enabled))throw Error('Keep at least one option enabled in each group');
 if(!Array.isArray(raw.providers)||raw.providers.length>100||raw.providers.some(x=>typeof x!=='string'||!x.trim()||x.trim().length>120))throw Error('Invalid provider list');
 return {products:p,modes:m,sources:s,withdrawalPurposes:validatePurposes(raw.withdrawalPurposes),providers:[...new Set(raw.providers.map(x=>x.trim()))]};
}
export function checkClassification(row,catalog=DEFAULT_CATALOG,existing=null){
 const originalRow=row;row={...row,...normalizeClassification(row)};if(existing)existing={...existing,...normalizeClassification(existing,{strict:false})};
 for(const [group,field] of [['products','product'],['modes','mode'],['sources','source']]){const item=catalog[group].find(x=>x.id===row[field]);if((!item||!item.enabled)&&existing?.[field]!==row[field])throw Error('Unsupported or disabled '+field+': '+row[field]);}
 if(row.source==='fundbazaar'&&row.product!=='Mutual Fund')throw Error('Fundbazaar supports mutual fund holdings only');
 // Valuation methodology is descriptive until historical provider formats are validated.
 return originalRow;
}
export const optionsFor=(catalog,group,current)=>catalog[group].filter(x=>x.enabled||x.id===current).map(x=>[x.id,x.label]);

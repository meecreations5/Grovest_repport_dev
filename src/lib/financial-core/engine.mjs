import {normalizeClassification} from './classification.mjs';
import { createHash } from 'node:crypto';
export const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const text = value => String(value ?? '').trim();
export const key = value => text(value).toUpperCase().replace(/\s+/g,' ');
export function date(value) {
  const s=text(value); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0,10)!==s) throw Error('Use a valid date (YYYY-MM-DD).'); return s;
}
export function number(value, label) { const s=text(value).replace(/,/g,''); if (!s || !/^\d+(\.\d+)?$/.test(s) || !Number.isFinite(Number(s)) || Number(s)>1e12) throw Error(`Invalid ${label}`); return Number(s); }
export const money = n => Math.round(n*100)/100;
export function position(raw) {
 const p={investorId:text(raw.investorId), source:text(raw.source), ...normalizeClassification(raw), name:text(raw.name), provider:text(raw.provider), account:text(raw.account), code:text(raw.code), mode:text(raw.mode), date:date(raw.date), cost:number(raw.cost,'cost'), value:number(raw.value,'value'), units:raw.units==null||raw.units===''?null:number(raw.units,'units'), nav:raw.nav==null||raw.nav===''?null:number(raw.nav,'NAV')};
 for(const f of ['investorId','source','product','name','provider','account']) if(!p[f] || p[f].length>250) throw Error(`Missing or invalid ${f}`);
 if(p.investorId.includes('/')) throw Error('Invalid investor ID');
 if(!['fundbazaar','manual'].includes(p.source)) throw Error('Unsupported source');
 if(!['SIP','Lump Sum','Both','Unknown'].includes(p.mode)) throw Error('Invalid investment mode');
 if((p.units===null)!==(p.nav===null)) throw Error('Provide both units and NAV, or neither');
 if(p.units!==null && Math.abs(p.units*p.nav-p.value)>Math.max(1,p.units*0.0001+p.nav*0.0005)) throw Error('Units × NAV does not match current value');
 p.cost=money(p.cost);p.value=money(p.value);
 if(raw.entries!==undefined){if(!Array.isArray(raw.entries)||raw.entries.length>500)throw Error('Too many source entries in holding');p.entries=raw.entries.map(e=>{const d=date(e.date);if(d>p.date)throw Error('Purchase date follows valuation date');return {date:d,type:text(e.type).slice(0,80),amount:money(number(e.amount,'purchase amount')),purchaseNav:e.purchaseNav==null?null:number(e.purchaseNav,'purchase NAV'),units:e.units==null?null:number(e.units,'purchase units')};});}
 p.id=hash([p.investorId,key(p.product),key(p.provider),key(p.account),key(p.code||p.name)]);return p;
}
export function aggregate(rows){const map=new Map();for(const raw of rows){const p=position(raw);const old=map.get(p.id);if(!old){map.set(p.id,p);continue;} if(p.source!== 'fundbazaar'||old.date!==p.date||old.nav!==p.nav||old.source!==p.source) throw Error('Duplicate or conflicting holding rows');old.cost=money(old.cost+p.cost);old.value=money(old.value+p.value);old.units=Math.round((old.units+p.units)*1e8)/1e8;old.mode=old.mode===p.mode?old.mode:'Both';if(old.entries||p.entries){old.entries=[...(old.entries||[]),...(p.entries||[])];if(old.entries.length>500)throw Error('Too many source entries in holding');}}return [...map.values()].sort((a,b)=>a.id.localeCompare(b.id));}
export function planPosition(current,next,kind,commencement){if(kind==='opening'){if(current)throw Error('Holding already registered; use valuation or transaction');return {...next,openingDate:next.date<commencement?commencement:next.date};}if(next.date<commencement)throw Error('Valuation precedes financial commencement');if(kind!=='valuation'||!current)throw Error('Register opening holding first');if(current.source!==next.source)throw Error('Source mismatch; review holding identity');if(next.date<current.date)throw Error('Older valuation rejected');if(current.cost!==next.cost||current.units!==next.units)throw Error('Capital or unit change requires a confirmed transaction before valuation. Existing holding: '+current.name+' / '+current.account+'. Existing invested balance '+current.cost+', units '+(current.units??'not applicable')+'; uploaded balance '+next.cost+', units '+(next.units??'not applicable')+'. Record Add Funds or a confirmed withdrawal first, then upload again.');if(next.date===current.date && (current.value!==next.value||current.nav!==next.nav))throw Error('Conflicting same-date valuation');return {...current,...next};}
// A dated recorded NAV is eligible only for the exact execution date.
// Missing evidence is requested during entry, never in a separate workflow.
export function prepareRedemption(current,raw){
 if(raw.type!=='redemption'||raw.automatic!==true)return raw;
 const d=date(raw.date), amount=money(number(raw.amount,'gross redemption amount'));
 const out={...raw};delete out.remainingLots;
 if(current.units==null){if(raw.full===true){if(!text(raw.value)||number(raw.value,'confirmed remaining value')!==0)throw Error('Confirm zero remaining value for full redemption');out.costReleased=current.cost;}return out;}
 const recorded=current.date===d?current.nav:null;const nav=number(text(raw.nav)||(current.product==='Mutual Fund'?recorded:null),'actual redemption NAV');
 if(nav<=0)throw Error('Actual redemption NAV must be positive');
 const units=raw.full===true?current.units:text(raw.units)?number(raw.units,'redeemed units'):Math.round(amount/nav*1e8)/1e8;
 if(units<=0||units>current.units+1e-8)throw Error('Redemption exceeds available units');
 if(Math.abs(amount-units*nav)>Math.max(.02,nav*.0005))throw Error('Gross proceeds do not match confirmed units and redemption NAV');
 out.units=units;out.nav=nav;
 if(Math.abs(units-current.units)<=1e-8){out.units=current.units;out.costReleased=current.cost;out.remainingLots=[];return out;}
 const lots=verifiedLots(current);
 if(lots&&current.product==='Mutual Fund'){
  let left=units, released=0;const remaining=[];
  for(const lot of lots){const take=Math.min(left,lot.units);const cost=take===lot.units?lot.amount:money(lot.amount*take/lot.units);released=money(released+cost);left=Math.max(0,left-take);if(lot.units-take>1e-8)remaining.push({...lot,units:Math.round((lot.units-take)*1e8)/1e8,amount:money(lot.amount-cost)});}
  if(left>1e-7)throw Error('Insufficient dated purchase units');
  out.costReleased=released;out.remainingLots=remaining;
 }else if(!text(raw.costReleased))throw Error('Enter provider-confirmed released cost; complete dated purchase lots are unavailable');
 return out;
}
function verifiedLots(current){
 const lots=current.remainingLots===undefined?current.entries:current.remainingLots;
 if(!Array.isArray(lots)||!lots.length||lots.some(l=>!Number.isFinite(l.units)||l.units<=0||!Number.isFinite(l.amount)||l.amount<0||!l.date||!Number.isFinite(l.purchaseNav)||l.purchaseNav<=0))return null;
 if(Math.abs(lots.reduce((n,l)=>n+l.units,0)-current.units)>1e-7||Math.abs(lots.reduce((n,l)=>n+l.amount,0)-current.cost)>.01)return null;
 return [...lots].sort((a,b)=>a.date.localeCompare(b.date));
}
export function applyMovement(current,raw,commencement){if(!current)throw Error('Holding not found');raw=prepareRedemption(current,raw);const effectiveDate=date(raw.date);if(effectiveDate<commencement||effectiveDate<current.date)throw Error('Transaction predates current position');const type=text(raw.type);if(!['purchase','redemption'].includes(type))throw Error('Unsupported movement');const amount=money(number(raw.amount,'amount'));if(amount<=0)throw Error('Amount must be positive');const externalRef=text(raw.externalRef);if(!externalRef||externalRef.length>200)throw Error('Confirmed external transaction reference required');const sign=type==='purchase'?1:-1;const costDelta=type==='purchase'?amount:number(raw.costReleased,'cost released');if(type==='redemption'&&costDelta>current.cost)throw Error('Cost released exceeds cost basis');const cost=money(current.cost+sign*costDelta);let units=null,nav=null,value,transactionUnits=null;const investmentMode=raw.investmentMode||current.mode;if(type==='purchase'&&!['SIP','Lump Sum','Both','Unknown'].includes(investmentMode))throw Error('Invalid investment mode');if(current.units!==null){const moved=number(raw.units,'transaction units');transactionUnits=moved;if(moved<=0)throw Error('Positive transaction units required');units=Math.round((current.units+sign*moved)*1e8)/1e8;if(units<0)throw Error('Insufficient units');if(units===0&&cost!==0)throw Error('Full redemption must release remaining cost');nav=number(raw.nav,'valuation NAV');value=money(units*nav);}else{value=money(number(raw.value,'confirmed remaining value'));if(value===0&&cost!==0)throw Error('Zero balance must release remaining cost');}const lots=verifiedLots(current);const remainingLots=type==='redemption'?(raw.automatic===true?raw.remainingLots??null:null):(lots&&current.units!==null?[...lots,{date:effectiveDate,type:investmentMode,amount,purchaseNav:nav,units:transactionUnits}]:null);return {next:{...current,remainingLots,cost,units,nav,value,date:effectiveDate,mode:type==='purchase'&&current.mode!==investmentMode?(current.mode==='Unknown'?investmentMode:investmentMode==='Unknown'?current.mode:'Both'):current.mode},transaction:{investorId:current.investorId,investmentId:current.id,type,amount,costDelta:money(costDelta),date:effectiveDate,externalRef,units:transactionUnits,purchaseNav:type==='purchase'?nav:null,...(type==='redemption'?{redemptionNav:nav,realisedGainBeforeCharges:money(amount-costDelta)}:{}),investmentMode}};}

export function registerPurchase(current, raw, movement, commencement) {
 if(current) throw Error('Holding already exists; record a confirmed transaction instead');
 const p=position(raw), effectiveDate=date(movement.date);
 if(p.date!==effectiveDate || effectiveDate<commencement) throw Error('New purchase date must match holding date and commencement');
 const amount=money(number(movement.amount,'purchase amount'));
 if(amount<=0 || p.cost!==amount) throw Error('Initial purchase amount must equal cost basis');
 const externalRef=text(movement.externalRef);
 if(!externalRef||externalRef.length>200) throw Error('Confirmed external transaction reference required');
 if(p.units!==null && p.units<=0) throw Error('New purchase must have positive units');
 return {next:{...p,openingDate:effectiveDate,remainingLots:p.units!==null&&p.nav>0&&Math.abs(p.units*p.nav-amount)<.02?[{date:effectiveDate,type:p.mode,amount,purchaseNav:p.nav,units:p.units}]:null},transaction:{investorId:p.investorId,investmentId:p.id,type:'purchase',amount,costDelta:amount,date:effectiveDate,externalRef,units:p.units,purchaseNav:p.nav,investmentMode:p.mode}};
}

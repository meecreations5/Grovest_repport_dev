import {hash,key} from './engine.mjs';
import {intradayRecord} from './allocations.mjs';
export const TRADING_HEADERS=['Trade Date','Broker','Trading Account','Instrument','Trade Reference','Turnover','Gross P&L','Charges'];
export function normalizeTradingRows(table,investorId,commencement,today){
 if(!Array.isArray(table)||!table.length||!Array.isArray(table[0])||table[0].length!==TRADING_HEADERS.length||table[0].some((v,i)=>String(v).trim()!==TRADING_HEADERS[i]))throw Error('Use the standard trading CSV template with unchanged headers');
 const rows=table.slice(1).filter(r=>r.some(v=>String(v??'').trim()!==''));if(!rows.length||rows.length>100)throw Error('Enter 1 to 100 confirmed trade results per file');
 const seen=new Set();return rows.map((r,i)=>{if(r.length!==TRADING_HEADERS.length)throw Error('Invalid column count in trade row '+(i+2));let data;try{data={...intradayRecord({date:r[0],provider:r[1],account:r[2],instrument:r[3],reference:r[4],turnover:r[5],grossPnl:r[6],charges:r[7]},commencement,today),investorId};}catch(e){throw Error('Trade row '+(i+2)+': '+e.message);}const id=hash([investorId,key(data.provider),key(data.account),data.date,key(data.reference)]);if(seen.has(id))throw Error('Duplicate trade reference within file: row '+(i+2));seen.add(id);return {id,data};});
}
export function sameTrade(a,b){return Object.keys(b).every(k=>a[k]===b[k]);}

export function summarizeTrades(trades,{from='',to='',provider='',account='',query=''}={}){
 const q=query.trim().toLowerCase();const rows=trades.filter(t=>(!from||t.date>=from)&&(!to||t.date<=to)&&(!provider||t.provider===provider)&&(!account||t.account===account)&&(!q||[t.instrument,t.reference,t.account,t.provider].some(v=>String(v||'').toLowerCase().includes(q)))).sort((a,b)=>b.date.localeCompare(a.date));
 const totals=rows.reduce((r,t)=>{for(const k of ['turnover','grossPnl','charges','netPnl'])r[k]+=Number(t[k]||0);return r;},{turnover:0,grossPnl:0,charges:0,netPnl:0});
 for(const k of Object.keys(totals))totals[k]=Math.round(totals[k]*100)/100;
 return {rows,...totals};
}

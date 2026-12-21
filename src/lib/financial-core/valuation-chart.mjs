// Presentation only. Never synthesizes valuations or alters supplied financial data.
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d;
export const recordedPoint=p=>p.hasEvidence!==false&&Number.isFinite(p.cost)&&Number.isFinite(p.value);
export function chartRows(rows,period='all'){
 const sorted=[...rows].filter(p=>validDate(p.date)).sort((a,b)=>a.date.localeCompare(b.date));
 const latest=sorted.filter(recordedPoint).at(-1);const days={month:30,quarter:90,half:180,year:365}[period];
 return days&&latest?sorted.filter(p=>Date.parse(p.date)>=Date.parse(latest.date)-(days-1)*86400000&&p.date<=latest.date):sorted;
}
export function chartScale(rows){
 const values=rows.filter(recordedPoint).flatMap(p=>[p.cost,p.value]);
 if(!values.length)return {min:0,max:1,ticks:[0,.25,.5,.75,1]};
 const lo=Math.min(...values),hi=Math.max(...values),span=Math.max(hi-lo,Math.abs(hi)*.015,1);
 const raw=span/3,base=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].map(n=>n*base).find(n=>n>=raw);
 const lower=Math.floor((lo-span*.12)/step)*step,min=lo>=0?Math.max(0,lower):lower,max=Math.ceil((hi+span*.12)/step)*step;
 return {min,max,ticks:Array.from({length:Math.round((max-min)/step)+1},(_,i)=>min+i*step)};
}
export function chartSegments(rows){
 const out=[];let last=null;
 for(const p of rows){
  if(!recordedPoint(p)){last=null;continue;}
  if(last)out.push({from:last,to:p,qualified:Boolean(last.carried||p.carried||last.missing||p.missing)});
  last=p;
 }
 return out;
}
export function chartDate(d){
 return validDate(d)?new Date(d+'T00:00:00Z').toLocaleDateString('en-IN',{timeZone:'UTC',day:'2-digit',month:'short',year:'numeric'}):'—';
}
export function chartAxis(n,step=1000){
 const a=Math.abs(n),unit=a>=1e7?[1e7,'Cr']:a>=1e5?[1e5,'L']:a>=1e3?[1e3,'K']:[1,''];
 return (n<0?'−':'')+'₹'+(a/unit[0]).toLocaleString('en-IN',{maximumFractionDigits:Math.min(8,Math.max(2,Math.ceil(-Math.log10(Math.max(Number.EPSILON,Math.abs(step)/unit[0])))))})+unit[1];
}

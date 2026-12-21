const money=n=>Math.round(n*100)/100;
const date=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error('Invalid date');return d;};
export const activeWithdrawal=p=>['requested','approved','partially_executed','awaiting_reinvestment'].includes(p.status);
export function upcomingWithdrawals(plans,today){date(today);return plans.filter(activeWithdrawal).map(p=>({...p,remaining:money(Math.max(0,p.amount-(p.executedAmount||0))),overdue:p.plannedDate<today})).sort((a,b)=>a.plannedDate.localeCompare(b.plannedDate));}
// Escape spreadsheet formula injection, including leading whitespace and control characters.
export function csvCell(value){let s=String(value??'');if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function withdrawalExportRows(plans){const header=['Reference','Purpose','Planned date','Status','Destination','Planned gross amount INR','Executed gross amount INR','External proceeds INR','Internal proceeds INR','Pending reinvestment INR'];return [header,...plans.map(p=>[p.id,p.purpose,p.plannedDate,p.status,p.destination||'external',p.amount,p.executedAmount||0,p.destination&&p.destination!=='external'?p.externalExecuted||0:p.executedAmount||0,p.internalReceived||0,money((p.internalReceived||0)-(p.reinvested||0))])];}
export function withdrawalCsv(plans){return withdrawalExportRows(plans).map(r=>r.map(csvCell).join(',')).join('\r\n');}

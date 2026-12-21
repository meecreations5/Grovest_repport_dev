'use client';
import {useEffect,useRef,useState} from 'react';
import {chartRows,chartScale,chartSegments,recordedPoint,chartDate,chartAxis} from '@/lib/financial-core/valuation-chart.mjs';
import Button from '@/components/ui/Button';
import StatusBadge from '@/components/ui/StatusBadge';
const money=n=>Number(n).toLocaleString('en-IN',{style:'currency',currency:'INR'});
const periods=[['month','30D'],['quarter','90D'],['half','180D'],['year','365D'],['all','All']];
export default function ValuationChart({rows=[],historical=false,filterable=false,compact=false}){
 const [period,P]=useState('all'),[selected,S]=useState(''),[width,W]=useState(680);
 const ref=useRef(null);
 useEffect(()=>{const el=ref.current;if(!el)return;const resize=()=>W(Math.max(280,Math.round(el.clientWidth)));resize();if(typeof ResizeObserver==='undefined')return;const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect();},[]);
 const points=chartRows(rows,filterable?period:'all'),valid=points.filter(recordedPoint),last=valid.at(-1),active=valid.find(p=>p.date===selected)||last;
 const {min,max,ticks}=chartScale(points),segments=chartSegments(points);
 const start=Date.parse(points[0]?.date),end=Date.parse(points.at(-1)?.date);
 const height=compact?180:220,left=84,right=16,top=16,bottom=height-38,inner=Math.max(1,width-left-right);
 const x=p=>left+(start===end?inner/2:inner*(Date.parse(p.date)-start)/Math.max(1,end-start));
 const y=n=>bottom-(bottom-top)*(n-min)/(max-min||1);
 function nearest(e){const box=e.currentTarget.getBoundingClientRect();if(!box.width||!last)return;const tx=(e.clientX-box.left)*width/box.width;const p=valid.reduce((best,v)=>Math.abs(x(v)-tx)<Math.abs(x(best)-tx)?v:best,last);S(p.date);}
 return <div className={"gv-financial-chart grid min-w-0 "+(compact?"gap-2":"gap-3")} ref={ref}>
  {filterable&&<div className="flex flex-wrap items-center justify-between gap-2">{!compact&&<p className="text-xs text-[var(--gv-muted)]">Period ending on latest recorded date</p>}<div className="flex flex-wrap gap-1" role="group" aria-label="Valuation period">{periods.map(([id,label])=><Button key={id} type="button" size="sm" variant={id===period?'primary':'quiet'} aria-pressed={id===period} onClick={()=>{P(id);S('');}}>{label}</Button>)}</div></div>}
  {!last?<div className="gv-financial-empty">No comparable recorded valuations in this period.</div>:<>
   <div className={"flex flex-wrap items-end justify-between gap-2 rounded-xl bg-[var(--gv-surface-subtle)] "+(compact?"p-2.5":"p-3 sm:p-4")}>
    <div><p className="text-xs text-[var(--gv-muted)]">{historical?'Managed wealth as of':'Recorded value'} · {chartDate(active.date)}</p><p className="font-heading text-2xl tabular-nums sm:text-3xl">{money(active.value)}</p></div>
    <div className="sm:text-right"><p className="text-xs text-[var(--gv-muted)]">Invested balance</p><p className="font-semibold tabular-nums">{money(active.cost)}</p></div>
    {(active.carried>0||active.missing>0||compact&&historical&&Number.isFinite(active.carried)&&Number.isFinite(active.missing))&&<div className={"flex flex-wrap gap-2 "+(compact?"":"w-full")}>{(active.carried>0||compact&&historical&&Number.isFinite(active.carried))&&<StatusBadge tone={active.carried>0?"warning":"success"}>{active.carried} carried holdings</StatusBadge>}{(active.missing>0||compact&&historical&&Number.isFinite(active.missing))&&<StatusBadge tone={active.missing>0?"warning":"success"}>{active.missing} missing valuations</StatusBadge>}</div>}
   </div>
   {compact&&historical&&(active.carried>0||active.missing>0)&&<p className="text-xs text-[var(--gv-muted)]">{active.carried>0?"Carried holdings use their last available recorded value. ":""}{active.missing>0?"Holdings without evidence are excluded from this total.":""}</p>}{valid.length===1?<p className="text-xs text-[var(--gv-muted)]">One recorded valuation. More dates are needed to show a trend.</p>:null}
   <svg role="img" aria-label="Recorded invested balance and wealth over time" viewBox={'0 0 '+width+' '+height} className="block w-full" onPointerMove={nearest} onPointerDown={nearest}>
    {ticks.map(t=><g key={t}><line x1={left} x2={width-right} y1={y(t)} y2={y(t)} stroke="var(--gv-border)" strokeDasharray="3 4"/><text x={left-8} y={y(t)+4} textAnchor="end" fontSize="10" fill="var(--gv-muted)">{chartAxis(t,ticks[1]-ticks[0])}</text></g>)}
    {segments.map(({from,to,qualified},i)=><g key={i}><line x1={x(from)} y1={y(from.cost)} x2={x(to)} y2={y(to.cost)} stroke="var(--gv-muted)" strokeWidth="1.5" strokeDasharray="5 4"/><line x1={x(from)} y1={y(from.value)} x2={x(to)} y2={y(to.value)} stroke="var(--gv-blue)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={qualified?'5 4':undefined}/></g>)}
    {valid.length<=24?valid.map(p=><circle key={p.date} cx={x(p)} cy={y(p.value)} r="3" fill="var(--gv-blue)"/>):null}
    <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} stroke="var(--gv-muted)" opacity=".55" strokeDasharray="3 4"/><circle cx={x(active)} cy={y(active.value)} r="4.5" fill="var(--gv-blue)" stroke="var(--gv-surface-raised)" strokeWidth="2"/>
    <text x={left} y={height-12} fill="var(--gv-muted)" fontSize="10">{chartDate(points[0].date)}</text>{points.length>1&&<text x={width-right} y={height-12} textAnchor="end" fill="var(--gv-muted)" fontSize="10">{chartDate(points.at(-1).date)}</text>}
   </svg>
   {valid.length>1&&<label className="flex min-w-0 items-center gap-3 text-xs text-[var(--gv-muted)]"><span>Explore dates</span><input aria-label="Explore recorded valuation dates" className="min-w-0 flex-1 accent-[var(--gv-blue)]" type="range" min="0" max={valid.length-1} value={valid.indexOf(active)} onChange={e=>S(valid[Number(e.target.value)].date)}/></label>}
   <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--gv-muted)]"><span className="flex items-center gap-2"><i className="w-6 border-t-2 border-[var(--gv-blue)]"/> {historical?'Managed wealth':'Current value'}</span><span className="flex items-center gap-2"><i className="w-6 border-t-2 border-dashed border-[var(--gv-muted)]"/> Invested balance</span>{historical&&<span>Dashed blue: carried or incomplete records</span>}</div>
  </>}
 </div>;
}

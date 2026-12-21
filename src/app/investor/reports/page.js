'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import {monthlyApi,monthlyMoney} from '@/components/financial-core/MonthlyReviewWorkspace';
import {useAuth} from '@/contexts/AuthContext';
export default function InvestorReports(){
 const {activeInvestorId}=useAuth(),[reports,R]=useState(null),[error,E]=useState('');
 useEffect(()=>{let live=true;R(null);E('');monthlyApi({list:'1'}).then(v=>{if(live)R(v.reports);}).catch(e=>{if(live)E(e.message);});return()=>{live=false;};},[activeInvestorId]);
 return <section className="grid gap-4 p-4 sm:p-6"><PageHeader title="Wealth Reviews" description="Your published monthly reviews."/>{error&&<p role="alert" className="text-red-700">{error}</p>}{!reports&&!error&&<p>Loading reviews…</p>}{reports?.length===0&&<Card className="p-5">No published monthly reviews yet.</Card>}{reports?.map(r=><Card className="flex items-center justify-between gap-3 p-4" key={r.id}><div><strong>{r.month||'Archived review'}</strong><p className="text-xs text-slate-500">{r.legacy?'Archived report':'Version '+r.publishedVersion}{r.summary?' · '+monthlyMoney(r.summary.totalCorpus):''}</p></div><Link className="text-sm font-semibold text-[var(--gv-blue)]" href={'/investor/reports/'+r.id}>View review</Link></Card>)}</section>;
}

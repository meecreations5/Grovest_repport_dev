'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import ProductMaster from '@/components/financial-core/ProductMaster';
import PageHeader from '@/components/ui/PageHeader';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import {Field,inputClassName} from '@/components/ui/Field';
import {authenticatedApiHeaders} from '@/lib/firebase/apiAuth';
async function call(path,body){const headers=await authenticatedApiHeaders(body?{'Content-Type':'application/json'}:{});const r=await fetch(path,{headers,cache:'no-store',...(body?{method:'POST',body:JSON.stringify(body)}:{})});const v=await r.json();if(!r.ok)throw Error(v.error||'Unable to load settings');return v;}
export default function FinancialSettings(){const [value,V]=useState(''),[locked,L]=useState(false),[ready,R]=useState(false),[busy,B]=useState(false),[error,E]=useState('');useEffect(()=>{call('/api/financial-core').then(v=>{V(v.commencement||'');L(!!v.commencement);R(true);}).catch(e=>E(e.message));},[]);async function save(){if(!window.confirm('Lock this financial commencement date?'))return;B(true);E('');try{const v=await call('/api/financial-core/settings',{commencement:value});V(v.commencement);L(true);}catch(e){E(e.message);}finally{B(false);}}return <section className="grid gap-5 p-4 sm:p-6"><PageHeader title="Financial Settings" description="One-time financial commencement for the new Financial Core."/><Card className="grid gap-4 p-5"><Field label="Opening valuation date"><input className={inputClassName} type="date" value={value} disabled={!ready||locked||busy} onChange={e=>V(e.target.value)}/></Field><p className="text-sm text-slate-600">Use the actual opening valuation date, not the file upload date. This setting locks once saved. No old data is imported.</p>{locked?<p className="font-semibold">Commencement locked: {value}</p>:<Button disabled={!ready||!value||busy} onClick={save}>Save commencement</Button>}{error&&<p role="alert" className="text-red-700">{error}</p>}<Link className="text-blue-700 underline" href="/portfolio/daily-update">Portfolio Updates</Link></Card><ProductMaster/></section>;}

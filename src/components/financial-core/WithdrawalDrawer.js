'use client';
import {useEffect,useRef} from 'react';
import {X} from 'lucide-react';
import Button from '@/components/ui/Button';
export default function WithdrawalDrawer({title,subtitle,onClose,busy=false,children,footer}){
 const ref=useRef(null);useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
 return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} className="gv-financial-workspace gv-withdraw-drawer">
  <header className="gv-withdraw-drawer-header"><div className="min-w-0"><h2 className="font-heading text-2xl">{title}</h2>{subtitle&&<p className="text-sm text-[var(--gv-muted)]">{subtitle}</p>}</div><Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onClose}><X size={15}/> Close</Button></header>
  <div className="gv-withdraw-drawer-content">{children}</div>
  {footer&&<footer className="gv-withdraw-drawer-footer">{footer}</footer>}
 </dialog>;
}

"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, ChartColumnIncreasing, FileText, UsersRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

/** Business navigation is presentational: routes and APIs still enforce access. */
export default function BusinessNavigation() {
  const path=usePathname();
  const {profile}=useAuth();
  const restricted=profile?.role==="business_consultant";
  const fullLeads=["super_admin","admin","advisor"].includes(profile?.role);
  const links=[
    ...(!restricted?[{href:"/sales",label:"Business Overview",icon:ChartColumnIncreasing,description:"Performance"}]:[]),
    {href:"/business-workspace",label:"My Workspace",icon:BriefcaseBusiness,description:"Daily work"},
    ...(fullLeads?[{href:"/leads",label:"Lead Management",icon:UsersRound,description:"Pipeline"}]:[]),
  ];
  return <nav aria-label="Business navigation" className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
    {links.map(({href,label,icon:Icon,description})=>{
      const active=path===href||path?.startsWith(href+"/");
      return <Link key={href} href={href} aria-current={active?"page":undefined} className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition sm:flex-none ${active?"bg-blue-700 text-white shadow-sm":"text-slate-700 hover:bg-slate-100"}`} title={description}>
        <Icon size={16} aria-hidden="true"/>{label}
      </Link>;
    })}
    <div className="hidden flex-1 items-center justify-end gap-2 px-2 text-xs text-slate-500 lg:flex"><FileText size={14}/> Proposals are managed inside each lead</div>
  </nav>;
}

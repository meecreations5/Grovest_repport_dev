import { FieldPath } from "firebase-admin/firestore";
import { adminDb, appRequestErrorStatus, AppRequestError } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction } from "@/lib/server/crmAccessServer";
import { authorisedOwnerForTeam } from "@/lib/server/crmWorkspaceServer";
import { summarizeSalesLeads } from "@/lib/crmSalesAnalytics";
export const runtime="nodejs";
const MAX_ROWS=10000;
async function fetchPagedLeads(ownerUid="",max=MAX_ROWS){
 const items=[];let last=null,hasMore=false;
 while(items.length<max){
   const take=Math.min(250,max-items.length);
   let query=adminDb.collection("leads");if(ownerUid)query=query.where("salesOwnerUid","==",ownerUid);
   query=query.orderBy(FieldPath.documentId()).limit(take+1);
   if(last)query=query.startAfter(last);
   const snap=await query.get(),page=snap.docs.slice(0,take);
   items.push(...page.map(d=>({id:d.id,...d.data()})));
   if(snap.docs.length<=take){hasMore=false;break;}
   hasMore=true;last=page.at(-1).id;
 }
 return {items,truncated:hasMore};
}
export async function GET(request){
 try{const {actor}=await verifyCrmAction(request,"leads.read");
  const url=new URL(request.url),ownerUid=String(url.searchParams.get("ownerUid")||"").trim();
  const admin=["super_admin","admin"].includes(actor.role);
  if(ownerUid==="all"&&!admin)throw new AppRequestError("Only an Admin can view company-wide business.",403);
  // Team scopes are explicit. A Sales-only identity cannot query another team
  // by guessing UIDs. The performance report never returns individual clients.
  let scope=ownerUid||actor.uid;
  if(scope==="all")scope="";
  else if(scope!==actor.uid)await authorisedOwnerForTeam(actor,scope);
  let sources=[];let truncated=false;
  if(!scope){const out=await fetchPagedLeads();sources=out.items;truncated=out.truncated;}
  else if(scope===actor.uid&&actor.salesDesignation==="head"&&url.searchParams.get("scope")==="team"){
    const team=await adminDb.collection("users").where("reportsToUid","==",actor.uid).get();
    const members=[actor.uid,...team.docs.filter(d=>d.data().status==="active"&&d.data().salesEnabled===true).map(d=>d.id)];
    const groups=await Promise.all(members.map(uid=>fetchPagedLeads(uid,Math.min(MAX_ROWS,4000))));
    sources=groups.flatMap(g=>g.items);truncated=groups.some(g=>g.truncated)||sources.length>MAX_ROWS;sources=sources.slice(0,MAX_ROWS);
  }else{const out=await fetchPagedLeads(scope);sources=out.items;truncated=out.truncated;}
  // Legacy acquisition leads can be advisor-owned without salesOwnerUid;
  // admin all-scope includes them. Scoped reports explicitly show modern Sales ownership.
  const financials=admin; // Never expose revenue/financial values to restricted Sales-only staff.
  const summary=summarizeSalesLeads(sources,{includeFinancials:financials});
  return Response.json({summary,scope:scope||"all",team:url.searchParams.get("scope")==="team",truncated,
    dataNote:truncated?"Reporting limit reached. Figures are incomplete; narrow the scope or export through authorised reporting.":null,
    financialMetricsRestricted:!financials},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

import { adminDb, AppRequestError, appRequestErrorStatus } from "@/lib/server/firebaseAdmin";
import { verifyCrmAction } from "@/lib/server/crmAccessServer";
import { limitedLeadDTO, canCrmAction, maySeeTeamLead } from "@/lib/crmAccessPolicy";
import { authorisedOwnerForTeam, listByField,parsePaging } from "@/lib/server/crmWorkspaceServer";
export const runtime="nodejs";
export async function GET(request){
 try {const {actor,accessProfile}=await verifyCrmAction(request, "leads.read").catch(async error => {
    // Consultants can see only explicitly delegated, redacted opportunities.
    const result = await verifyCrmAction(request,"leads.comment");
    if(result.actor.role!=="business_consultant") throw error;
    return result;
  });
  const page=parsePaging(request);
  if(actor.role==="business_consultant"){
    let query=adminDb.collection("leads").where("consultantAssignedUids","array-contains",actor.uid)
      .orderBy("__name__").limit(page.limit+1);
    if(page.cursor) query=query.startAfter(page.cursor);
    const snap=await query.get(),docs=snap.docs.slice(0,page.limit);
    return Response.json({leads:docs.filter(d=>d.data().isDeleted!==true).map(d=>limitedLeadDTO({id:d.id,...d.data()})),
      nextCursor:snap.docs.length>page.limit?docs.at(-1)?.id||null:null,scope:"consultant_assigned"},{headers:{"Cache-Control":"private, no-store"}});
  }
  if(!canCrmAction(actor,"leads.read",accessProfile)) throw new AppRequestError("Lead list access denied.",403);
  const ownerUid=String(page.searchParams.get("ownerUid")||actor.uid).trim();
  if(ownerUid==="all" && ["super_admin","admin"].includes(actor.role)){
    let query=adminDb.collection("leads").orderBy("__name__").limit(page.limit+1);
    if(page.cursor)query=query.startAfter(page.cursor);
    const snap=await query.get(),docs=snap.docs.slice(0,page.limit);
    return Response.json({leads:docs.filter(d=>d.data().isDeleted!==true).map(d=>limitedLeadDTO({id:d.id,...d.data()},{includeContact:true})),
      nextCursor:snap.docs.length>page.limit?docs.at(-1)?.id||null:null,scope:"all",ownerUid:"all"},{headers:{"Cache-Control":"private, no-store"}});
  }
  if(!ownerUid) throw new AppRequestError("Sales Owner is required.",400);
  const owner=await authorisedOwnerForTeam(actor,ownerUid);
  const result=await listByField("leads","salesOwnerUid",ownerUid,page);
  const leads=result.items.filter(l=>l.isDeleted!==true).map(lead=>limitedLeadDTO(lead,{includeContact:true}));
  return Response.json({leads,nextCursor:result.nextCursor,scope:ownerUid===actor.uid?"own":"team",ownerUid},
    {headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return Response.json({error:e.message},{status:appRequestErrorStatus(e)});}
}

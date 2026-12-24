import { timingSafeEqual } from "node:crypto";
import { loadState, saveState } from "../../../server/quoteApi";
import { authenticateCrmRequest } from "../../../server/auth";
import { workspaceAccessFor } from "../../../server/workspaceAccess";
import { scan, mergeReports } from "../../../server/privateTenders";

export const runtime="nodejs";
export const maxDuration=300;
export const dynamic="force-dynamic";
const reply=(status:number)=>Response.json({ok:status===200},{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:Request) {
  const secret=process.env.CRON_SECRET;
  const supplied=Buffer.from(req.headers.get("authorization")||"");
  const expected=Buffer.from("Bearer "+secret);
  if(!secret || supplied.length!==expected.length || !timingSafeEqual(supplied,expected)) return reply(401);
  return run();
}
export async function POST(req:Request) {
  if (!process.env.CRON_SECRET || req.headers.get("x-crm-action")!=="review" || req.headers.get("origin")!==new URL(req.url).origin) return reply(403);
  const user=await authenticateCrmRequest({path:"/api/tender-check",headers:{cookie:req.headers.get("cookie")??""}} as import("express").Request);
  if(!user || user.mustChangePassword || !workspaceAccessFor(user,(await loadState()).state).isAdmin) return reply(403);
  return run();
}
async function run(){
  try {
    const current=await loadState();
    if(!current.persistent || !current.revision) return reply(503);
    const stamp=Date.now();
    const last=Number(current.state.settings.tenderCheckStarted||0);
    if(stamp-last<15*60000) return reply(429);
    const locked={...current.state,settings:{...current.state.settings,tenderCheckStarted:stamp}};
    if(!await saveState(locked,current.revision)) return reply(409);
    const reports=await scan(locked);
    for(let attempt=0;attempt<3;attempt++){
      const fresh=await loadState();
      if(!fresh.persistent || !fresh.revision) return reply(503);
      const next=mergeReports(fresh.state,reports,new Date().toISOString());
      if(await saveState(next,fresh.revision)) return reply(200);
    }
    return reply(409);
  } catch {return reply(503);}
}

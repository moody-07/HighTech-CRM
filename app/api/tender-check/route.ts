import { timingSafeEqual } from "node:crypto";
import { loadState, saveState } from "../../../server/quoteApi";
import { authenticateCrmRequest } from "../../../server/auth";
import { workspaceAccessFor } from "../../../server/workspaceAccess";
import { scan, mergeReports } from "../../../server/privateTenders";

export const runtime="nodejs";
export const maxDuration=300;
export const dynamic="force-dynamic";
const reply=(status:number,reason="")=>{
  if(status!==200) console.warn("[Tender check]",status,reason);
  return Response.json({ok:status===200,reason},{status,headers:{"Cache-Control":"no-store"}});
};
export async function GET(req:Request) {
  const secret=process.env.CRON_SECRET;
  const supplied=Buffer.from(req.headers.get("authorization")||"");
  const expected=Buffer.from("Bearer "+secret);
  if(!secret || supplied.length!==expected.length || !timingSafeEqual(supplied,expected)) return reply(401);
  return run("scheduled");
}
export async function POST(req:Request) {
  if (!process.env.CRON_SECRET) return reply(503,"Scheduler configuration missing");
  if (req.headers.get("x-crm-action")!=="review" || req.headers.get("sec-fetch-site")!=="same-origin" || !req.headers.get("origin") || new URL(req.headers.get("origin")!).host!==req.headers.get("host")) return reply(403,"Use the CRM production domain");
  const user=await authenticateCrmRequest({path:"/api/tender-check",headers:Object.fromEntries(req.headers.entries())} as import("express").Request);
  if(!user || user.mustChangePassword) return reply(401,"Please sign in again");
  if(!workspaceAccessFor(user,(await loadState()).state).isAdmin) return reply(403,"Administrator access required");
  return run("manual");
}
async function run(mode:"manual"|"scheduled"){
  try {
    const current=await loadState();
    if(!current.persistent || !current.revision) return reply(503,'Workspace storage unavailable');
    const stamp=Date.now();
    const last=Number(current.state.settings.tenderCheckStarted||0);
    const setupFailed=current.state.tenderPortals?.some(p=>p.id.startsWith("daily-") && p.checkResult?.startsWith("Check failed during ") && Date.parse(p.lastAttempt??"")>=last);
    if(stamp-last<15*60000 && !setupFailed) return reply(429);
    const locked={...current.state,settings:{...current.state.settings,tenderCheckStarted:stamp}};
    if(!await saveState(locked,current.revision)) return reply(409);
    const reports=await scan(locked);
    for(let attempt=0;attempt<3;attempt++){
      const fresh=await loadState();
      if(!fresh.persistent || !fresh.revision) return reply(503);
      const next=mergeReports(fresh.state,reports,new Date().toISOString(),mode);
      if(await saveState(next,fresh.revision)) return reply(200);
    }
    return reply(409);
  } catch {return reply(503,"Workspace update failed");}
}

import { loadState } from "../../../server/quoteApi";
import { authenticateCrmRequest } from "../../../server/auth";
import { workspaceAccessFor } from "../../../server/workspaceAccess";
import { dubaiPrices } from "../../../server/dubaiPrices";

export const runtime="nodejs";
export const maxDuration=60;
export async function POST(req:Request){
  if(!req.headers.get("content-type")?.includes("application/json"))return new Response(null,{status:415});
  const user=await authenticateCrmRequest({path:"/api/dubai-prices",headers:Object.fromEntries(req.headers.entries())} as import("express").Request);
  if(!user||user.mustChangePassword||!workspaceAccessFor(user,(await loadState()).state).canRead)return new Response(null,{status:403});
  const body=await req.json().catch(()=>null);
  const query=typeof body?.query==="string"?body.query.trim():"";
  if(query.length<2||query.length>100||!/[\p{N}\p{L}]/u.test(query))return new Response(null,{status:400});
  try{
    const results=await dubaiPrices(query);
    return Response.json({listings:results.flatMap(r=>r.listings),sources:results.map(({name,url,available})=>({name,url,available}))},{headers:{"Cache-Control":"no-store"}});
  }catch{return new Response(null,{status:503});}
}

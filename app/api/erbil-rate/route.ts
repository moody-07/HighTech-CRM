import { readErbil } from "@shared/erbilRate";
export const dynamic="force-dynamic";
export async function GET(){
  try{
    const page=await fetch("https://pashadollar.com/dollar/erbil",{signal:AbortSignal.timeout(9000),cache:"no-store"});
    if(!page.ok) throw new Error();
    return Response.json(readErbil(await page.text()),{headers:{"Cache-Control":"public, max-age=60, s-maxage=300"}});
  }catch{return Response.json({error:"Erbil rate unavailable"},{status:503});}
}

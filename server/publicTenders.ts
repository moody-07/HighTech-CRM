export type Notice={title:string;reference:string;url:string;publishedAt:string;closesAt:string;closingTime?:string};
export const publicSources=[
  ["cnooc","CNOOC Iraq","https://www.cnoociraq.com/wcmqs/"],
  ["src-local","South Refineries Company","https://src.gov.iq/en/muaqasat-local.aspx"],
  ["src-external","South Refineries · External","https://src.gov.iq/en/muaqasat-external.aspx"],
  ["boc","Basra Oil Company","https://boc.oil.gov.iq/?tender"],
  ["moc","Missan Oil Company","https://moc.oil.gov.iq/?tender&action=active"],
  ["sgc","South Gas Company","https://sgc.oil.gov.iq/?page=24"],
  ["noc","North Oil Company","https://nocoil.gov.iq/?page=8"]
] as const;
type PublicSource=(typeof publicSources)[number];
function clean(s:string){
  return s.replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim();
}
function iso(text:string){
  const match=text.match(/\b(\d{1,2})\s+([a-z]{3,9})\s+(\d{4})\b|\b([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/i);
  if(match){
    const date=Date.parse((match[1]||match[5])+" "+(match[2]||match[4])+" "+(match[3]||match[6])+" UTC");
    if(Number.isFinite(date))return new Date(date).toISOString().slice(0,10);
  }
  return text.match(/\b20\d\d-\d\d-\d\d\b/)?.[0]??"";
}
async function get(url:string){
  const r=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:"error",cache:"no-store"});
  if(!r.ok)throw new Error("HTTP "+r.status);
  const html=await r.text();
  if(/Request Limit Reached|access denied|checking your browser/i.test(html))throw new Error();
  return html;
}
export function cnoocDetails(html:string){
  const deadline=clean(html).match(/Bid Closing Date\s*[:：]?([^]{1,128})/i)?.[1]??"";
  return {publishedAt:iso(clean(html.match(/<span class="ih-date">([\s\S]*?)<\/span>/)?.[1]??"")),closesAt:iso(deadline),closingTime:deadline.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/)?.[0]};
}
export async function reviewPublic(source:PublicSource,relevant:RegExp){
  const [key,,url]=source;
  try {
    const html=await get(url);
    const notices:Notice[]=[];
    if(key==="cnooc"){
      const links=[...html.matchAll(/<h4>\s*<a href="(\/wcmqs\/bid\/[^"]+)">([\s\S]*?)<\/a>/gi)];
      if(!links.length)throw new Error();
      const selected=links.filter(m=>relevant.test(clean(m[2]))).slice(0,12);
      for(let i=0;i<selected.length;i+=3){
        await Promise.all(selected.slice(i,i+3).map(async m=>{
          const link=new URL(m[1],url);
          if(link.origin!==new URL(url).origin || !link.pathname.startsWith("/wcmqs/bid/"))return;
          const title=clean(m[2]);
          const reference=title.match(/^CMIT[-\w.]+/i)?.[0]??"";
          const details=await get(link.href).then(cnoocDetails).catch(()=>({publishedAt:"",closesAt:""}));
          notices.push({title,reference,url:link.href,...details});
        }));
      }
    } else {
      const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>[...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c=>clean(c[1]))).filter(c=>c.length>=3);
      const src=key.startsWith("src-");
      if(src?!/Tender number/i.test(html)||!/Closing date/i.test(html):!rows.some(c=>/\d/.test(c.join(" ")) && /مناقص|تجهيز|tender|توريد/i.test(c.join(" "))))throw new Error();
      for(const cells of rows.slice(0,150)){
        const title=src?cells[1]:cells.join(" · ");
        if(!title||!relevant.test(title)||title.length>600)continue;
        notices.push({title,url,reference:src?cells[2]:"",publishedAt:src?iso(cells[3]??""):"",closesAt:src?iso(cells[4]??""):""});
      }
    }
    return {source,notices,matches:[] as string[],result:"Public listings checked · "+notices.length+" matches"};
  }catch(error){const code=error instanceof Error && /^HTTP \d{3}$/.test(error.message)?error.message:"unavailable or unrecognized";return {source,result:"Official board "+code+". Retrying daily"};}
}

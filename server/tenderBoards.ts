import type {Browser,Frame,Page} from "playwright-core";
import type {Notice} from "./publicTenders";

const institutions:Record<string,RegExp>={
  boc:/\bbasra[h]? oil company\b|شركة نفط البصرة/i,
  moc:/\bm[ie][sy]san oil company\b|شركة نفط ميسان/i,
  sgc:/\bsouth gas company\b|شركة غاز الجنوب/i,
  noc:/\bnorth oil company\b|شركة نفط الشمال/i
};
export function dateFields(text:string) {
  const m=text.match(/\b(\d{1,4})[\/.-](\d{1,2})[\/.-](\d{1,4})\b/);
  if(!m)return "";
  const [year,month,day]=m[1].length===4?[m[1],m[2],m[3]]:[m[3],m[2],m[1]];
  if(year.length!==4)return "";
  const iso=year+"-"+month.padStart(2,"0")+"-"+day.padStart(2,"0");
  return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso)?iso:"";
}
export function readNotices(rows:string[][],key:string,url:string,match:RegExp){
  const notices:Notice[]=[];
  const halfaya=key==="halfaya";
  let count=0;
  for(const cells of rows){
    if(cells.length<(halfaya?4:6))continue;
    const [reference,title,issuer]=cells;
    if(!reference || !title || reference.length>130 || title.length>650)continue;
    if(halfaya?!/^HFY-/i.test(reference):!institutions[key]?.test(issuer)) continue;
    const end=cells[halfaya?3:5],closesAt=dateFields(end);
    if(!closesAt)continue;
    count++;
    if(!match.test(title))continue;
    const closingTime=end.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/)?.[0];
    notices.push({reference,title,url,publishedAt:dateFields(cells[halfaya?2:4]),closesAt,closingTime});
  }
  return {count,notices};
}
export async function rowsOf(page:Page|Frame){
  return page.locator("tr:visible,[role=row]:visible").evaluateAll(nodes=>nodes
    .filter(n=>!n.querySelector("tr,[role=row],th,[role=columnheader]"))
    .slice(0,300).map(n=>Array.from(n.querySelectorAll("td,[role=cell],[role=gridcell]"),c=>(c as HTMLElement).innerText.replace(/\s+/g," ").trim())));
}
export const directory="https://itp.iq/BUSINESS/tenders";
export async function governmentDirectory(browser:Browser){
  const context=await browser.newContext({acceptDownloads:false,locale:"en-US"});
  try{
    const page=await context.newPage();
    await page.goto(directory,{waitUntil:"domcontentloaded",timeout:18000});
    await page.locator("tbody tr td").first().waitFor({timeout:14000});
    if(new URL(page.url()).origin!=="https://itp.iq")return [];
    const header=await page.locator("thead").first().innerText({timeout:2000});
    if(!/publication date|تاريخ النشر/i.test(header)||!/closing date|تاريخ الغلق|تاريخ الاغلاق/i.test(header))return [];
    return await rowsOf(page);
  }catch{return [];}
  finally{await context.close().catch(()=>{});}
}

export const verification=/captcha|verification code|one.time (?:code|password)|two.step verification|authenticator|رمز التحقق/i;
export const rejected=/incorrect (?:user|password|login)|invalid (?:user|password|login|credentials)|authentication failed|logon failed|forgotten or incorrect|wrong password|account (?:is )?(?:locked|disabled)|not recognized|غير صحيحة/i;
export const offline=/application is unavailable|temporarily unavailable|service unavailable|under maintenance/i;
export const privateBoard=/\b(?:my tenders|my invitations|invited tenders?|sourcing events|events|bid invitations|bid opportunities|active bids|requests for quotation|rfqs?|rfps?)\b|مناقصاتي|دعواتي/i;
export const emptyBoard=/no (?:open |active |new |current |pending )?(?:tenders|events|invitations|bids|requests for quotation|rfqs?) (?:were |are )?(?:available|found|to display)|you have no (?:open |active )?(?:events|invitations|tenders)|لا توجد (?:مناقصات|دعوات)/i;
export const signedIn=/\b(?:sign out|log ?out|log ?off|my account|my profile)\b|تسجيل الخروج/i;
export function privateRows(rows:string[][],account:{user:string;password:string},match:RegExp) {
  const data=rows.filter(c=>c.length>=2).map(c=>c.filter(Boolean).join(" · ")).filter(t=>t.length>8&&t.length<650&&/\d/.test(t)&&
    !t.includes(account.password)&&!t.toLowerCase().includes(account.user.toLowerCase())&&!/(?:https?:|token=|password|logout|signed in|session|@|csrf)/i.test(t));
  return {count:data.length,matches:[...new Set(data.filter(t=>match.test(t)&&!/\b(?:closed|cancelled|expired|awarded)\b|مغلقة|ملغاة/i.test(t)))].slice(0,100)};
}

import {publicSources,reviewPublic,type Notice} from "./publicTenders";
import type { Browser, Page } from "playwright-core";
import { createHash } from "node:crypto";
import type { WorkspaceState } from "../shared/quotes";
import type { TenderPortal, TenderRecord } from "../shared/tendering";

const sources = [
  ["ariba","Kuwait Energy Company","https://service.ariba.com/Sourcing.aw/"],
  ["wq2","West Qurna 2","https://procurement.westqurna2.com/"],
  ["kpcl","KPCL","https://tenders.kcpl.krd/bpa/en_US/"],
  ["halfaya","PetroChina Halfaya","https://eprocurement.petrochina-hfy.com/CurrentTender.aspx"],
] as const;
type Source = (typeof sources)[number] | (typeof publicSources)[number];
type Report = { source: Source; result: string; matches?: string[]; notices?:Notice[]; pause?: boolean };
const relevant = /\b(?:IT|ICT|digital and intelligent|Alfresco|IT infrastructure|data center|printers?|notebooks?|scanners?|Microsoft 365|telecom\w*|computers?|servers?|laptops?|desktops?|monitors?|printers?|software|licen[sc]\w*|subscriptions?|hardware|data cent(?:er|re)s?|storage|network\w*|switches|routers?|firewall\w*|cyber\s*security|access control|surveillance|cctv|cameras?|UPS|fiber|fibre|wi-?fi|information technolog\w*|Microsoft|Cisco|Dell|Lenovo|HPE|Fortinet|VMware|Oracle|SAP)\b|حاسبات|حاسوب|حواسب|انترنت|انظمة معلومات|سيرفر|خوادم|حواسيب|تقنية المعلومات|شبكات|برمجيات|طابعات|كاميرات|اتصالات|حماية البيانات|امن سيبراني/i;
const challenge = /captcha|verification code|one.time (?:code|password)|two.step verification|authenticator|رمز التحقق/i;
const listing = /(?:tenders?|invitations?|sourcing events?|RFQs?|RFPs?|bid opportunities|مناقصات|دعوات)/i;

async function inspect(browser: Browser, source: Source, account: {user:string; password:string}): Promise<Report> {
  const origin = new URL(source[2]).origin;
  const context = await browser.newContext({acceptDownloads:false,serviceWorkers:"block"});
  let submitted = false;
  const stop = (result:string): Report => ({source,result,pause:submitted});
  try {
    const page:Page = await context.newPage();
    page.setDefaultTimeout(8500);
    await page.route("**/*", route => {
      const request=route.request();
      if (new URL(request.url()).origin !== origin && (request.isNavigationRequest() || request.method()!=="GET" || submitted)) return route.abort();
      return route.continue();
    });
    await page.goto(source[2], {waitUntil:"domcontentloaded",timeout:35000});
    const body = () => page.locator("body").innerText();
    const password = page.locator('input[type=password]:visible');
    if (await page.getByPlaceholder(/verification code/i).count() || challenge.test(await body())) return stop("Verification required");
    await password.first().waitFor({state:"visible",timeout:20000});
    if (new URL(page.url()).origin!==origin || await password.count()!==1) return stop("Review sign-in page");
    const login = page.locator('input[type=text]:visible,input[type=email]:visible,input:not([type]):visible');
    const button = page.getByRole("button",{name:/^(?:log ?in|sign ?in|دخول|تسجيل الدخول)$/i});
    if (await login.count()!==1 || await button.count()!==1) return stop("Interactive sign-in required");
    if (challenge.test(await body()) || await page.locator('[id*="captcha" i]:visible, [src*="captcha" i]:visible').count()) return stop("Verification required");
    if (await password.evaluate(el => el.closest("form")?.method === "get" && !!el.getAttribute("name"))) return stop("Review sign-in form");
    submitted=true;
    await login.fill(account.user);
    await password.fill(account.password);
    await button.click();
    await password.waitFor({state:"hidden",timeout:16000});
    if (/application is unavailable now/i.test(await body())) return {source,result:"Portal offline. Scheduled to retry tomorrow"};
    await page.waitForLoadState("domcontentloaded");
    if (challenge.test(await body())) return stop("Verification required");
    const signedIn = page.getByText(/sign out|log ?out|تسجيل الخروج/i);
    const board = page.getByText(/^(?:my tenders|current tenders|my invitations|sourcing events|open tenders|tenders|events|دعواتي|المناقصات)$/i);
    await signedIn.or(board).first().waitFor({state:"visible",timeout:14000});
    if (await password.count() || new URL(page.url()).origin!==origin) return stop("Review login");
    const links = page.getByRole("link",{name:/^(?:my tenders|my invitations|sourcing events|open tenders|دعواتي)$/i});
    if (await links.count()===1) await links.click();
    const rows=page.locator("tr:visible,[role=row]:visible");
    await rows.first().waitFor({timeout:10000});
    const title=await body();
    if (!listing.test(title) || challenge.test(title) || await password.count()) return stop("Private listing not confirmed");
    const values=await rows.evaluateAll(nodes=>nodes.filter(n=>!n.querySelector("tr,[role=row],th,[role=columnheader],input")).map(n=>(n as HTMLElement).innerText.replace(/\s+/g," ").trim()));
    const data=values.filter(t=>t.length>8 && t.length<650 && /\d/.test(t) && !/closed|cancelled|expired|مغلقة|ملغاة/i.test(t) && !t.includes(account.password) && !t.includes(account.user));
    if (!data.length) return stop("No identifiable rows. Review manually");
    const matches=[...new Set(data.filter(t=>relevant.test(t)))].slice(0,100);
    return {source,matches,result:"Visible rows checked · "+matches.length+" possible matches"};
  } catch { return stop(submitted?"Sign-in or listing needs review":"Portal unavailable or interactive login required"); }
  finally { await context.close().catch(()=>{}); }
}

export async function scan(state: WorkspaceState):Promise<Report[]> {
  const accounts=JSON.parse(process.env.TENDER_ACCOUNTS || "{}");
  const reports:Report[]=await Promise.all(publicSources.map(source=>reviewPublic(source,relevant)));
  const pending=sources.filter(source=>{
    const existing=state.tenderPortals?.find(p=>p.id==="daily-"+source[0]);
    if (existing?.paused) return false;
    if (source[0]==="halfaya") { reports.push({source,result:"CAPTCHA required. Check manually"}); return false; }
    const account=accounts[source[0]];
    if (account?.user && account?.password) return true;
    reports.push({source,result:"Credentials required"});
    return false;
  });
  if (!pending.length) return reports;
  let stage="browser modules";
  try {
  const runtime=process.getBuiltinModule("node:module")!.createRequire(process.cwd()+"/.tender-runtime/entry.cjs");
  stage="Chromium module";
  const {default:chromium}=await runtime("./entry.cjs")() as typeof import("@sparticuz/chromium");
  stage="Playwright module";
  const {chromium:engine}=runtime("playwright-core") as typeof import("playwright-core");
  stage="browser files";
  const executablePath=await chromium.executablePath();
  stage="browser startup";
  const browser=await engine.launch({executablePath,args:chromium.args,headless:true});
  stage="portal context";
  try {
    for (const source of pending) {
      try { reports.push(await inspect(browser,source,accounts[source[0]])); }
      catch { reports.push({source,result:"Browser context unavailable"}); }
    }
  } finally {await browser.close().catch(()=>{});}
  } catch (error) {
    const errorType = String(error).match(/(?:MODULE_NOT_FOUND|ENOENT|EACCES|ENOSPC|Cannot find module|Cannot find package|does not exist|error while loading shared libraries|lib[\w.-]+\.so\.?\d*|Executable doesn't exist|not a function|timed out|spawn|ERR_REQUIRE_ESM)/i)?.[0] || "unavailable";
    console.error("[Tender check]",stage,errorType);
    for (const source of pending) if(!reports.some(r=>r.source===source)) reports.push({source,result:"Check failed during "+stage});
  }
  return reports;
}

export function mergeReports(state: WorkspaceState,reports:Report[],now:string) {
  const portals:TenderPortal[]=[...(state.tenderPortals??[])];
  const tenders:TenderRecord[]=[...(state.tenders??[])];
  for(const {source:[key,name,url],result,matches,pause,notices} of reports) {
    const id="daily-"+key;
    let index=portals.findIndex(p=>p.id===id);
    if (index<0) {
      index=portals.findIndex(p=>p.url?.replace(/\/$/,"")===url.replace(/\/$/,""));
      if (index>=0) {
        const previousId=portals[index].id;
        tenders.forEach((t,i)=>{if(t.portalId===previousId)tenders[i]={...t,portalId:id};});
      }
    }
    const portal:TenderPortal={...portals[index],id,name,url,lastAttempt:now,checkResult:result,paused:!!pause};
    if (matches) portal.lastCheckedAt=now;
    if (index<0) portals.push(portal); else portals[index]=portal;
    let added=0,changed=0;
    for(const notice of notices??[]){
      const hash=createHash("sha256").update(id+" "+(notice.reference||notice.title).toLowerCase()).digest("hex");
      const existing=tenders.findIndex(t=>t.id===hash || (t.portalId===id && !!notice.reference && t.reference===notice.reference));
      const previous=tenders[existing];
      if(previous){
        if(previous.id===hash && notice.closesAt && (previous.closesAt!==notice.closesAt || (notice.closingTime && previous.closingTime!==notice.closingTime))){
          tenders[existing]={...previous,closesAt:notice.closesAt,closingTime:notice.closingTime,updatedAt:now,url:notice.url,status:previous.status==="Closed"?"Closed":"Active"};
          changed++;
        }
        continue;
      }
      const today=new Date(Date.parse(now)+10800000).toISOString().slice(0,10);
      if(notice.closesAt && notice.closesAt<today)continue;
      if(tenders.length>=20000)break;
      tenders.unshift({...notice,id:hash,portalId:id,addedAt:now,status:notice.closesAt?"Active":"Unknown",notes:"Public notice. Confirm eligibility and deadline with the issuer."});
      added++;
    }
    for(const title of matches??[]) {
      const hash=createHash("sha256").update(id+" "+title.toLowerCase()).digest("hex");
      if (!tenders.some(t=>t.id===hash) && tenders.length<20000) {added++; tenders.unshift({id:hash,title,portalId:id,url,reference:"",addedAt:now,publishedAt:"",closesAt:"",status:"Unknown",notes:"Private portal match. Confirm status and closing time in the portal."});}
    }
    if(matches) portal.checkResult+=" · "+added+" new · "+changed+" updated";
  }
  return {...state,tenderPortals:portals,tenders};
}

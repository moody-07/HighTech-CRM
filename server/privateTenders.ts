import {publicSources,reviewPublic,type Notice} from "./publicTenders";
import { directory, governmentDirectory, privateRows, readNotices, rowsOf, rejected, offline, privateBoard, emptyBoard, signedIn, verification } from "./tenderBoards";
import type { Browser, Frame, Page } from "playwright-core";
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
const relevant = /\b(?:IT|ICT|CMMS|computerized maintenance management|digital and intelligent|Alfresco|IT infrastructure|data center|printers?|notebooks?|scanners?|Microsoft 365|telecom\w*|computers?|servers?|laptops?|desktops?|monitors?|printers?|software|licen[sc]\w*|subscriptions?|hardware|data cent(?:er|re)s?|storage|network\w*|switches|routers?|firewall\w*|cyber\s*security|access control|surveillance|cctv|cameras?|UPS|fiber|fibre|wi-?fi|information technolog\w*|Microsoft|Cisco|Dell|Lenovo|HPE|Fortinet|VMware|Oracle|SAP)\b|حاسبات|حاسوب|حواسب|انترنت|انظمة معلومات|سيرفر|خوادم|حواسيب|تقنية المعلومات|شبكات|برمجيات|طابعات|كاميرات|اتصالات|حماية البيانات|امن سيبراني/i;
async function inspect(browser:Browser, source:Source, account:{user:string;password:string}|undefined):Promise<Report>{
  const [key,,url]=source;
  const origin=new URL(url).origin;
  const context=await browser.newContext({acceptDownloads:false,serviceWorkers:"block",locale:"en-US",viewport:{width:1440,height:900}});
  let submitted=false,phase="connection",publicCount=0,notices:Notice[]=[];
  const result=(status:string,pause=false):Report=>({source,pause,notices,result:status+(publicCount?" · "+publicCount+" public rows reviewed":"")});
  const valid=(u:string)=>{try{return new URL(u).origin===origin;}catch{return false;}};
  try{
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    await context.route("**/*",route=>{
      const req=route.request();
      if(!valid(req.url())&&(submitted||req.isNavigationRequest()||req.method()!=="GET"))return route.abort();
      return route.continue();
    });
    const response=await page.goto(url,{waitUntil:"domcontentloaded",timeout:32000});
    if(!valid(page.url()))return result("Sign-in moved to a different provider. Review the portal");
    if(response && !response.ok())return result("Portal HTTP "+response.status()+". Retrying daily");
    phase="sign-in form";
    if(key==="halfaya"){
      await page.getByText(/^HFY-/i).first().waitFor({timeout:8000}).catch(()=>{});
      const data=readNotices(await rowsOf(page),key,url,relevant);
      publicCount=data.count;notices=data.notices;
    }
    const body=async(frame:Page|Frame)=>frame.locator("body").innerText({timeout:2500}).catch(()=>"");
    const forms:Record<string,[string,string,string]>={
      kpcl:["#userName","#userPassword","#okButton"],
      ariba:['input[name="UserName"]','input[name="Password"]','input[type=submit]'],
      halfaya:['input[placeholder*="user name" i]','input[type=password]','button,input[type=submit]'],
      wq2:['input[name="j_username"],input[name="j_user"],input[autocomplete=username],input[type=text],input[type=email]','input[type=password]','input[type=submit],button,input[type=button],a,[role=button]']
    };
    const [u,p,b]=forms[key];
    const visible=(f:Frame,selector:string)=>f.locator(selector).filter({visible:true});
    const frames=()=>page.frames().filter(f=>valid(f.url()));
    const detect=async()=>{
      for(const f of frames())if(await visible(f,p).count()===1)return f;
    };
    const end=Date.now()+18000;
    let frame=await detect();
    while(!frame && Date.now()<end){
      const text=await body(page);
      if(offline.test(text))return result("Service offline. Retrying daily");
      if(/could not open iview|not compatible with your browser/i.test(text))return result("SAP reports an incompatible browser. Retrying daily");
      if(verification.test(text))return result("Private verification required");
      await page.waitForTimeout(450);
      frame=await detect();
    }
    if(!frame)return result("No supported sign-in form appeared. Retrying daily");
    const login=visible(frame,u),password=visible(frame,p);
    const challenge=async()=> verification.test(await body(frame!)) || await frame!.locator('[placeholder*="verification" i]:visible,[id*="captcha" i]:visible,[alt*="captcha" i]:visible,[src*="captcha" i]:visible').count()>0;
    if(await challenge())return result("Private CAPTCHA or verification required");
    if(!account?.user||!account.password)return result("Credentials required");
    let button=visible(frame,b);
    if(key==="wq2"||key==="halfaya"||await button.count()!==1){
      button=frame.getByRole("button",{name:/^\s*(log ?on|log ?in|sign ?in|دخول|تسجيل الدخول)\s*$/i}).filter({visible:true});
      if(!await button.count() && key==="wq2")button=visible(frame,'input[name="uidPasswordLogon"],#logonuidbutton,button[type=submit],input[type=submit]');
    }
    if(await login.count()!==1||await button.count()!==1)return result("Portal requires interactive sign-in. Retrying daily");
    if(!valid(frame.url())||!valid(page.url())||!await password.evaluate(el=>{
      const form=el.closest("form");
      return !form||(new URL(form.action).origin===location.origin && (form.method==="post" || !el.getAttribute("name")));
    }))return result("Sign-in destination needs review");
    phase="sign-in";
    await login.fill(account.user);
    if(!valid(frame.url())||!valid(page.url())||await challenge())return result("Interactive verification required");
    await password.fill(account.password);
    submitted=true;
    await button.click({timeout:12000});
    const until=Date.now()+26000;
    let opened=false,authenticated=false,listingSeen=false;
    while(Date.now()<until){
      await page.waitForTimeout(700);
      if(!valid(page.url()))return result("External sign-in handoff required",true);
      const views=frames();
      const texts=await Promise.all(views.map(body));
      const all=texts.join("\n");
      if(offline.test(all))return result("Service offline. Retrying daily");
      if(rejected.test(all))return result("Login rejected or account locked. Verify credentials",true);
      if(verification.test(all))return result("Verification required after sign-in",true);
      if(await detect())continue;
      if(signedIn.test(all)||all.toLowerCase().includes(account.user.toLowerCase())||/my invitations|my tenders|invited tenders|proposals and questionnaires dashboard/i.test(all))authenticated=true;
      if(!authenticated)continue;
      phase="private tender list";
      if(!opened){
        for(const view of views){
          const link=view.getByRole("link",{name:/^(?:my tenders|my invitations|invited tenders?|sourcing events|open tenders|bid invitations|دعواتي|المناقصات)$/i}).filter({visible:true});
          if(await link.count()!==1)continue;
          const href=await link.getAttribute("href");
          if(href && !valid(new URL(href,view.url()).href))continue;
          opened=true;
          await link.click();break;
        }
        if(opened)continue;
      }
      for(const [index,view] of views.entries()){
        if(!privateBoard.test(texts[index]))continue;
        listingSeen=true;
        if(emptyBoard.test(texts[index]))return {source,matches:[],notices,result:"Private list confirmed · no open invitations"};
        const table=view.locator('table:visible,[role=grid]:visible,[role=table]:visible').filter({hasText:/tender|event name|event id|invitation|RFQ|RFP|bid number|closing date|due date|deadline|مناقصة|تاريخ الاغلاق/i});
        if(!await table.count())continue;
        const allRows=await table.evaluateAll(tables=>tables.filter(t=>!tables.some(other=>other!==t && t.contains(other))).flatMap(t=>Array.from(t.querySelectorAll("tr,[role=row]")).filter(r=>r.getClientRects().length && !r.querySelector("tr,[role=row],th,[role=columnheader]")).slice(0,300).map(r=>Array.from(r.querySelectorAll("td,[role=cell],[role=gridcell]"),c=>(c as HTMLElement).innerText.replace(/\s+/g," ").trim()))));
        const data=privateRows(allRows,account,relevant);
        if(data.count)return {source,matches:data.matches,notices,result:"Private list checked · "+data.count+" rows · "+data.matches.length+" matches"};
      }
    }
    if(authenticated)return result(listingSeen?"Signed in. Private table format needs review":"Signed in. Invitation list not located");
    return result("Sign-in not confirmed. Review account before retrying",true);
  }catch{
    return result("Unable to complete "+phase+(submitted&&phase==="sign-in"?". Review account":". Retrying daily"),submitted&&phase==="sign-in");
  }finally{await context.close().catch(()=>{});}
}

export async function scan(state: WorkspaceState):Promise<Report[]> {
  const accounts=JSON.parse(process.env.TENDER_ACCOUNTS || "{}");
  if(process.env.TENDER_HALFAYA)accounts.halfaya=JSON.parse(process.env.TENDER_HALFAYA);
  const reports:Report[]=await Promise.all(publicSources.map(source=>reviewPublic(source,relevant)));
  const pending=sources.filter(source=>{
    const existing=state.tenderPortals?.find(p=>p.id==="daily-"+source[0]);
    if(existing?.paused)return false;
    return true;
  });
  const missing=reports.filter(r=>!r.matches && ["boc","moc","noc","sgc"].includes(r.source[0]));
  if(!pending.length && !missing.length)return reports;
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
    const fallback=missing.length?governmentDirectory(browser).catch(()=>[]):Promise.resolve([]);
    for(let i=0;i<pending.length;i+=2){
      const batch=await Promise.all(pending.slice(i,i+2).map(async source=>{
        try{return await inspect(browser,source,accounts[source[0]]);}
        catch{return {source,result:"Browser unavailable. Retrying daily"};}
      }));
      reports.push(...batch);
    }
    const rows=await fallback;
    for(const report of missing){
      const data=readNotices(rows,report.source[0],directory,relevant);
      if(data.count){
        report.notices=data.notices;
        report.result+=" · National directory only · "+data.count+" issuer rows";
      }else report.result+=rows.length?" · No issuer rows in the national directory sample":" · National directory unavailable";
    }
  } finally {await browser.close().catch(()=>{});}
  } catch (error) {
    const errorType = String(error).match(/(?:MODULE_NOT_FOUND|ENOENT|EACCES|ENOSPC|Cannot find module|Cannot find package|does not exist|error while loading shared libraries|lib[\w.-]+\.so\.?\d*|Executable doesn't exist|not a function|timed out|spawn|ERR_REQUIRE_ESM)/i)?.[0] || "unavailable";
    console.error("[Tender check]",stage,errorType);
    for (const source of pending) if(!reports.some(r=>r.source===source)) reports.push({source,result:"Check failed during "+stage});
  }
  return reports;
}

export function mergeReports(state: WorkspaceState,reports:Report[],now:string,mode:'scheduled'|'manual'='manual') {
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
    const portal:TenderPortal={...portals[index],id,name,url,lastAttempt:now,lastRunMode:mode,lastScheduledAt:mode==='scheduled'?now:portals[index]?.lastScheduledAt,checkResult:result,paused:!!pause};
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
      if(notice.closesAt && (notice.closesAt<today || (notice.closingTime && Date.parse(notice.closesAt+"T"+notice.closingTime+":00+03:00")<=Date.parse(now))))continue;
      if(tenders.length>=20000)break;
      tenders.unshift({...notice,id:hash,portalId:id,addedAt:now,status:notice.closesAt?"Active":"Unknown",notes:"Public notice. Confirm eligibility and deadline with the issuer."});
      added++;
    }
    for(const title of matches??[]) {
      const hash=createHash("sha256").update(id+" "+title.toLowerCase()).digest("hex");
      if (!tenders.some(t=>t.id===hash) && tenders.length<20000) {added++; tenders.unshift({id:hash,title,portalId:id,url,reference:"",addedAt:now,publishedAt:"",closesAt:"",status:"Unknown",notes:"Private portal match. Confirm status and closing time in the portal."});}
    }
    if(matches||notices?.length) portal.checkResult+=" · "+added+" new · "+changed+" updated";
  }
  return {...state,tenderPortals:portals,tenders};
}

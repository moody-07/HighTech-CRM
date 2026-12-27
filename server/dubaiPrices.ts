import { productMatchScore, alternateProductQuery } from "../shared/productSearch";
import type {Browser} from "playwright-core";
import { stores,type PriceListing } from "../shared/priceSearch";
import { matches,parseAmazonListings,parseStore,parseAed } from "./priceSearch";

type Store=(typeof stores)[number];
type Result={name:Store["name"];available:boolean;url:string;listings:PriceListing[]};
const vendors=stores.filter(s=>s.currency==="AED");

async function readStore(browser:Browser,store:Store,query:string, searchTerm=query, quick=false):Promise<Result>{
  const url=store.search+encodeURIComponent(searchTerm);
  const result:Result={name:store.name,available:false,url,listings:[]};
  const origin=new URL(store.search).origin;
  if(new URL(url).origin!==origin || (store.name==="Jumbo" && !url.startsWith(origin+"/search/")))return result;
  const context=await browser.newContext({locale:"en-AE",acceptDownloads:false,serviceWorkers:"block"});
  try{
    await context.route("**/*",route=>{
      const request=route.request();
      const dest=new URL(request.url());
      if(dest.protocol!=="https:" || dest.username || dest.password || (request.isNavigationRequest() && dest.origin!==origin)
        || ["image","media","font"].includes(request.resourceType()))return route.abort();
      const hostname=dest.hostname;
      if(dest.origin!==origin && !/(^|\.)(amazon\.ae|media-amazon\.com|ssl-images-amazon\.com|jumbo\.ae|microless\.com|cloudfront\.net|algolia\.net|algolianet\.com|algolia\.com|unbxdapi\.com|unbxd\.io|unbxd\.com|klevu\.com|ksearchnet\.com|jsdelivr\.net|cloudflare\.com)$/.test(hostname))return route.abort();
      return route.continue();
    });
    const page=await context.newPage();
    const response=await page.goto(url,{timeout:quick?9000:16000,waitUntil:"domcontentloaded"});
    if(!response?.ok()||new URL(page.url()).origin!==origin)return result;
    const blocked=async()=>/captcha|access denied|robot check|just a moment|attention required|sorry, you have been blocked|enter the characters you see/i.test(await page.title()+" "+(await page.locator("body").innerText({timeout:2000})).slice(0,850));
    if(await blocked())return result;
    if(store.name!=="Amazon.ae"){
      await page.locator('a[href*="/product/"],[class*="product-card"],[class*="product-item"],[class*="product-name"],[class*="product-price"]').first().waitFor({state:"attached",timeout:quick?2500:8000}).catch(()=>{});
    }
    if(await blocked()||new URL(page.url()).origin!==origin)return result;
    const html=await page.content();
    const found=store.name==="Amazon.ae"?parseAmazonListings(html,query):parseStore(html,store,query);
    const unique=new Map(found.map(row=>[row.url,row]));
    if(store.name!=="Amazon.ae"){
      const cards=await page.evaluate(()=>{
        const entries:{title:string;href:string;label:string}[]=[];
        for(const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]")).slice(0,1500)){
          if(!a.getClientRects().length || a.origin!==location.origin || a.pathname===location.pathname || a.pathname==="/")continue;
          let card:HTMLElement|null=a;
          for(let depth=0;card&&depth<7;depth++,card=card.parentElement){
            const label=card.innerText;
            if(!label || label.length>1300)continue;
            if(/out of stock|sold out|notify me/i.test(label))break;
            const title=(a.getAttribute("title")||a.querySelector("img")?.alt||a.querySelector("h2,h3,h4")?.textContent||a.innerText.split("\n").find(s=>s.trim().length>5)||"").trim();
            if(!title || title.length>500)break;
            const tag=card.querySelector<HTMLElement>('[itemprop="price"],.price-current,[class*="sale-price"],[class*="final-price"],[class*="special-price"],[class*="selling-price"],[class*="product-price"]');
            const explicit=tag?.innerText?.trim()||"";
            const price=/(AED|د\.?إ)/i.test(explicit)?explicit:/^[\d,]+(?:\.\d{1,2})?$/.test(explicit) && document.documentElement.lang.toLowerCase().endsWith("-ae") ? "AED "+explicit:label.split(/\n/).map(t=>t.trim()).find(t=>/^(?:AED\s*[\d,.]+|[\d,.]+\s*AED)$/i.test(t));
            if(!price)continue;
            const others=Array.from(card.querySelectorAll<HTMLAnchorElement>("a[href]")).some(link=>link.pathname!==a.pathname && link.pathname!=="/" && link.querySelector("img"));
            if(others)break;
            entries.push({href:a.href,title,label:price});break;
          }
        }
        return entries;
      });
      for(const card of cards){
        const price=parseAed(card.label);
        const link=new URL(card.href);
        if(!price||!matches(card.title,query)||link.origin!==origin||link.username||link.password)continue;
        if(!unique.has(link.href))unique.set(link.href,{source:store.name,title:card.title,url:link.href,currency:"AED",price});
      }
    }
    return {...result,available:true,listings:[...unique.values()].sort((a,b)=>productMatchScore(b.title,query)-productMatchScore(a.title,query)||a.price-b.price).slice(0,15)};
  }catch{return result;}
  finally{await context.close().catch(()=>{});}
}

const cache=new Map<string,{until:number;value:Promise<Result[]>}>();
async function render(query:string){
  const runtime=process.getBuiltinModule("node:module")!.createRequire(process.cwd()+"/.tender-runtime/entry.cjs");
  const {default:chromium}=await runtime("./entry.cjs")() as typeof import("@sparticuz/chromium");
  const {chromium:engine}=runtime("playwright-core") as typeof import("playwright-core");
  const browser=await engine.launch({executablePath:await chromium.executablePath(),args:chromium.args.filter(arg=>arg!=="--single-process"),headless:true});
  try{
    return await Promise.all(vendors.map(async store=>{
      const initial=await readStore(browser,store,query);
      const alternate=alternateProductQuery(query);
      if(!initial.available||initial.listings.length||!alternate)return initial;
      try {
        const retry=await readStore(browser,store,query,alternate,true);
        return retry.listings.length?retry:initial;
      }catch{return initial;}
    }));
  }finally{await browser.close().catch(()=>{});}
}
export async function dubaiPrices(query:string){
  const key=query.toLowerCase();
  const cached=cache.get(key);
  if(cached && cached.until>Date.now())return cached.value;
  if(cache.size>=24)cache.delete(cache.keys().next().value!);
  const value=render(query).then(rows=>{if(rows.some(r=>!r.available)||!rows.some(r=>r.listings.length))cache.delete(key);return rows;}).catch(()=>{cache.delete(key);throw new Error("Store lookup unavailable");});
  cache.set(key,{until:Date.now()+180000,value});
  return value;
}

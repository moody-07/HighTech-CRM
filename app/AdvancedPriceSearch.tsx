"use client";

import { useState, type FormEvent } from "react";
import { comparisonStores, AED_PER_USD, comparisonRows, type PriceListing } from "@shared/priceSearch";
import { productMatchScore } from "@shared/productSearch";
import { useErbil } from "./useErbil";
import { estimateDubai } from "@shared/priceSearch";
const searchCache=new Map<string,{at:number;data:SearchResult}>();

type SearchResult = {
  listings: PriceListing[];
  sources: { name: string; url: string; available: boolean }[];
};

const format = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function AdvancedPriceSearch() {
  const [query, setQuery] = useState("");
  const market=useErbil();
  const [override,setIqdRate]=useState<string|null>(null);
  const iqdRate=override??String(market.value??"");
  const [basis,setBasis]=useState<"kg"|"cbm">("kg");
  const [kg,setKg]=useState("");
  const [cbm,setCbm]=useState("");
  const [qty,setQty]=useState("1");
  const [golden,setGolden]=useState(false);
  const [discounted,setDiscounted]=useState("");
  const [normal,setNormal]=useState("150");
  const size=basis==="kg"?kg:cbm;
  const fee=golden?discounted:normal;
  const costs=estimateDubai(Number(qty),basis,size,fee);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searched, setSearched] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [manual,setManual]=useState<Record<string,string>>({});
  const rate=Number(iqdRate);
  const validRate=Number.isFinite(rate)&&rate>0;
  const entered:PriceListing[]=comparisonStores.flatMap(store=>{
    const price=Number(manual[store.name]);
    return price>0&&Number.isFinite(price)?[{title:searched,manual:true,price,currency:store.currency,source:store.name,url:store.search+encodeURIComponent(searched)}]:[];
  });
  const rows=comparisonRows([...(result?.listings||[]),...entered],validRate?rate:1,costs?.perUnit??null);
  const shops=comparisonStores.map(store=>{
    const offers=rows.filter(row=>row.item.source===store.name).sort((a,b)=>productMatchScore(b.item.title,searched)-productMatchScore(a.item.title,searched)||a.item.price-b.item.price);
    const best=offers.find(row=>row.item.manual)??offers[0];
    const source=result?.sources.find(s=>s.name===store.name);
    return {store,best,offers,source};
  }).sort((a,b)=>validRate?((a.best?.total??Infinity)-(b.best?.total??Infinity)):0);
  const iraq=shops.find(s=>s.store.region==="Iraq"&&s.best)?.best;
  async function search(event: FormEvent){
    event.preventDefault();
    const term=query.trim();
    if(term.length<2||loading)return;
    setSearched(term);setLoading(true);setError("");setManual({});
    setResult({listings:[],sources:[]});
    await Promise.all(["Iraq","Dubai"].map(async region=>{
      const local=region==="Iraq";
      const key=region+":"+term.toLowerCase();
      const cached=searchCache.get(key);
      let data:SearchResult;
      try{
        if(cached&&Date.now()-cached.at<180000)data=cached.data;
        else{
          const response=await fetch(local?"/api/trpc/priceSearch":"/api/dubai-prices",{
            method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify(local?{json:{query:term,iraqOnly:true}}:{query:term}),signal:AbortSignal.timeout(60000)
          });
          const payload=await response.json();
          data=local?payload?.result?.data?.json:payload;
          if(!response.ok||!Array.isArray(data?.listings)||!Array.isArray(data?.sources))throw new Error();
          if(searchCache.size>=20)searchCache.clear();
          if(data.listings.length&&data.sources.every(s=>s.available))searchCache.set(key,{data,at:Date.now()});
        }
      }catch{
        setError(previous=>previous+" "+region+" lookup failed. Check store links or retry.");
        data={listings:[],sources:comparisonStores.filter(s=>s.region===region).map(s=>({name:s.name,url:s.search+encodeURIComponent(term),available:false}))};
      }
      setResult(prev=>({listings:[...(prev?.listings??[]),...data.listings],sources:[...(prev?.sources??[]),...data.sources]}));
    }));
    setLoading(false);
  }

  return <div className="space-y-5">
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-[#183561]">Advanced price search</h2>
      <p className="mt-1 text-sm text-muted">Compare prices across Iraq and Dubai. Search Amazon.ae, Jumbo, Microless and Iraqi sellers together.</p>
      <form onSubmit={search} className="mt-5 flex flex-wrap items-end gap-3">
        <label className="min-w-[200px] flex-1 text-xs font-medium text-[#183561]">
          Product or exact model
          <input value={query} onChange={event => setQuery(event.target.value)} maxLength={100} minLength={2} required placeholder="e.g. Samsung 990 Pro 1TB" className="mt-1 block h-10 w-full rounded-lg border border-line px-3 text-sm"/>
        </label>
        <label className="text-xs font-medium text-[#183561]">
          IQD per USD
          <input type="number" min="0.000001" step="any" value={iqdRate} onChange={event => setIqdRate(event.target.value)} className="mt-1 block h-10 w-32 rounded-lg border border-line px-3 text-sm"/>
        </label>
        <button disabled={loading || query.trim().length < 2} className="h-10 rounded-lg bg-[#183561] px-5 text-sm font-semibold text-white disabled:opacity-50">{loading ? "Searching…" : "Search prices"}</button>
      </form>
      <p className="mt-3 text-xs text-muted">1 USD = {AED_PER_USD} AED · <a className="underline" href="https://pashadollar.com/dollar/erbil" target="_blank" rel="noreferrer">Pasha Dollar · {market.label}</a> {override!==null && market.value && <button className="underline" onClick={()=>setIqdRate(null)}>Use market rate</button>}</p>
      {(["Iraq", "Dubai"] as const).map(region => <div key={region} className="mt-3 flex flex-wrap gap-3 text-xs">
        <strong>{region}</strong>
        {comparisonStores.filter(store => store.region === region).map(store =>
          <a key={store.name} target="_blank" rel="noreferrer" className="text-[#0f4ba3] underline"
            href={query.trim() ? store.search + encodeURIComponent(query.trim()) : new URL(store.search).origin}>{store.name}</a>)}
      </div>)}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <h3 className="font-semibold text-[#183561]">Dubai delivery estimate</h3>
      <p className="mt-1 text-xs text-muted">Use the packed weight or volume of the whole shipment. Owner transfer is charged once.</p>
      <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2 xl:grid-cols-5 [&_input]:w-full [&_select]:w-full [&_input]:rounded [&_select]:rounded [&_input]:border [&_select]:border [&_input]:p-2 [&_select]:p-2">
        <label>Freight method<select value={basis} onChange={e=>setBasis(e.target.value==="kg"?"kg":"cbm")}><option value="kg">Weight · $15/kg</option><option value="cbm">Volume · $300/CBM</option></select></label>
        <label>Total {basis==="kg"?"kg":"CBM"}<input type="number" min="0" step="any" value={size} onChange={e=>(basis==="kg"?setKg:setCbm)(e.target.value)}/></label>
        <label>Units<input type="number" min="1" value={qty} onChange={e=>setQty(e.target.value)}/></label>
        <label>Transfer via<select value={golden?"golden":"standard"} onChange={e=>setGolden(e.target.value==="golden")}><option value="standard">Standard</option><option value="golden">Golden Tech</option></select></label>
        <label>Owner transfer (USD)<input type="number" min="0" step="any" placeholder="Enter agreed fee" value={fee} onChange={e=>(golden?setDiscounted:setNormal)(e.target.value)}/></label>
      </div>
      <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-[#183561]" aria-live="polite">{costs?<div className="flex flex-wrap gap-x-5 gap-y-1"><span>Freight ${format(costs.freight)}</span><span>Transfer ${format(costs.fee)}</span><strong>Extra cost ${format(costs.total)} {validRate && " · "+Math.round(costs.total*rate).toLocaleString("en-US")+" IQD"}</strong><span>${format(costs.perUnit)} per unit</span></div>:"Enter shipment size, quantity and transfer fee to calculate delivery."}</div>
    </section>
    {result && <section className="min-w-0 rounded-xl border border-line bg-white p-4 shadow-sm">
      <h3 className="break-words font-semibold text-[#183561]">Unit prices for “{searched}”</h3>
      <p className="mt-1 text-sm">{!validRate?"Enter a positive IQD rate to compare prices.":costs?"Dubai costs include freight and transfer.":"Base prices only. Enter shipment details above to include Dubai freight and transfer."}</p>
      <p className="my-2 text-xs text-muted">Best product match per store, with price used to break ties. Check the exact variant and stock before ordering. Local delivery excluded. A manual price overrides that store until cleared or you search again.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm tabular-nums [&_td]:p-3 [&_th]:p-3">
          <thead className="bg-[#183561] text-xs text-white"><tr><th>Store / offer</th><th>List price</th>{costs&&<><th>Base USD</th><th>Extra USD</th></>}<th>Unit USD</th><th>Unit IQD</th><th>vs. lowest Iraq (USD)</th><th>Manual price</th></tr></thead>
          <tbody>{shops.map(({store,source,best,offers})=>{
            const url=source?.url||store.search+encodeURIComponent(searched);
            const diff=validRate&&best&&iraq?best.total-iraq.total:null;
            const lowest=validRate&&best&&!loading&&shops[1]?.best&&best.total===shops[0]?.best?.total;
            return <tr key={store.name} className={"border-b border-line "+(lowest?"bg-emerald-50":"")}>
              <td className="min-w-[210px] max-w-xs">
                <a className="font-semibold text-[#0f4ba3] underline" href={url} target="_blank" rel="noreferrer">{store.name}</a> · {store.region}
                {lowest&&<strong className="block text-xs text-emerald-800">Lowest listed cost</strong>}
                <div className="mt-1 text-xs">{best ? best.item.manual?"Entered manually":<a className="line-clamp-3 underline" href={best.item.url} target="_blank" rel="noreferrer">{best.item.title}</a>:!source&&loading?"Searching…":source?.available?"No matching price":"Lookup unavailable"}</div>
                {offers.length>1&&<details className="mt-2 text-xs"><summary className="cursor-pointer text-[#0f4ba3]">{offers.length-1} more</summary>
                  {offers.filter(o=>o!==best).map((o,j)=><a className="mt-2 block underline" key={j} href={o.item.url} target="_blank" rel="noreferrer">{o.item.title} · {format(o.item.price)} {store.currency} {validRate&&` · ${format(o.total)}/unit`}</a>)}
                </details>}
              </td>
              <td className="whitespace-nowrap">{best?format(best.item.price)+" "+store.currency:"–"}</td>
              {costs&&<td>{best&&validRate?format(best.usd):"–"}</td>}
              {costs&&<td>{best&&validRate&&store.region==="Dubai"?format(best.extra):"–"}</td>}
              <td className="font-semibold">{best&&validRate?format(best.total):"–"}</td>
              <td className="font-semibold">{best&&validRate?best.iqd.toLocaleString("en-US"):"–"}</td>
              <td className={diff!==null&&diff<0?"text-emerald-800":""}>{diff===null?"–":(diff>0?"+":"")+format(diff)}</td>
              <td><label className="text-xs">{store.currency}<input aria-label={store.name+" price in "+store.currency} className="block w-28 rounded border border-line p-2" type="number" step="any" min="0.01" placeholder="Enter price" value={manual[store.name]??""} onChange={e=>setManual({...manual,[store.name]:e.target.value})}/></label></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>}
  </div>;
}

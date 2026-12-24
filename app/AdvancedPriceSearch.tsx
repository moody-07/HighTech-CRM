"use client";

import { useState, type FormEvent } from "react";
import { stores, AED_PER_USD, convertListingPrice, rankListings, type PriceListing } from "@shared/priceSearch";
import { DEFAULT_USD_TO_IQD_RATE } from "@shared/quotes";

type SearchResult = {
  listings: PriceListing[];
  sources: { name: string; url: string; available: boolean }[];
  amazonUrl: string;
  amazonStatus: "not-needed" | "available" | "unavailable";
};

const format = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function AdvancedPriceSearch() {
  const [query, setQuery] = useState("");
  const [iqdRate, setIqdRate] = useState(String(DEFAULT_USD_TO_IQD_RATE));
  const [result, setResult] = useState<SearchResult | null>(null);
  const [searched, setSearched] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [manualAed, setManualAed] = useState("");
  const [manualPrice, setManualPrice] = useState<number | null>(null);
  const rate = Number(iqdRate);
  const validRate = Number.isFinite(rate) && rate > 0;
  const listings = validRate && result ? rankListings(result.listings, rate) : [];

  async function search(event: FormEvent) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2 || !validRate || loading) return;
    setLoading(true); setError(""); setResult(null); setManualPrice(null); setManualAed("");
    try {
      const response = await fetch("/api/trpc/priceSearch", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ json: { query: term } }),
      });
      const payload = await response.json();
      const data = payload?.result?.data?.json as SearchResult | undefined;
      if (!response.ok || !data?.sources || !Array.isArray(data.listings)) throw new Error("Search unavailable");
      setResult(data); setSearched(term);
    } catch {
      setError("Price search could not be completed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return <div className="space-y-5">
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-[#183561]">Advanced price search</h2>
      <p className="mt-1 text-sm text-muted">Compare prices across Iraq and Dubai. Amazon UAE is checked when no Iraqi prices are found.</p>
      <form onSubmit={search} className="mt-5 flex flex-wrap items-end gap-3">
        <label className="min-w-[200px] flex-1 text-xs font-medium text-[#183561]">
          Product or exact model
          <input value={query} onChange={event => setQuery(event.target.value)} maxLength={100} minLength={2} required placeholder="e.g. Samsung 990 Pro 1TB" className="mt-1 block h-10 w-full rounded-lg border border-line px-3 text-sm"/>
        </label>
        <label className="text-xs font-medium text-[#183561]">
          IQD per USD
          <input type="number" min="0.000001" step="any" value={iqdRate} onChange={event => setIqdRate(event.target.value)} required className="mt-1 block h-10 w-32 rounded-lg border border-line px-3 text-sm"/>
        </label>
        <button disabled={loading || query.trim().length < 2 || !validRate} className="h-10 rounded-lg bg-[#183561] px-5 text-sm font-semibold text-white disabled:opacity-50">{loading ? "Searching…" : "Search prices"}</button>
      </form>
      <p className="mt-3 text-xs text-muted">AED conversion uses 1 USD = {AED_PER_USD} AED. Set the IQD rate for local listings.</p>
      {(["Iraq", "Dubai"] as const).map(region => <div key={region} className="mt-3 flex flex-wrap gap-3 text-xs">
        <strong>{region}</strong>
        {stores.filter(store => store.region === region).map(store =>
          <a key={store.name} target="_blank" rel="noreferrer" className="text-[#0f4ba3] underline"
            href={query.trim() ? store.search + encodeURIComponent(query.trim()) : new URL(store.search).origin}>{store.name}</a>)}
      </div>)}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
    {result && <section className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <h3 className="font-semibold text-[#183561]">Results for “{searched}”</h3>
      <div className="mt-2 flex flex-wrap gap-3 text-xs">
        {result.sources.filter(source => !stores.some(store => store.name === source.name)).map(source => <a key={source.name} href={source.url} target="_blank" rel="noreferrer" className="text-[#0f4ba3] underline">{source.name}{source.available ? "" : " · unavailable"}</a>)}
        {result.amazonStatus !== "not-needed" && <a href={result.amazonUrl} target="_blank" rel="noreferrer" className="text-[#0f4ba3] underline">Amazon UAE{result.amazonStatus === "unavailable" ? " · open search" : ""}</a>}
      </div>
      <p className="mt-2 text-xs text-muted">For stores without a matching price, use the links above to search directly.</p>
      {listings.length > 0 ? <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted"><tr><th className="py-2 pr-3">Product</th><th className="px-3">Source</th><th className="px-3 text-right">AED</th><th className="px-3 text-right">USD</th></tr></thead>
          <tbody>{listings.map((listing, index) => {
            const converted = convertListingPrice(listing.price, listing.currency, rate);
            return <tr key={listing.source + listing.url} className="border-b border-line">
              <td className="py-3 pr-3"><a href={listing.url} target="_blank" rel="noreferrer" className="font-medium text-[#0f4ba3] underline">{listing.title}</a>{index === 0 && <span className="ml-2 rounded bg-[#ebfcc4] px-2 py-1 text-[10px] font-semibold text-[#183561]">Lowest result</span>}</td>
              <td className="px-3">{listing.source}<span className="block text-xs text-muted">{format(listing.price)} {listing.currency}</span></td>
              <td className="px-3 text-right tabular-nums">{format(converted.aed)}</td><td className="px-3 text-right tabular-nums">{format(converted.usd)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <p className="mt-4 text-sm text-muted">No matching prices were returned. Open the source links to check availability and the exact model.</p>}
      {result.amazonStatus !== "not-needed" && !listings.length && <div className="mt-4 rounded-lg bg-[#f2f2f2] p-3">
        <p className="text-sm text-[#183561]">If Amazon does not return a price, enter the price shown on its product page.</p>
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); const value = Number(manualAed); if (Number.isFinite(value) && value > 0) setManualPrice(value); }}>
          <input type="number" min="0.01" step="any" required value={manualAed} onChange={event => setManualAed(event.target.value)} placeholder="Price in AED" className="h-9 rounded border border-line bg-white px-2 text-sm"/>
          <button className="rounded bg-[#183561] px-3 py-2 text-xs text-white">Convert</button>
        </form>
        {manualPrice !== null && <p className="mt-2 text-sm font-medium">{format(manualPrice)} AED · {format(manualPrice / AED_PER_USD)} USD</p>}
      </div>}
      <p className="mt-3 text-xs text-muted">Compare model, configuration, stock and delivery fees on the source page before purchasing. Prices reflect the listings returned by the sites.</p>
    </section>}
  </div>;
}

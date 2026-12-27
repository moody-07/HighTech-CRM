import { productMatchScore, alternateProductQuery } from "../shared/productSearch";
import { stores, type PriceListing } from "../shared/priceSearch";

function text(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
    .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

export function matches(title: string, query: string) {
  return productMatchScore(title, query) > 0;
}

export function parseIraqListings(html: string, source: "Kenzam" | "PriceTeq", query: string): PriceListing[] {
  const cards = source === "Kenzam"
    ? html.match(/<article class="card">[\s\S]*?<\/article>/g) ?? []
    : html.match(/<a\b[^>]*class="card-sheen[^"]*"[^>]*href="\/iq\/product\/[^"]+"[\s\S]*?<\/a>/g) ?? [];
  const origin = source === "Kenzam" ? "https://www.kenzam.com" : "https://priceteq.com";
  return cards.flatMap(card => {
    const title = text(card.match(/<h3\b[^>]*\btitle="([^"]+)"/)?.[1] ?? card.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? "");
    const href = card.match(/<a\b[^>]*href="([^"]+)"/)?.[1];
    const rawPrice = source === "Kenzam"
      ? card.match(/<div class="price">([\d,]+(?:\.\d+)?)\s*IQD/i)?.[1]
      : card.match(/IQD\s*([\d,]+(?:\.\d+)?)/)?.[1];
    const price = Number(rawPrice?.replace(/,/g, ""));
    if (!title || !href?.startsWith("/") || href.startsWith("//") || !Number.isFinite(price) || price <= 0 || !matches(title, query)) return [];
    return [{ title, source, url: origin + href, price, currency: "IQD" as const }];
  });
}

export function parseAmazonListings(html: string, query: string): PriceListing[] {
  const cards = html.split(/(?=<div[^>]*data-component-type="s-search-result")/)
    .filter(card => /^<div[^>]*data-component-type="s-search-result"/.test(card));
  return cards.flatMap(card => {
    const heading=card.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
    const title=text(heading?.[1] || card.match(/<h2\b[^>]*aria-label="([^"]+)"/i)?.[1] || "");
    const asin=card.match(/^<div\b[^>]*data-asin="([A-Z0-9]{10})"/i)?.[1] || card.match(/href="\/[^"]*?dp\/([A-Z0-9]{10})\b/i)?.[1];
    const current=card.match(/<span\b[^>]*class="a-price(?:\s[^"]*)?"[^>]*>[\s\S]{0,220}?class="a-offscreen">([^<]*)/i)?.[1];
    const raw=(current||card.match(/<span class="a-offscreen">([^<]+)<\/span>/)?.[1]||"").replace(/&nbsp;|&#x200e;|[\u200e\u200f\u00a0]/gi," ");
    const price=parseAed(raw);
    if (!title || !asin || !price || !matches(title, query)) return [];
    return [{ title, source: "Amazon.ae" as const, url: "https://www.amazon.ae/dp/"+asin, price, currency: "AED" as const }];
  });
}

// Only accept product-scoped prices with a known currency and a store-owned link.
export function parseStore(html: string, store: typeof stores[number], query: string): PriceListing[] {
  const listings = new Map<string, PriceListing>();
  const origin = new URL(store.search);
  function add(name: unknown, href: unknown, amount: unknown, currency: unknown) {
    if (typeof name !== "string" || typeof href !== "string" || !href.trim() || currency !== store.currency) return;
    const title = text(name);
    const price = Number(String(amount).replace(/,/g, ""));
    if (!title || !matches(title, query) || !Number.isFinite(price) || price <= 0) return;
    try {
      const url = new URL(href.replace(/&amp;/g, "&"), origin);
      if (url.origin !== origin.origin || url.username || url.password) return;
      listings.set(url.href, { source: store.name, title, price, currency: store.currency, url: url.href });
    } catch { /* Ignore invalid product links. */ }
  }
  function visit(node: unknown, depth = 0): void {
    if (!node || typeof node !== "object" || depth > 12) return;
    if (Array.isArray(node)) return node.forEach(child => visit(child, depth + 1));
    const obj = node as Record<string, unknown>;
    if (obj["@type"] === "Product") {
      for (const item of [obj.offers].flat()) {
        if (!item || typeof item !== "object" || /OutOfStock|Discontinued|SoldOut/i.test(String((item as Record<string,unknown>).availability))) continue;
        const offer = item as Record<string, unknown>;
        add(obj.name, offer.url || obj.url, offer.price ?? offer.lowPrice, offer.priceCurrency);
      }
    }
    for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) visit(obj[key], depth + 1);
  }
  for (const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(script[1])); } catch { /* Other product cards may still be valid. */ }
  }
  for (const card of html.split(/(?=<[^<>]*itemtype=["']https?:\/\/schema.org\/Product["'])/i).slice(1)) {
    const tags = card.match(/<[^<>]+>/g) ?? [];
    function prop(key: string) {
      const tag = tags.find(t => t.includes('itemprop="' + key + '"'));
      return tag?.match(/(?:content|href)="([^"]+)"/i)?.[1];
    }
    const anchor = card.match(/<a\b[^>]*href="([^"]+)"[^>]*>([^<>]+)<\/a>/i);
    add(prop("name") || anchor?.[2], prop("url") || anchor?.[1], prop("price"), prop("priceCurrency"));
  }
  return Array.from(listings.values());
}

export async function searchPrices(query: string, iraqOnly=false) {
  const q = encodeURIComponent(query);
  const alternate = alternateProductQuery(query);
  const sources = [
    { name: "Kenzam" as const, url: "https://www.kenzam.com/search?q=" + q + "&lan=en" },
    { name: "PriceTeq" as const, url: "https://priceteq.com/iq/search?q=" + q },
    ...stores.filter(store=>!iraqOnly||store.region==="Iraq").map(store => ({ name: store.name, url: store.search + q, store })),
  ];
  async function page(url: string) {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000), cache: "no-store" });
    if (!response.ok) throw new Error("Source unavailable");
    return response.text();
  }
  const results = await Promise.all(sources.map(async source => {
    try {
      const parse = (html:string) => {
        if (source.name==="Amazon.ae" && /captcha|automated access|javascript is disabled/i.test(html)) throw new Error("Source unavailable");
        return source.name==="Amazon.ae"? parseAmazonListings(html,query) : "store" in source ? parseStore(html, source.store, query) : parseIraqListings(html, source.name, query);
      };
      let listings = parse(await page(source.url));
      if (!listings.length && alternate) {
        const at=source.url.lastIndexOf(q);
        const retryUrl=source.url.slice(0,at)+encodeURIComponent(alternate)+source.url.slice(at+q.length);
        try { listings=parse(await page(retryUrl)); } catch { /* Keep the original source status. */ }
      }
      const unique = [...new Map(listings.map(row=>[row.url,row])).values()];
      unique.sort((a,b)=>productMatchScore(b.title,query)-productMatchScore(a.title,query)||a.price-b.price);
      return { name: source.name, url: source.url, available: true, listings:unique };
    } catch {
      return { name: source.name, url: source.url, available: false, listings: [] as PriceListing[] };
    }
  }));
  const listings = results.flatMap(result => result.listings.slice(0, 12));
  const amazonUrl = "https://www.amazon.ae/s?k=" + q;
  const amazonStatus = results.find(row=>row.name==="Amazon.ae")?.available ? "available" : "unavailable";
  return { listings: listings.slice(0, 100), sources: results.map(({ name, url, available }) => ({ name, url, available })), amazonUrl, amazonStatus };
}

export function parseAed(raw:string){
  const label=raw.replace(/[\u200e\u200f\u00a0]/g," ").trim();
  if(/(?:\/mo|month|installment|save |off\b|was\s|from\s|[\d.]%)/i.test(label))return null;
  const amount=label.match(/(?:AED|د\.?\s?إ\.?|Dirhams?)\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/i)?.[1]
    ??label.match(/([\d,]+(?:\.\d{1,2})?)\s*(?:AED|د\.?\s?إ\.?)/i)?.[1];
  const n=Number(amount?.replace(/,/g,""));
  return Number.isFinite(n)&&n>0?n:null;
}

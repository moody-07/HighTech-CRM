import type { PriceListing } from "../shared/priceSearch";

function text(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
    .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function matches(title: string, query: string) {
  const normalized = title.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  return query.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).every(word => normalized.includes(word));
}

export function parseIraqListings(html: string, source: "Kenzam" | "PriceTeq", query: string): PriceListing[] {
  const cards = source === "Kenzam"
    ? html.match(/<article class="card">[\s\S]*?<\/article>/g) ?? []
    : html.match(/<a class="card-sheen[^"]*"[^>]*href="\/iq\/product\/[^"]+"[\s\S]*?<\/a>/g) ?? [];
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
    const title = text(card.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? "");
    const href = card.match(/href="(\/(?:[^"]*?\/)?dp\/[A-Z0-9]{10})(?:[/?"][^"]*)?/)?.[1];
    const raw = card.match(/<span class="a-offscreen">\s*(?:AED|د\.إ)\s*([\d,]+(?:\.\d+)?)/)?.[1];
    const price = Number(raw?.replace(/,/g, ""));
    if (!title || !href || !Number.isFinite(price) || price <= 0 || !matches(title, query)) return [];
    return [{ title, source: "Amazon UAE" as const, url: "https://www.amazon.ae" + href, price, currency: "AED" as const }];
  });
}

export async function searchPrices(query: string) {
  const q = encodeURIComponent(query);
  const sources = [
    { name: "Kenzam" as const, url: "https://www.kenzam.com/search?q=" + q + "&lan=en" },
    { name: "PriceTeq" as const, url: "https://priceteq.com/iq/search?q=" + q },
  ];
  async function page(url: string) {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000), cache: "no-store" });
    if (!response.ok) throw new Error("Source unavailable");
    return response.text();
  }
  const results = await Promise.all(sources.map(async source => {
    try {
      return { name: source.name, url: source.url, available: true, listings: parseIraqListings(await page(source.url), source.name, query) };
    } catch {
      return { name: source.name, url: source.url, available: false, listings: [] as PriceListing[] };
    }
  }));
  const listings = results.flatMap(result => result.listings);
  const amazonUrl = "https://www.amazon.ae/s?k=" + q;
  let amazonStatus: "not-needed" | "available" | "unavailable" = "not-needed";
  if (!listings.length) {
    try {
      const html = await page(amazonUrl);
      if (/robot|captcha|automated access|javascript is disabled/i.test(html)) throw new Error("Source unavailable");
      listings.push(...parseAmazonListings(html, query));
      amazonStatus = "available";
    } catch {
      amazonStatus = "unavailable";
    }
  }
  return { listings: listings.slice(0, 100), sources: results.map(({ name, url, available }) => ({ name, url, available })), amazonUrl, amazonStatus };
}

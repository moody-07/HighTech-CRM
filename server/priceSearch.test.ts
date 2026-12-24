import { describe, expect, it } from "vitest";
import { parseStore, parseAmazonListings, parseIraqListings } from "./priceSearch";
import { stores, convertListingPrice, rankListings } from "../shared/priceSearch";

describe("price search", () => {
  it("reads matching Iraqi product cards and their source links", () => {
    const html = '<article class="card"><a href="/product/ssd"><h3><bdi>Samsung 990 Pro</bdi></h3><div class="price">150,000 IQD</div></a></article>';
    expect(parseIraqListings(html, "Kenzam", "Samsung 990")).toEqual([
      { title: "Samsung 990 Pro", source: "Kenzam", url: "https://www.kenzam.com/product/ssd", price: 150000, currency: "IQD" },
    ]);
    expect(parseIraqListings(html, "Kenzam", "Samsung 980")).toHaveLength(0);
  });

  it("uses the full PriceTeq title for matching", () => {
    const html = '<a class="card-sheen" href="/iq/product/123"><h3 title="Samsung 990 Pro 1TB">990 Pro</h3><span>IQD 120,000</span></a>';
    expect(parseIraqListings(html, "PriceTeq", "Samsung 990")[0]?.price).toBe(120000);
  });

  it("reads Amazon AED prices and ranks converted listings", () => {
    const html = '<div data-component-type="s-search-result"><h2>Samsung 990 Pro</h2><a href="/dp/B012345678">View</a><span class="a-offscreen">AED 367.00</span></div>';
    const amazon = parseAmazonListings(html, "Samsung 990");
    expect(convertListingPrice(367, "AED", 1310)).toEqual({ usd: 100, aed: 367 });
    const iraq = { title: "Samsung 990", source: "Kenzam" as const, url: "https://www.kenzam.com/product/ssd", price: 150000, currency: "IQD" as const };
    expect(rankListings([...amazon, iraq], 1310)[0]).toEqual(amazon[0]);
  });
});

describe("regional store listings", () => {
  for (const store of stores) {
    it("checks currency, product and origin for " + store.name, () => {
      const product = (url: string, priceCurrency: string) => ({
        "@type": "Product", name: "Laptop X1", url, offers: { price: "1,200", priceCurrency },
      });
      const html = '<script type="application/ld+json">' + JSON.stringify([
        product("/x1", store.currency), product("https://example.org/x1", store.currency),
        product("/other", "USD"),
      ]) + "</script>";
      expect(parseStore(html, store, "X1")).toEqual([{
        source: store.name, currency: store.currency, price: 1200,
        title: "Laptop X1", url: new URL("/x1", store.search).href,
      }]);
      expect(parseStore(html, store, "X2")).toHaveLength(0);
    });
  }
});

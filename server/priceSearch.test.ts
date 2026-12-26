import { describe, expect, it } from "vitest";
import { parseAed, parseStore, parseAmazonListings, parseIraqListings } from "./priceSearch";
import { comparisonRows, comparisonStores, stores, convertListingPrice, rankListings } from "../shared/priceSearch";

describe("price search", () => {
  it("reads matching Iraqi product cards and their source links", () => {
    const html = '<article class="card"><a href="/product/ssd"><h3><bdi>Samsung 990 Pro</bdi></h3><div class="price">150,000 IQD</div></a></article>';
    expect(parseIraqListings(html, "Kenzam", "Samsung 990")).toEqual([
      { title: "Samsung 990 Pro", source: "Kenzam", url: "https://www.kenzam.com/product/ssd", price: 150000, currency: "IQD" },
    ]);
    expect(parseIraqListings(html, "Kenzam", "Samsung 980")).toHaveLength(0);
  });

  it("uses the full PriceTeq title for matching", () => {
    const html = '<a style="display:block" class="card-sheen" href="/iq/product/123"><h3 title="Samsung 990 Pro 1TB">990 Pro</h3><span>IQD 120,000</span></a>';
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

describe("Dubai comparison",()=>{
  it("includes each UAE shop and uses Jumbo's search route",()=>{
    expect(comparisonStores.filter(s=>s.region==="Dubai").map(s=>s.name)).toEqual(["Amazon.ae","Microless","Jumbo"]);
    expect(stores.find(s=>s.name==="Jumbo")?.search).toBe("https://www.jumbo.ae/search/");
  });
  it("handles Amazon ASIN, currency direction marks and missing prices",()=>{
    const card='<div data-asin="B012345678" data-component-type="s-search-result"><h2>SSD X100</h2>';
    expect(parseAmazonListings(card,"X100")).toHaveLength(0);
    expect(parseAmazonListings(card+'<span class="a-price"><span class="a-offscreen">AED&#x200e;1,239.50</span></span>',"X100")[0]).toMatchObject({price:1239.5,source:"Amazon.ae",url:"https://www.amazon.ae/dp/B012345678"});
    expect(parseAed("AED 25/month")).toBeNull();
    expect(parseAed("USD 10")).toBeNull();
    expect(parseAed("289.50 AED")).toBe(289.5);
  });
  it("adds shipping only to Dubai and updates the lowest unit cost",()=>{
    const rows=[{source:"Jumbo" as const,title:"X1",url:"",price:367,currency:"AED" as const,manual:true},{source:"PriceTeq" as const,title:"X1",url:"",price:165000,currency:"IQD" as const}];
    expect(comparisonRows(rows,1500,null)[0].iqd).toBe(150000);
    expect(comparisonRows(rows,1500,20).map(r=>r.iqd)).toEqual([165000,180000]);
  });
});
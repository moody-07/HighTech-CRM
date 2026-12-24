export const AED_PER_USD = 3.67;

export interface PriceListing {
  title: string;
  source: "Kenzam" | "PriceTeq" | "Amazon UAE" | StoreName;
  url: string;
  price: number;
  currency: "IQD" | "AED";
}

export function convertListingPrice(price: number, currency: PriceListing["currency"], iqdPerUsd: number) {
  const usd = currency === "AED" ? price / AED_PER_USD : price / iqdPerUsd;
  return { usd, aed: usd * AED_PER_USD };
}

export function rankListings(listings: PriceListing[], iqdPerUsd: number) {
  return [...listings].sort((a, b) => convertListingPrice(a.price, a.currency, iqdPerUsd).usd - convertListingPrice(b.price, b.currency, iqdPerUsd).usd);
}

export const stores = [
  { name: "Global Iraq", region: "Iraq", search: "https://globaliraq.iq/shop?search=", currency: "IQD" },
  { name: "Miqdad Computers", region: "Iraq", search: "https://miqdadcomputers.com/search?q=", currency: "IQD" },
  { name: "United Shop Iraq", region: "Iraq", search: "https://un4shop.com/search?type=product&q=", currency: "IQD" },
  { name: "Microless", region: "Dubai", search: "https://uae.microless.com/search/?query=", currency: "AED" },
  { name: "Jumbo", region: "Dubai", search: "https://www.jumbo.ae/catalogsearch/result/?q=", currency: "AED" },
] as const;
export type StoreName = typeof stores[number]["name"];

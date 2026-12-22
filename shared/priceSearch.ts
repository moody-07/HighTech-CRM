export const AED_PER_USD = 3.67;

export interface PriceListing {
  title: string;
  source: "Kenzam" | "PriceTeq" | "Amazon UAE";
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

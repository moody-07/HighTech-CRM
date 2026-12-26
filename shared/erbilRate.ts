export function readErbil(html:string) {
  const stamp=html.match(/<time datetime="([^"]+T[^"]+)"/)?.[1];
  const price=html.match(/<span>\s*العرض[^<]*<\/span>\s*<b>([\d,]+)<\/b>/)?.[1];
  const value=Number(price?.replaceAll(",",""))/100;
  if(!html.includes("أربيل") || !stamp || !Number.isFinite(Date.parse(stamp)) || !(value>=500 && value<=5000)) throw new Error("Unverified rate");
  return {value,stamp};
}

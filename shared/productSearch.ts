// Shared product matching for the catalogue and external supplier searches.
const words = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0)-0x660))
  .replace(/[\u06f0-\u06f9]/g, c => String(c.charCodeAt(0)-0x6f0))
  .replace(/(\d)\s+(?=(?:tb|gb|mb|mhz|ghz|hz|mm|cm|w|mp|kg)\b)/g, "$1")
  .match(/[\p{L}\p{N}]+/gu) ?? [];

const terms = (value: string) => {
  // Keep hyphenated manufacturer codes together, but not ordinary hyphenated prose.
  const groups = value.normalize("NFKC").match(/[\p{L}\p{N}]+(?:[-_./#][\p{L}\p{N}]+)*/gu) ?? [];
  const result: string[] = [];
  for (const group of groups) {
    const tokens=words(group);
    if (tokens.length>1 && /\d/.test(group) && /\p{L}/u.test(group)) result.push(tokens.join(""));
    else result.push(...tokens);
  }
  return [...new Set(result)];
};

function hasToken(tokens: string[], term: string) {
  if (tokens.includes(term)) return true;
  // Match RG174 / RG-174 and DS-2CD2667G3T-LIZSY / DS 2CD2667G3T LIZSY, never RG174A.
  if (!/\d/.test(term) || !/\p{L}/u.test(term)) return false;
  for (let i=0;i<tokens.length;i++) {
    let joined="";
    for(let j=i;j<Math.min(i+8,tokens.length);j++){
      joined+=tokens[j];
      if(joined===term)return true;
      if(!term.startsWith(joined))break;
    }
  }
  return false;
}

const accessory = /\b(?:case|cover|sleeve|skin|screen protector|battery|replacement (?:screen|keyboard|fan)|charger|adapter|mount|bracket|cartridge|toner|ink|refill|remote control|spare part|accessory|accessories)\b/i;

/** Zero means not a safe match. Higher scores put exact names and model codes first. */
export function productMatchScore(title: string, query: string, prefix = false): number {
  const ts=words(title), qs=terms(query.replace(/(\d)\s+(?=(?:tb|gb|mb|mhz|ghz|hz|mm|cm|w|mp|kg)\b)/gi,"$1"));
  if (!qs.length) return 1;
  if(!prefix && !accessory.test(query) && accessory.test(title) && /\b(?:for|compatible with|fits|designed for)\b/i.test(title))return 0;
  let score=0;
  for(let i=0;i<qs.length;i++){
    const q=qs[i];
    const exact=hasToken(ts,q);
    if(!exact && !(prefix && i===qs.length-1 && q.length>=3 && ts.some(t=>t.startsWith(q))))return 0;
    score+=exact?10:2;
    if(exact && /\d/.test(q))score+=8;
  }
  const phrase=words(query).join(" "), target=ts.join(" ");
  return score+(target===phrase?20:(" "+target+" ").includes(" "+phrase+" ")?8:0);
}

export function searchCatalogue<T extends {name:string;sku:string;category:string;description:string}>(products:T[],query:string):T[]{
  if(!query.trim())return products;
  return products.map((product,index)=>{
    const score=productMatchScore([product.name,product.sku,product.category,product.description].join(" "),query,true);
    const sku=productMatchScore(product.sku,query);
    const name=productMatchScore(product.name,query);
    return {product,index,score:score?score+(sku?100+sku:0)+(name?30+name:0):0};
  }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).map(row=>row.product);
}

/** Retry a concise manufacturer code when the supplier rejects a long description.
 * The returned listings must still satisfy the original query. */
export function alternateProductQuery(query:string):string|null {
  const raw=query.trim().match(/[\p{L}\p{N}]+(?:[-_./#][\p{L}\p{N}]+)*/gu)??[];
  const model=raw.filter(t=>/\p{L}/u.test(t)&&/\d/.test(t)&&words(t).join("").length>=4&&!/^\d+(?:tb|gb|mb|mhz|ghz|hz|mm|cm|w|mp|kg)$/i.test(t)).sort((a,b)=>b.length-a.length)[0];
  const alt=model && model.toLowerCase()!==query.trim().toLowerCase()?model:query.trim().replace(/[-_]+/g," ").replace(/\s+/g," ");
  return alt && alt.toLowerCase()!==query.trim().toLowerCase()?alt:null;
}

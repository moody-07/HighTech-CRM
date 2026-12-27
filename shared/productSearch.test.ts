import {describe,it,expect} from "vitest";
import {productMatchScore as score,searchCatalogue,alternateProductQuery} from "./productSearch";

describe("product search",()=>{
  it.each([
    ["DS 2CD2667G3T LIZSY Hikvision","DS-2CD2667G3T-LIZSY",true],
    ["DS-2CD2667G2-LIZS Hikvision","DS-2CD2667G3T-LIZSY",false],
    ["Samsung 990 PRO 1 TB NVMe","Samsung 990 Pro 1TB",true],
    ["Samsung 990 PRO 2TB","Samsung 990 Pro 1TB",false],
    ["Dell Latitude 5450 laptop","Latitude 5450 Dell",true],
    ["Battery for Dell Latitude 5450","Dell Latitude 5450",false],
    ["Dell Latitude 54500","Dell Latitude 5450",false],
    ["Outdoor RG-174 cable","RG174",true],
    ["RG174A cable","RG174",false],
    ["Lenovo V15 G5 i5-13420H","V15 G5 i5-13420H",true],
    ["ASUS PA278QV","PA278QGV",false],
    ["Hikvision DS-2CD2667G3T-LIZSY camera","hikvision ds2cd2667g3tlizsy",true],
  ] as const)("matches %s against %s = %s",(title,query,expected)=>{
    expect(score(title,query)>0).toBe(expected);
  });
  const products=[
    {name:"Dell laptop",sku:"ABC-1234",category:"Notebook",description:"Core i5"},
    {name:"Other laptop",sku:"ABC-12345",category:"Notebook",description:"Intel Core i7"},
  ];
  it("ranks exact SKU first",()=>expect(searchCatalogue(products,"abc1234")[0].sku).toBe("ABC-1234"));
  it("searches description and category across fields",()=>expect(searchCatalogue(products,"i7 notebook")[0].sku).toBe("ABC-12345"));
  it("retries a compact manufacturer code",()=>expect(alternateProductQuery("Hikvision DS-2CD2667G3T-LIZSY")).toBe("DS-2CD2667G3T-LIZSY"));
});

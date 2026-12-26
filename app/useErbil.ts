"use client";
import {useState,useEffect} from "react";
type Rate={value:number;stamp:string};
const cityDate=(ms:number)=>new Date(ms+10800000).toISOString().slice(0,10);
let pending:Promise<Rate|null>|undefined,expires=0;
function loadRate(){
  if(!pending||Date.now()>expires){
    expires=Date.now()+300000;
    pending=fetch("/api/erbil-rate").then(async response=>response.ok?await response.json() as Rate:null).catch(()=>null);
  }
  return pending;
}
export function useErbil(){
  const [rate,set]=useState<Rate|null>();
  useEffect(()=>{
    let mounted=true;
    function refresh(){void loadRate().then(value=>{if(mounted)set(value?{...value}:null);});}
    refresh();
    const id=setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    return ()=>{mounted=false;clearInterval(id);window.removeEventListener("focus",refresh)};
  },[]);
  const today=rate && cityDate(Date.parse(rate.stamp))===cityDate(Date.now());
  return {value:today?rate.value:undefined,label:rate===undefined?"Checking Erbil…":rate?
    "Erbil · "+rate.value+" IQD/USD · "+new Date(rate.stamp).toLocaleString("en-GB",{timeZone:"Asia/Baghdad",dateStyle:"short",timeStyle:"short"})+(today?"":" · Previous date, enter a rate"):
    "Erbil unavailable. Enter a rate manually."};
}

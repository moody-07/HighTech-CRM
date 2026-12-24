import { writeFileSync, cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";

// Preserve the complete package structure, including Playwright's dynamically loaded files.
const folder=resolve(".tender-runtime");
const modules=join(folder,"node_modules");
mkdirSync(modules,{recursive:true});
const runtime=createRequire(join(folder,"entry.cjs"));
const installed=createRequire(import.meta.url);
for(const name of ["@sparticuz/chromium","modern-tar","playwright-core"]){
  const lookup=name==="modern-tar"?createRequire(installed.resolve("@sparticuz/chromium")):installed;
  let src=dirname(lookup.resolve(name));
  while(!existsSync(join(src,"package.json"))){
    if(src===dirname(src)) throw new Error("Missing tender dependency");
    src=dirname(src);
  }
  cpSync(src,join(modules,name),{recursive:true,force:true});
}
writeFileSync(join(folder,"entry.cjs"),'module.exports = () => import("@sparticuz/chromium");');
if(!(await runtime("./entry.cjs")()).default || !runtime("playwright-core").chromium) throw new Error("Browser packaging failed");

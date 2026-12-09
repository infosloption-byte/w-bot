import { cp, mkdir, rename, rm, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const marketingPages = ["translation","smart-alerts","pricing","how-it-works","faq","trust","contact"];

export async function prepareVercelStatic(dist) {
  // Idempotent: build:vercel also works with VERCEL=1 on the build host.
  const root = await readFile(resolve(dist,"index.html"),"utf8");
  if (root.includes("/portal/assets/marketing-main-")) {
    await readFile(resolve(dist,"portal/index.html"));
    await readFile(resolve(dist,"portal/platform/index.html"));
    return;
  }
  await mkdir(resolve(dist,"portal/platform"),{recursive:true});
  await rename(resolve(dist,"index.html"),resolve(dist,"portal/index.html"));
  await rename(resolve(dist,"platform.html"),resolve(dist,"portal/platform/index.html"));
  await rename(resolve(dist,"assets"),resolve(dist,"portal/assets"));
  await cp(resolve(dist,"favicon.svg"),resolve(dist,"portal/favicon.svg"));
  await rename(resolve(dist,"marketing/index.html"),resolve(dist,"index.html"));
  for (const page of marketingPages) {
    await mkdir(resolve(dist,page),{recursive:true});
    await rename(resolve(dist,"marketing",page+".html"),resolve(dist,page,"index.html"));
  }
  await rm(resolve(dist,"marketing"),{recursive:true});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.VERCEL === "1" || process.argv.includes("--force")) {
    await prepareVercelStatic(fileURLToPath(new URL("../dist/",import.meta.url)));
    console.log("Prepared Vercel marketing, customer, platform and asset routes");
  }
}

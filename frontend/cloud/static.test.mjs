import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareVercelStatic, marketingPages } from "./prepare-static.mjs";
test("Vercel static layout serves the correct entry at every public path",async()=>{
  const dist=await mkdtemp(join(tmpdir(),"wbot-static-"));
  try {
    await mkdir(join(dist,"marketing"));await mkdir(join(dist,"assets"));
    const write=(path,content)=>writeFile(join(dist,path),content);
    await write("index.html","customer");await write("platform.html","platform");
    await write("marketing/index.html",'<script src="/portal/assets/marketing-main-example.js"></script>');
    await write("assets/marketing-main-example.js","asset");await write("favicon.svg","icon");
    for(const page of marketingPages) await write("marketing/"+page+".html",page);
    await prepareVercelStatic(dist);await prepareVercelStatic(dist);
    const read=path=>readFile(join(dist,path),"utf8");
    assert.match(await read("index.html"),/marketing-main/);
    assert.equal(await read("portal/index.html"),"customer");
    assert.equal(await read("portal/platform/index.html"),"platform");
    assert.equal(await read("portal/assets/marketing-main-example.js"),"asset");
    for(const page of marketingPages) assert.equal(await read(page+"/index.html"),page);
    await assert.rejects(access(join(dist,"platform.html")));
    await assert.rejects(access(join(dist,"marketing/index.html")));
  } finally {await rm(dist,{recursive:true,force:true});}
});

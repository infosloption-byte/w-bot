import test from "node:test";
import assert from "node:assert/strict";
import { handleCloudRequest } from "./proxy.mjs";
const env={WBOT_PORTAL_ORIGIN:"https://portal.example",WBOT_API_ORIGIN:"https://api.example",WBOT_PROXY_TOKEN:"x".repeat(48),WBOT_PLATFORM_GATE_USER:"operator",WBOT_PLATFORM_GATE_PASSWORD:"p".repeat(32)};
const req=(path,init={})=>new Request(env.WBOT_PORTAL_ORIGIN+path,init);
const deny=()=>{throw new Error("Must not call upstream")};
test("marketing pages continue; direct platform HTML and aliases blocked",async()=>{
  assert.equal(await handleCloudRequest(req("/pricing/"),env,deny),null);
  for(const p of ["/platform.html","/portal/platform.html","/portal/api/platform","/portal/api/platform%2fusers","/marketing/index.html"])
    assert.equal((await handleCloudRequest(req(p),env,deny)).status,404,p);
});
test("platform gate fails closed and issues a separate secure cookie",async()=>{
  const path="/portal/platform/";
  assert.equal((await handleCloudRequest(req(path),env,deny)).status,401);
  assert.equal((await handleCloudRequest(req(path),{...env,WBOT_PLATFORM_GATE_PASSWORD:""},deny)).status,503);
  const authorization="Basic "+Buffer.from(env.WBOT_PLATFORM_GATE_USER+":"+env.WBOT_PLATFORM_GATE_PASSWORD).toString("base64");
  const response=await handleCloudRequest(req(path,{headers:{authorization}}),env,deny);
  assert.equal(response.status,303);
  assert.match(response.headers.get("set-cookie"),/Secure; HttpOnly; SameSite=Strict/);
  const cookie=response.headers.get("set-cookie").split(";")[0];
  assert.equal(await handleCloudRequest(req(path,{headers:{cookie}}),env,deny),null);
  assert.equal((await handleCloudRequest(req("/portal/api/platform/users"),env,deny)).status,401);
  assert.equal((await handleCloudRequest(req("/portal/api/platform/users",{headers:{cookie:cookie+"bad"}}),env,deny)).status,401);
  const proxied=await handleCloudRequest(req("/portal/api/platform/users",{headers:{cookie}}),env,async()=>Response.json({ok:true}));
  assert.equal(proxied.status,200);
});
test("same origin API preserves method, query, body, cookies; replaces spoofed secret",async()=>{
  const response=await handleCloudRequest(req("/portal/api/auth/login?q=1",{method:"POST",body:"{}",headers:{
    origin:env.WBOT_PORTAL_ORIGIN,"content-type":"application/json","x-wbot-request":"1","x-wbot-proxy-token":"spoof","x-forwarded-host":"evil.example",authorization:"Bearer secret",cookie:"session=abc"
  }}),env,async(url,init)=>{
    assert.equal(String(url),"https://api.example/portal/api/auth/login?q=1");
    assert.equal(init.method,"POST");assert.equal(Buffer.from(init.body).toString(),"{}");
    assert.equal(init.headers.get("x-wbot-proxy-token"),env.WBOT_PROXY_TOKEN);
    assert.equal(init.headers.get("x-forwarded-host"),null);assert.equal(init.headers.get("authorization"),null);
    assert.equal(init.headers.get("cookie"),"session=abc");
    const headers=new Headers({"content-type":"application/json"}); headers.append("set-cookie","a=1; Path=/portal");headers.append("set-cookie","b=2; Path=/portal");
    return new Response("{}",{headers});
  });
  assert.equal(response.status,200);assert.equal(response.headers.getSetCookie().length,2);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
});
test("cross origin and missing proxy configuration are rejected",async()=>{
  assert.equal((await handleCloudRequest(req("/portal/api/plans",{headers:{origin:"https://evil.example"}}),env,deny)).status,403);
  assert.equal((await handleCloudRequest(req("/portal/api/plans"),{...env,WBOT_PROXY_TOKEN:""},deny)).status,503);
  assert.equal((await handleCloudRequest(new Request("https://preview.example/portal/api/plans"),env,deny)).status,503);
});

test("static directory routes normalize without bypassing the platform gate",async()=>{
  for(const p of ["/portal","/pricing","/translation","/faq"]) {
    const res=await handleCloudRequest(req(p),env,deny);
    assert.equal(res.status,308);assert.equal(res.headers.get("location"),p+"/");
  }
  for(const p of ["/portal/platform","/portal/platform/","/portal/platform/index.html"]) {
    assert.equal((await handleCloudRequest(req(p),env,deny)).status,401,p);
  }
});
test("configuration errors distinguish origin and token without leaking values",async()=>{
  for(const [changes,expected] of [[{WBOT_PORTAL_ORIGIN:""},/WBOT_PORTAL_ORIGIN/],[{WBOT_PORTAL_ORIGIN:"https://wrong.example"},/does not match/],[{WBOT_PROXY_TOKEN:""},/WBOT_PROXY_TOKEN/]]) {
    const res=await handleCloudRequest(req("/portal/api/plans"),{...env,...changes},deny);
    assert.equal(res.status,503);assert.match((await res.json()).error,expected);
  }
});

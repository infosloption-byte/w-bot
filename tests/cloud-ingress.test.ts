import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { installCloudIngress } from "../src/cloud-ingress.js";
import { loadConfig } from "../src/config.js";

const env={DATABASE_URL:"mysql://test:test@localhost:3306/wbot", ADMIN_API_KEY:"a".repeat(32),
 WHATSAPP_VERIFY_TOKEN:"v".repeat(16),PORTAL_PROXY_TOKEN:"p".repeat(48),PORTAL_PUBLIC_URL:"https://portal.example/portal/"};
test("cloud ingress restricts direct public API and accepts only authenticated same-origin proxy",async()=>{
  const app=Fastify();
  installCloudIngress(app,loadConfig(env));
  app.get("/healthz",async()=>({ok:true}));
  app.get("/api/groups",async()=>({ok:true}));
  app.get("/portal/api/plans",async(req)=>({host:req.headers.host}));
  app.get("/internal/byon/bootstrap",async()=>({ok:true}));
  try {
    assert.equal((await app.inject("/healthz")).statusCode,200);
    assert.equal((await app.inject("/api/groups")).statusCode,404);
    assert.equal((await app.inject("/portal/api/plans")).statusCode,404);
    assert.equal((await app.inject({url:"/portal/api/plans",headers:{"x-wbot-proxy-token":"wrong"}})).statusCode,404);
    assert.equal((await app.inject({url:"/portal/api/plans",headers:{"x-wbot-proxy-token":env.PORTAL_PROXY_TOKEN,origin:"https://evil.example"}})).statusCode,403);
    const response=await app.inject({url:"/portal/api/plans",headers:{"x-wbot-proxy-token":env.PORTAL_PROXY_TOKEN,origin:"https://portal.example"}});
    assert.equal(response.statusCode,200);assert.equal(response.json().host,"portal.example");
    assert.equal((await app.inject("/internal/byon/bootstrap")).statusCode,200);
  } finally { await app.close(); }
});
test("cloud ingress stays opt-in for existing Lightsail",async()=>{
  const app=Fastify();
  const {PORTAL_PROXY_TOKEN,...legacy}=env;
  installCloudIngress(app,loadConfig(legacy));app.get("/portal/api/plans",async()=>({ok:true}));
  try {assert.equal((await app.inject("/portal/api/plans")).statusCode,200);} finally {await app.close();}
});
test("cloud token requires secure portal URL and cookies",()=>{
  assert.throws(()=>loadConfig({...env,PORTAL_PUBLIC_URL:"http://localhost:9028"}));
  assert.throws(()=>loadConfig({...env,SAAS_COOKIE_SECURE:"false"}));
});

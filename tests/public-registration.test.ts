import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import type { PrismaClient } from "@prisma/client";
import { loadConfig } from "../src/config.js";
import { registerPortalRoutes } from "../src/portal.js";

const base = {DATABASE_URL:"mysql://user:pass@localhost:3306/wbot", ADMIN_API_KEY:"a".repeat(64),
  WHATSAPP_VERIFY_TOKEN:"b".repeat(32), SAAS_ENABLED:"true", SAAS_SIGNUP_CODE:"c".repeat(48)};
const payload = (email:string) => ({name:"Test User",workspace:"Test Workspace",email,password:"long-test-password"});
function setup(open=false) {
  const writes: string[]=[];
  const create = (name:string,id:string) => async (_args:unknown) => {writes.push(name);return {id};};
  const tx = {portalUser:{create:create("user","u")},tenant:{create:create("tenant","t")},
    tenantMember:{create:create("member","m")},tenantSubscription:{create:create("subscription","s")},
    tenantAudit:{create:create("audit","a")}};
  const prisma = {$transaction:async (fn:(tx:unknown)=>Promise<unknown>)=>fn(tx),
    portalSession:{create:create("session","session")}} as unknown as PrismaClient;
  const app=Fastify();
  registerPortalRoutes(app,prisma,loadConfig({...base,...(open?{SAAS_PUBLIC_REGISTRATION:"true"}:{})}));
  return {app,writes};
}
test("invitation requirement defaults to enabled and never exposes the code",async()=>{
  const {app,writes}=setup();
  try {
    const policy=await app.inject("/portal/api/auth/registration-policy");
    assert.deepEqual(policy.json(),{invitationRequired:true});
    assert.equal(policy.headers["cache-control"],"no-store");
    for (const inviteCode of [undefined,"wrong"]) {
      const res=await app.inject({method:"POST",url:"/portal/api/auth/register",headers:{"x-wbot-request":"1"},
        payload:{...payload("closed@example.com"),inviteCode}});
      assert.equal(res.statusCode,403);
    }
    assert.equal(writes.length,0);
    const res=await app.inject({method:"POST",url:"/portal/api/auth/register",headers:{"x-wbot-request":"1"},
      payload:{...payload("invited@example.com"),inviteCode:base.SAAS_SIGNUP_CODE}});
    assert.equal(res.statusCode,201);
    assert.equal(writes.length,6);
  } finally {await app.close();}
});
test("public pilot creates a customer without invite and keeps session and CSRF protection",async()=>{
  const {app,writes}=setup(true);
  try {
    assert.deepEqual((await app.inject("/portal/api/auth/registration-policy")).json(),{invitationRequired:false});
    const rejected=await app.inject({method:"POST",url:"/portal/api/auth/register",payload:payload("open@example.com")});
    assert.equal(rejected.statusCode,403);
    assert.equal(writes.length,0);
    const res=await app.inject({method:"POST",url:"/portal/api/auth/register",headers:{"x-wbot-request":"1"},payload:payload("open@example.com")});
    assert.equal(res.statusCode,201);
    assert.match(String(res.headers["set-cookie"]),/HttpOnly; SameSite=Strict/);
    assert.deepEqual(writes,["user","tenant","member","subscription","audit","session"]);
  } finally {await app.close();}
});
test("public pilot rejects invalid registration mode values",()=>{
  assert.throws(()=>loadConfig({...base,SAAS_PUBLIC_REGISTRATION:"yes"}));
  assert.equal(loadConfig(base).SAAS_PUBLIC_REGISTRATION,"false");
});

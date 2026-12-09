import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {createRailwayKeyProvider} from "../railway-key-provider.mjs";
const A="c"+"a".repeat(24), B="c"+"b".repeat(24);
test("Railway provider rejects missing and malformed master secrets",()=>{
  for(const s of [undefined,"","short","z".repeat(64),"a".repeat(63)])assert.throws(()=>createRailwayKeyProvider(s));
});
test("independent session keys are wrapped and survive provider restart",async()=>{
  const secret=randomBytes(32).toString("hex");
  const first=createRailwayKeyProvider(secret);
  const a=await first.generate(A), b=await first.generate(B);
  assert.equal(a.wrapped.length,61);
  assert.notDeepEqual(a.plaintext,b.plaintext);
  assert.equal(a.wrapped.includes(a.plaintext),false);
  const keyId=first.keyId;
  first.destroy();
  const second=createRailwayKeyProvider(secret);
  assert.equal(second.keyId,keyId);
  assert.deepEqual(await second.unwrap(A,a.wrapped),a.plaintext);
  await assert.rejects(first.unwrap(A,a.wrapped));
  second.destroy();
  a.plaintext.fill(0);b.plaintext.fill(0);
});
test("wrong key, cross-connection substitution and tampering fail closed",async()=>{
  const p=createRailwayKeyProvider(randomBytes(32).toString("hex"));
  const wrong=createRailwayKeyProvider(randomBytes(32).toString("hex"));
  const a=await p.generate(A);
  assert.notEqual(wrong.keyId,p.keyId);
  await assert.rejects(wrong.unwrap(A,a.wrapped));
  await assert.rejects(p.unwrap(B,a.wrapped));
  const changed=Buffer.from(a.wrapped);changed[30]^=1;
  await assert.rejects(p.unwrap(A,changed));
  await assert.rejects(p.unwrap(A,Buffer.alloc(60)));
  await assert.rejects(p.generate("../outside"));
  p.destroy();wrong.destroy();a.plaintext.fill(0);
});

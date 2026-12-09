import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {readFile, mkdtemp, rm, readdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {byonRuntime, verifyKeyAccess, verifyVaultStorage} from "../cloud-runtime.mjs";

test("legacy deployment defaults remain unchanged",()=>{
  assert.deepEqual(byonRuntime({}),{cloud:false,host:"0.0.0.0",versionSource:"bundled",connectEnabled:true,dryRun:false});
});
test("Railway requires encrypted vault and defaults to connection hold and dry run",()=>{
  const env={BYON_CLOUD_MODE:"true",BYON_AUTH_MODE:"kms"};
  assert.deepEqual(byonRuntime(env),{cloud:true,host:"::",versionSource:"live",connectEnabled:false,dryRun:true});
  assert.deepEqual(byonRuntime({...env,BYON_AUTH_MODE:"railway"}),byonRuntime(env));
  assert.throws(()=>byonRuntime({BYON_CLOUD_MODE:"true"}));
  assert.throws(()=>byonRuntime({...env,BYON_VAULT_DIR:"/tmp"}));
  assert.throws(()=>byonRuntime({...env,BYON_CONNECT_ENABLED:"maybe"}));
});
test("Vault key startup preflight round-trips disposable key and wipes temporary key buffers",async()=>{
  const key=randomBytes(32), other=Buffer.from(key);
  let context;
  await verifyKeyAccess({
    async generate(id){context=id;assert.match(id,/^c[a-f0-9]{24}$/);return {plaintext:key,wrapped:Buffer.from("opaque")};},
    async unwrap(id,wrapped){assert.equal(id,context);assert.equal(wrapped.toString(),"opaque");return other;}
  });
  assert.deepEqual(key,Buffer.alloc(32));
  assert.deepEqual(other,Buffer.alloc(32));
  await assert.rejects(verifyKeyAccess({async generate(){return {plaintext:Buffer.alloc(32),wrapped:Buffer.alloc(1)};},async unwrap(){return Buffer.alloc(32,1);}}));
});
test("vault storage probe preserves the directory and removes temporary files",{skip:process.platform==="win32"},async()=>{
  const dir=await mkdtemp(join(tmpdir(),"wbot-byon-cloud-"));
  try { await verifyVaultStorage(dir); assert.deepEqual(await readdir(dir),[]); }
  finally { await rm(dir,{recursive:true,force:true}); }
});
test("BYON connection, bootstrap and every outbound send respect safety switches",async()=>{
  const s=await readFile(new URL("../index.mjs",import.meta.url),"utf8");
  assert.ok(s.includes('if (!runtime.connectEnabled) throw Error("BYON pairing disabled")'));
  assert.match(s,/async function synchronize\(\)\s*\{\s*if \(!runtime\.connectEnabled\) return;/);
  assert.ok(s.includes('if (runtime.dryRun) return;'));
  assert.ok(s.includes('["send","notify"].includes(action)'));
  assert.ok(s.includes('await verifyVaultStorage(vaultRoot); await verifyKeyAccess(vaultProvider)'));
  assert.ok(s.includes('await resolveWebVersion()'));
  assert.match(s, /store\s*=\s*encryptedAuth\s*\?\s*await openSessionVault\(vaultRoot, id, vaultProvider, \{ allowCreate: allowNew \}\)/);
  assert.ok(s.includes('join(encryptedAuth ? vaultRoot : authRoot'));
});

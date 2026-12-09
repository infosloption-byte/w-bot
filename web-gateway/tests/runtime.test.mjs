import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gatewayRuntime, verifyAuthDirectory } from "../runtime.mjs";

test("legacy gateway defaults are unchanged", () => {
  assert.deepEqual(gatewayRuntime({}), {connectEnabled:true,dryRun:false,host:"0.0.0.0"});
});
test("cloud infrastructure can disable pairing and sending independently", () => {
  assert.deepEqual(gatewayRuntime({WEB_CONNECT_ENABLED:"false",WEB_DRY_RUN:"true",WEB_BIND_HOST:"::"}),
    {connectEnabled:false,dryRun:true,host:"::"});
  assert.throws(()=>gatewayRuntime({WEB_CONNECT_ENABLED:"no"}));
  assert.throws(()=>gatewayRuntime({WEB_DRY_RUN:"1"}));
  assert.throws(()=>gatewayRuntime({WEB_BIND_HOST:"example.com"}));
});
test("storage preflight leaves existing auth files untouched and removes probe",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"wbot-web-test-"));
  try {
    const {writeFile}=await import("node:fs/promises");
    await writeFile(join(dir,"existing-test-file"),"unchanged");
    await verifyAuthDirectory(dir);
    assert.deepEqual(await readdir(dir),["existing-test-file"]);
    assert.equal(await readFile(join(dir,"existing-test-file"),"utf8"),"unchanged");
  } finally { await rm(dir,{recursive:true,force:true}); }
});
test("gateway protects direct sending and activation replies in dry run",async()=>{
  const source=await readFile(new URL("../index.mjs",import.meta.url),"utf8");
  assert.ok(source.includes('if (runtime.dryRun) return json(res, 409'));
  assert.ok(source.includes('if (!runtime.dryRun) await ws.sendMessage'));
  assert.ok(source.includes('if (!runtime.connectEnabled || manuallyLoggedOut) return;'));
  assert.ok(source.includes('await verifyAuthDirectory(directory)'));
});

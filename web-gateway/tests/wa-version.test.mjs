import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {parseWebVersion, resolveWebVersion, versionSource, versionFailure} from "../wa-version.mjs";

test("live version discovery is opt-in and preserves legacy default",()=>{
  assert.equal(versionSource({}),"bundled");
  assert.equal(versionSource({WEB_VERSION_SOURCE:"live"}),"live");
  assert.throws(()=>versionSource({WEB_VERSION_SOURCE:"unknown"}));
});
test("extracts one validated revision from public metadata",()=>{
  assert.deepEqual(parseWebVersion('{"client_revision":1056653580}'),[2,3000,1056653580]);
  assert.deepEqual(parseWebVersion('"client_revision": 1056653580; "client_revision":1056653580'),[2,3000,1056653580]);
  for (const s of ['<html>error</html>','"client_revision":1','"client_revision":999999999999999999999','"client_revision":1056653580,"client_revision":1056653581']) {
    assert.throws(()=>parseWebVersion(s));
  }
});
test("version lookup uses only the fixed public HTTPS endpoint",async()=>{
  const v=await resolveWebVersion(async(url,options)=>{
    assert.equal(url,"https://web.whatsapp.com/sw.js");
    assert.equal(options.redirect,"error");
    assert.equal(options.headers.authorization,undefined);
    assert.ok(options.signal);
    return new Response('{"client_revision":1056653580}');
  });
  assert.deepEqual(v,[2,3000,1056653580]);
});
test("lookup refuses failed, malformed and oversized responses",async()=>{
  for(const response of [new Response("Unavailable",{status:503}),new Response("bad data"),new Response("x".repeat(2*1024*1024+1))]){
    await assert.rejects(resolveWebVersion(async()=>response));
  }
  await assert.rejects(resolveWebVersion(async()=>{throw Error("network unavailable");}));
});
test("socket uses current revision and stops after repeated version rejection",async()=>{
  const s=await readFile(new URL("../index.mjs",import.meta.url),"utf8");
  assert.ok(s.includes('activeWebVersion = await resolveWebVersion()'));
  assert.ok(s.includes('...(activeWebVersion ? { version: activeWebVersion } : {})'));
  assert.ok(s.includes('consecutiveVersionRejections >= 3'));
  assert.ok(s.includes('lastConnectionPhase = "web_version_rejected"'));
  assert.ok(s.includes('lastConnectionPhase = "web_version_unavailable"'));
});

test("accepts escaped client_revision quotes used by upstream service-worker metadata",()=>{
  assert.deepEqual(parseWebVersion(String.raw`{\"client_revision\":1056653580}`),[2,3000,1056653580]);
  assert.throws(()=>parseWebVersion(String.raw`{\"client_revision\":1056653580} {"client_revision":1056653581}`));
});
test("safe diagnostic codes distinguish HTTP errors, missing revisions and timeouts",async()=>{
  await assert.rejects(resolveWebVersion(async()=>new Response("private response body",{status:403})),e=>{
    assert.deepEqual(versionFailure(e),{reason:"HTTP_ERROR",httpStatus:403});
    return true;
  });
  await assert.rejects(resolveWebVersion(async()=>new Response("no metadata")),e=>{
    assert.deepEqual(versionFailure(e),{reason:"REVISION_NOT_FOUND",httpStatus:null});
    return true;
  });
  assert.deepEqual(versionFailure(new DOMException("private detail","TimeoutError")),{reason:"TIMEOUT",httpStatus:null});
});

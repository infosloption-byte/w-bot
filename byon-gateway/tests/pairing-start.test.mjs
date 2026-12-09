import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("explicit pairing reports safe startup stages without logging raw errors",async()=>{
 const s=await readFile(new URL("../index.mjs",import.meta.url),"utf8");
 assert.ok(s.includes('console.warn("BYON explicit pairing start failed", { reason })'));
 assert.ok(s.includes('console.warn("BYON auth store open failed", { code, explicitStart: allowNew })'));
 assert.ok(s.includes('return respond(res,503,{error:"Pairing unavailable",reason})'));
 assert.ok(s.includes('if (!allowNew) throw error'));
 assert.ok(s.includes('return connect(id, phoneNumber, true)'));
});

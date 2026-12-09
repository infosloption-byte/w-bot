import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pilotConnectionScope} from "../cloud-runtime.mjs";
const first="c"+"a".repeat(24),second="c"+"b".repeat(24),third="c"+"c".repeat(24);
const combined={BYON_COMBINED_MODE:"true",BYON_CONNECT_ENABLED:"true"};
test("combined pairing fails closed without explicit valid pilot IDs",()=>{
  assert.throws(()=>pilotConnectionScope(combined));
  for(const invalid of ["*",first+","+first,first+","+second+","+third,first+",", "not-a-connection"])
    assert.throws(()=>pilotConnectionScope({...combined,BYON_PILOT_CONNECTION_IDS:invalid}));
});
test("only approved IDs can connect in combined pilot",()=>{
  const scope=pilotConnectionScope({...combined,BYON_PILOT_CONNECTION_IDS:first+","+second});
  assert.equal(scope.count,2);
  assert.equal(scope.allows(first),true);
  assert.equal(scope.allows(second),true);
  assert.equal(scope.allows(third),false);
  assert.equal(pilotConnectionScope({BYON_COMBINED_MODE:"true"}).allows(first),false);
  assert.equal(pilotConnectionScope({}).allows(first),true);
});
test("pilot scope applies to explicit pairing, reconnect and bootstrap before capacity limit",async()=>{
  const source=await readFile(new URL("../index.mjs",import.meta.url),"utf8");
  assert.ok(source.includes("const pilotScope = pilotConnectionScope()"));
  assert.ok(source.includes('if (!pilotScope.allows(id)) throw Error("Connection outside pilot scope")'));
  assert.match(source, /if \(!pilotScope\.allows\(id\)\)\s*\{\s*console\.warn\("BYON explicit pairing rejected: outside pilot scope"\);\s*return respond\(res,403,\{error:"Connection outside pilot scope"\}\);\s*\}/);
  assert.ok(source.includes(".filter(id=>idValid(id)&&pilotScope.allows(id)).slice(0,maxSessions)"));
});

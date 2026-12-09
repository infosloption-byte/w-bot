import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
test("customer signup reads registration policy and defaults to requiring invitation",()=>{
  assert.match(source,/\[invitationRequired, setInvitationRequired\] = useState\(true\)/);
  assert.ok(source.includes('"/auth/registration-policy"'));
  assert.ok(source.includes('policy.invitationRequired !== false'));
  assert.ok(source.includes('loginMode === "signup" && invitationRequired && !registrationPolicyLoading'));
  assert.ok(source.includes('disabled={busy || (loginMode === "signup" && registrationPolicyLoading)}'));
});

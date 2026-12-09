import test from "node:test";
import assert from "node:assert/strict";
import {childEnvironments} from "../environment.mjs";
test("combined starts shared only by default",()=>{
  const c=childEnvironments({});
  assert.equal(c.enabled,false);
  assert.equal(c.shared.PORT,"9029");
  assert.equal(c.shared.WEB_AUTH_DIR,"/data/auth");
  assert.equal(c.byon.PORT,"9039");
  assert.equal(c.byon.BYON_CONNECT_ENABLED,"false");
  assert.equal(c.byon.BYON_DRY_RUN,"true");
});
test("children get independent tokens and only BYON sees encryption master key",()=>{
  const c=childEnvironments({COMBINED_BYON_ENABLED:"true",WEB_GATEWAY_TOKEN:"shared-test",
    WEB_PAIRING_PHONE_NUMBER:"94770000000",BYON_GATEWAY_TOKEN:"byon-test",
    BYON_VAULT_MASTER_KEY:"key-test",AWS_SECRET_ACCESS_KEY:"unrelated",
    PORT:"9999",BYON_AUTH_MODE:"legacy",BYON_VAULT_DIR:"/tmp"});
  assert.equal(c.enabled,true);
  assert.equal(c.shared.WEB_GATEWAY_TOKEN,"shared-test");
  assert.equal(c.byon.BYON_GATEWAY_TOKEN,"byon-test");
  assert.equal(c.byon.BYON_VAULT_MASTER_KEY,"key-test");
  assert.equal(c.shared.BYON_VAULT_MASTER_KEY,undefined);
  assert.equal(c.shared.BYON_GATEWAY_TOKEN,undefined);
  assert.equal(c.byon.WEB_GATEWAY_TOKEN,undefined);
  assert.equal(c.byon.WEB_PAIRING_PHONE_NUMBER,undefined);
  assert.equal(c.byon.AWS_SECRET_ACCESS_KEY,undefined);
  assert.equal(c.byon.BYON_AUTH_MODE,"railway");
  assert.equal(c.byon.BYON_VAULT_DIR,"/data/auth/.byon-vault");
  assert.equal(c.shared.PORT,"9029");
  assert.throws(()=>childEnvironments({COMBINED_BYON_ENABLED:"maybe"}));
});

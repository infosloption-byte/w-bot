import test from "node:test";
import assert from "node:assert/strict";
import {byonRuntime,validateVaultMount} from "../cloud-runtime.mjs";
test("combined mode only permits encrypted Railway vault inside the existing mount",()=>{
  const env={BYON_CLOUD_MODE:"true",BYON_AUTH_MODE:"railway",BYON_COMBINED_MODE:"true",BYON_VAULT_DIR:"/data/auth/.byon-vault"};
  assert.equal(byonRuntime(env).connectEnabled,false);
  assert.throws(()=>byonRuntime({...env,BYON_AUTH_MODE:"legacy"}));
  assert.throws(()=>byonRuntime({...env,BYON_AUTH_MODE:"kms"}));
  assert.throws(()=>byonRuntime({...env,BYON_VAULT_DIR:"/data/auth"}));
  assert.throws(()=>byonRuntime({...env,BYON_COMBINED_MODE:"false"}));
});
test("combined mount guard requires the actual existing volume; standalone guard remains strict",()=>{
  const combined={combined:true,vaultRoot:"/data/auth/.byon-vault",authRoot:"/data/auth"};
  validateVaultMount(new Set(["/data/auth"]),combined);
  assert.throws(()=>validateVaultMount(new Set(),combined));
  assert.throws(()=>validateVaultMount(new Set(["/data/auth","/data/auth/.byon-vault"]),combined));
  const standalone={combined:false,vaultRoot:"/data/vault",authRoot:"/data/auth"};
  validateVaultMount(new Set(["/data/vault"]),standalone);
  assert.throws(()=>validateVaultMount(new Set(["/data/vault","/data/auth"]),standalone));
});

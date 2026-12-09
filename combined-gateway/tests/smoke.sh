#!/bin/sh
# Run against a freshly built image with a DISPOSABLE volume, never a live session.
set -eu
image="${1:-wbot-combined:test}"
name="wbot-combined-smoke-$$"
volume="$name-volume"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker volume create "$volume" >/dev/null
# All these secrets are disposable fixtures. No outbound network or WA pairing.
docker run -d --name "$name" --network none -v "$volume:/data/auth" \
  -e WEB_CONNECT_ENABLED=false -e WEB_DRY_RUN=true \
  -e WEB_GATEWAY_TOKEN=shared-test-token-0000000000000000000000 \
  -e COMBINED_BYON_ENABLED=true -e BYON_CONNECT_ENABLED=false -e BYON_DRY_RUN=true \
  -e BYON_GATEWAY_TOKEN=byon-test-token-000000000000000000000000 \
  -e BYON_VAULT_MASTER_KEY=1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef \
  "$image" >/dev/null
docker exec "$name" node --input-type=module -e '
import assert from "node:assert/strict";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const check=async(port,token)=>{
  const url="http://127.0.0.1:"+port+"/status";
  for(let i=0;i<30;i++){
    try{
      const res=await fetch(url,{headers:{authorization:"Bearer "+token}});
      assert.equal(res.status,200);
      assert.equal((await fetch(url)).status,401);
      return await res.json();
    }catch(e){if(i===29)throw e;await wait(1000);}
  }
};
const web=await check(9029,"shared-test-token-0000000000000000000000");
assert.equal(web.phase,"pairing_disabled");
assert.equal(web.dryRun,true);
const byon=await check(9039,"byon-test-token-000000000000000000000000");
assert.equal(byon.authMode,"railway");
assert.equal(byon.combinedMode,true);
assert.equal(byon.connectEnabled,false);
assert.equal(byon.sessions,0);
assert.equal(byon.dryRun,true);
assert.equal((await fetch("http://127.0.0.1:9039/status",{headers:{authorization:"Bearer shared-test-token-0000000000000000000000"}})).status,401);
assert.equal((await fetch("http://127.0.0.1:9029/status",{headers:{authorization:"Bearer byon-test-token-000000000000000000000000"}})).status,401);
console.log("Both private status endpoints and token isolation passed");
'
docker exec "$name" gosu node sh -c 'umask 077; printf fixture > /data/auth/smoke-fixture; test ! -r /data/auth/.byon-vault'
docker exec "$name" gosu byon sh -c 'test ! -r /data/auth/smoke-fixture && test ! -r /data/auth && test -w /data/auth/.byon-vault'
echo "Distinct child filesystem permissions passed"

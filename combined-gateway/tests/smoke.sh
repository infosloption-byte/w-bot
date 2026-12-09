#!/bin/sh
# Run against a freshly built image with a DISPOSABLE volume, never a live session.
set -eu
# Git Bash/MSYS must not rewrite Linux container paths for docker.exe.
export MSYS_NO_PATHCONV=1
export MSYS2_ARG_CONV_EXCL="*"
image="${1:-wbot-combined:test}"
name="wbot-combined-smoke-$$"
volume="$name-volume"
cleanup() {
  result=$?
  trap - EXIT
  if [ "$result" -ne 0 ]; then
    echo "Combined smoke test failed; disposable container diagnostics:" >&2
    docker inspect --format 'State={{json .State}} Mounts={{json .Mounts}}' "$name" >&2 || true
    docker logs --tail 80 "$name" >&2 || true
  fi
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
  exit "$result"
}
trap cleanup EXIT
docker volume create "$volume" >/dev/null
# Reproduce the empty recovery directory found on Railway ext4 volumes.
docker run --rm --network none --mount "type=volume,source=$volume,target=/data/auth" --entrypoint sh "$image" -c 'mkdir -m 0700 /data/auth/lost+found'
# All these secrets are disposable fixtures. No outbound network or WA pairing.
docker run -d --name "$name" --network none --mount "type=volume,source=$volume,target=/data/auth" \
  -e WEB_CONNECT_ENABLED=false -e WEB_DRY_RUN=true \
  -e WEB_GATEWAY_TOKEN=shared-test-token-0000000000000000000000 \
  -e COMBINED_BYON_ENABLED=true -e BYON_CONNECT_ENABLED=false -e BYON_DRY_RUN=true \
  -e BYON_GATEWAY_TOKEN=byon-test-token-000000000000000000000000 \
  -e BYON_VAULT_MASTER_KEY=1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef \
  "$image" >/dev/null
mount_target=$(docker inspect --format '{{range .Mounts}}{{.Destination}}{{end}}' "$name")
[ "$mount_target" = "/data/auth" ] || { echo "Unexpected test volume mount: $mount_target" >&2; exit 1; }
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
docker exec "$name" gosu byon sh -c 'test ! -r /data/auth/smoke-fixture && test ! -r /data/auth && test ! -r /data/auth/lost+found && test -w /data/auth/.byon-vault'
echo "Distinct child filesystem permissions passed"
echo "Private empty lost+found compatibility passed"

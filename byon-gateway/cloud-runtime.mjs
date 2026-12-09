import { randomBytes, timingSafeEqual } from "node:crypto";
import { lstat, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";

function flag(env, key, fallback) {
  const value = env[key];
  if (value === undefined) return fallback;
  if (value !== "true" && value !== "false") throw Error("Invalid " + key);
  return value === "true";
}
export function byonRuntime(env = process.env) {
  const cloud = flag(env, "BYON_CLOUD_MODE", false);
  const mode = env.BYON_AUTH_MODE || "legacy";
  const host = env.BYON_BIND_HOST || (cloud ? "::" : "0.0.0.0");
  const versionSource = env.BYON_VERSION_SOURCE || (cloud ? "live" : "bundled");
  if (!["0.0.0.0", "::"].includes(host)) throw Error("Invalid BYON_BIND_HOST");
  if (!["live","bundled"].includes(versionSource)) throw Error("Invalid BYON_VERSION_SOURCE");
  const combined = flag(env,"BYON_COMBINED_MODE",false);
  if (combined && (!cloud || mode !== "railway")) throw Error("Combined BYON requires Railway encryption");
  if (cloud && (!["kms","railway"].includes(mode) || (env.BYON_VAULT_DIR || "/data/vault") !== (combined ? "/data/auth/.byon-vault" : "/data/vault") ||
      (env.BYON_AUTH_DIR || "/data/auth") !== "/data/auth")) throw Error("Cloud BYON requires the encrypted vault mount");
  return {cloud,host,versionSource,connectEnabled:flag(env,"BYON_CONNECT_ENABLED",!cloud),
    dryRun:flag(env,"BYON_DRY_RUN",cloud)};
}
export function validateVaultMount(mounts, {combined, vaultRoot, authRoot}) {
  if (combined) {
    if (authRoot !== "/data/auth" || vaultRoot !== "/data/auth/.byon-vault" ||
        !mounts.has(authRoot) || mounts.has(vaultRoot))
      throw Error("Combined encrypted vault requires the existing auth volume");
  } else if (!mounts.has(vaultRoot) || mounts.has(authRoot)) {
    throw Error("Encrypted vault volume missing or legacy auth volume still mounted");
  }
}
export async function verifyVaultStorage(root) {
  const st=await lstat(root);
  if (!st.isDirectory() || st.isSymbolicLink() || (st.mode & 0o077)) throw Error("Vault mount must be private");
  const probe=await mkdtemp(join(root,".wbot-write-"));
  try { await writeFile(join(probe,"probe"),"ok",{mode:0o600,flag:"wx"}); }
  finally { await rm(probe,{recursive:true,force:true}); }
}
export async function verifyKeyAccess(provider) {
  // A disposable opaque context; no customer credentials or records are written.
  const id="c"+randomBytes(12).toString("hex");
  let generated, unwrapped;
  try {
    generated=await provider.generate(id);
    unwrapped=await provider.unwrap(id,generated.wrapped);
    if (generated.plaintext.length!==32 || unwrapped.length!==32 ||
      !timingSafeEqual(generated.plaintext,unwrapped)) throw Error("Vault key preflight mismatch");
  } finally {
    generated?.plaintext.fill(0);
    unwrapped?.fill(0);
  }
}

/** The combined cloud pilot only links explicitly approved connection records. */
export function pilotConnectionScope(env=process.env) {
  const combined=flag(env,"BYON_COMBINED_MODE",false);
  const enabled=flag(env,"BYON_CONNECT_ENABLED",false);
  const raw=env.BYON_PILOT_CONNECTION_IDS ?? "";
  const ids=raw ? raw.split(",").map(id=>id.trim()) : [];
  if (ids.some(id=>!/^c[a-z0-9]{18,35}$/.test(id)) || new Set(ids).size!==ids.length || ids.length>2)
    throw Error("Invalid BYON_PILOT_CONNECTION_IDS");
  if (combined && enabled && !ids.length)
    throw Error("Combined BYON pairing requires explicit pilot connection IDs");
  return {allows:id=>!combined || ids.includes(id), count:ids.length};
}

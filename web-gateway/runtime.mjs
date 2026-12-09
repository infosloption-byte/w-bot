import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

function flag(env, name, fallback) {
  const value = env[name];
  if (value === undefined) return fallback;
  if (value !== "true" && value !== "false") throw new Error(name + " must be true or false");
  return value === "true";
}

export function gatewayRuntime(env = process.env) {
  const host = env.WEB_BIND_HOST || "0.0.0.0";
  if (!["0.0.0.0", "::"].includes(host)) throw new Error("Invalid WEB_BIND_HOST");
  return {
    connectEnabled: flag(env, "WEB_CONNECT_ENABLED", true),
    dryRun: flag(env, "WEB_DRY_RUN", false),
    host
  };
}

export async function verifyAuthDirectory(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const probe = await mkdtemp(join(directory, ".wbot-write-"));
  try {
    await writeFile(join(probe, "probe"), "ok", { mode: 0o600, flag: "wx" });
  } finally {
    await rm(probe, { recursive: true, force: true });
  }
}

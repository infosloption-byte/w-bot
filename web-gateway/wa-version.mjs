// Fetch the public client-version metadata, not credentials or user content.
const endpoint = "https://web.whatsapp.com/sw.js";
const maxBytes = 2 * 1024 * 1024;

export function versionSource(env = process.env) {
  const mode = env.WEB_VERSION_SOURCE ?? "bundled";
  if (mode !== "bundled" && mode !== "live") throw new Error("Invalid WEB_VERSION_SOURCE");
  return mode;
}

export function parseWebVersion(script) {
  const matches = [...script.matchAll(/"client_revision"\s*:\s*(\d+)\b/g)];
  const revisions = new Set(matches.map(match => Number(match[1])));
  if (revisions.size !== 1) throw new Error("Missing or ambiguous WhatsApp client revision");
  const revision = [...revisions][0];
  if (!Number.isSafeInteger(revision) || revision < 1000000000 || revision > 2147483647) {
    throw new Error("Invalid WhatsApp client revision");
  }
  return [2, 3000, revision];
}

export async function resolveWebVersion(fetcher = fetch) {
  const response = await fetcher(endpoint, {
    signal: AbortSignal.timeout(10000),
    redirect: "error",
    headers: { "cache-control": "no-cache" }
  });
  if (!response.ok || !response.body) throw new Error("WhatsApp version metadata unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let script = "", bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("WhatsApp version metadata too large");
      script += decoder.decode(value, {stream:true});
    }
    script += decoder.decode();
    return parseWebVersion(script);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

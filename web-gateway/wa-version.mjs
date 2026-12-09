// Fetch the public client-version metadata, not credentials or user content.
const endpoint = "https://web.whatsapp.com/sw.js";
const maxBytes = 2 * 1024 * 1024;

export function versionSource(env = process.env) {
  const mode = env.WEB_VERSION_SOURCE ?? "bundled";
  if (mode !== "bundled" && mode !== "live") throw new Error("Invalid WEB_VERSION_SOURCE");
  return mode;
}

class VersionLookupError extends Error {
  constructor(code, status = null) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export function versionFailure(error) {
  if (error instanceof VersionLookupError) return { reason: error.code, httpStatus: error.status };
  return { reason: error?.name === "TimeoutError" || error?.name === "AbortError" ? "TIMEOUT" : "NETWORK_OR_REDIRECT", httpStatus: null };
}

export function parseWebVersion(script) {
  const matches = [...script.matchAll(/\\?"client_revision\\?"\s*:\s*(\d+)\b/g)];
  const revisions = new Set(matches.map(match => Number(match[1])));
  if (revisions.size !== 1) throw new VersionLookupError(revisions.size ? "AMBIGUOUS_REVISION" : "REVISION_NOT_FOUND");
  const revision = [...revisions][0];
  if (!Number.isSafeInteger(revision) || revision < 1000000000 || revision > 2147483647) {
    throw new VersionLookupError("INVALID_REVISION");
  }
  return [2, 3000, revision];
}

export async function resolveWebVersion(fetcher = fetch) {
  const response = await fetcher(endpoint, {
    signal: AbortSignal.timeout(10000),
    redirect: "error",
    headers: { "cache-control": "no-cache" }
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new VersionLookupError(!response.ok ? "HTTP_ERROR" : "EMPTY_RESPONSE", response.status);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let script = "", bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new VersionLookupError("RESPONSE_TOO_LARGE");
      script += decoder.decode(value, {stream:true});
    }
    script += decoder.decode();
    return parseWebVersion(script);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

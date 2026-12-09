import { createHmac, timingSafeEqual } from "node:crypto";

const gateCookie = "__Host-wbot_platform_gate";
const ttl = 8 * 60 * 60;
const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const equal = (a,b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x,y);
};
const json = (status, error) => Response.json({error}, {status, headers:noStore});
const sign = (expiry, env) => createHmac("sha256", env.WBOT_PROXY_TOKEN)
  .update(expiry + ":" + env.WBOT_PLATFORM_GATE_USER + ":" + env.WBOT_PLATFORM_GATE_PASSWORD).digest("hex");
function gateValid(request, env) {
  const value = (request.headers.get("cookie") || "").split(";").map(c=>c.trim())
    .find(c=>c.startsWith(gateCookie+"="))?.slice(gateCookie.length+1);
  const [expiry, mac] = (value || "").split(".");
  const now = Math.floor(Date.now()/1000);
  return /^\d{10}$/.test(expiry) && Number(expiry)>now && Number(expiry)<=now+ttl
    && equal(mac, sign(expiry,env));
}
function basicValid(request,env) {
  return equal(request.headers.get("authorization"), "Basic "+Buffer.from(
    env.WBOT_PLATFORM_GATE_USER+":"+env.WBOT_PLATFORM_GATE_PASSWORD).toString("base64"));
}
function gateChallenge() {
  return new Response("Platform access required", {status:401,headers:{
    ...noStore,"WWW-Authenticate":'Basic realm="W-Bot Platform Access", charset="UTF-8"'
  }});
}

export async function handleCloudRequest(request, env, fetcher) {
  const url = new URL(request.url);
  const p = url.pathname;
  // Vercel static output uses directory index files; normalize only page URLs.
  const pagePaths = new Set(["/portal", "/portal/platform", "/translation", "/smart-alerts", "/pricing", "/how-it-works", "/faq", "/trust", "/contact"]);
  // Do not allow aliases that could bypass the platform access layer.
  if (/%(?:2f|5c|2e|25)/i.test(p) || p.includes("//") || p.includes("\\")) return json(404,"Not found");
  if (/^\/(?:platform(?:\.html)?(?:\/|$)|portal\/platform\.html(?:\/|$)|marketing(?:\/|$))/i.test(p))
    return json(404,"Not found");
  const api = p.startsWith("/portal/api/");
  const platformApi = p.startsWith("/portal/api/platform/");
  const platform = p === "/portal/platform" || p.startsWith("/portal/platform/");
  if (/^\/portal\/(?:api\/platform|platform)(?:\/|$)/i.test(p) && !platformApi && !platform)
    return json(404,"Not found");
  if (p === "/portal/api") return json(404,"Not found");
  if (!api && !platform) {
    if (pagePaths.has(p)) return new Response(null,{status:308,headers:{Location:p+"/"+url.search}});
    return null;
  }

  let canonical;
  try { canonical = new URL(env.WBOT_PORTAL_ORIGIN?.trim()); } catch { return json(503,"Portal not configured: check WBOT_PORTAL_ORIGIN"); }
  if (canonical.protocol !== "https:" || canonical.username || canonical.password ||
      canonical.pathname !== "/" || canonical.search || canonical.hash)
    return json(503,"Portal not configured: WBOT_PORTAL_ORIGIN must be an HTTPS origin");
  if (url.origin !== canonical.origin) return json(503,"Portal not configured: request origin does not match WBOT_PORTAL_ORIGIN");
  if (!env.WBOT_PROXY_TOKEN || env.WBOT_PROXY_TOKEN.length < 32)
    return json(503,"Portal not configured: check WBOT_PROXY_TOKEN");
  const origin = request.headers.get("origin");
  if (origin && origin !== canonical.origin) return json(403,"Cross-origin request rejected");
  if (platform || platformApi) {
    if (!env.WBOT_PLATFORM_GATE_USER || !env.WBOT_PLATFORM_GATE_PASSWORD ||
        env.WBOT_PLATFORM_GATE_PASSWORD.length < 24) return json(503,"Platform access not configured");
    if (!gateValid(request,env)) {
      if (!basicValid(request,env)) return gateChallenge();
      if (platform) {
        const expiry = String(Math.floor(Date.now()/1000)+ttl);
        return new Response(null,{status:303,headers:{...noStore,Location:url.pathname+url.search,
          "Set-Cookie":gateCookie+"="+expiry+"."+sign(expiry,env)+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+ttl}});
      }
    }
  }
  if (!api) {
    if (p === "/portal/platform") return new Response(null,{status:308,headers:{...noStore,Location:p+"/"+url.search}});
    return null;
  }

  if (!["GET","HEAD","POST","PATCH","PUT","DELETE"].includes(request.method)) return json(405,"Method not allowed");
  if (p.includes("%")) return json(404,"Not found");
  let upstream;
  try {
    upstream = new URL(env.WBOT_API_ORIGIN);
    if (upstream.protocol !== "https:" || upstream.username || upstream.password ||
        upstream.pathname !== "/" || upstream.search || upstream.hash) throw new Error();
  } catch { return json(503,"API not configured"); }

  const headers = new Headers({"x-wbot-proxy-token":env.WBOT_PROXY_TOKEN});
  for (const name of ["content-type","accept","cookie","origin","x-wbot-request"]) {
    const value=request.headers.get(name);
    if (value) headers.set(name,value);
  }
  // Never forward user-supplied proxy credentials, Authorization or forwarding headers.
  try {
    const body = ["GET","HEAD"].includes(request.method) ? undefined : await request.arrayBuffer();
    if (body && body.byteLength > 256*1024) return json(413,"Request too large");
    const res = await fetcher(new URL(p+url.search,upstream),{
      method:request.method,headers,body,redirect:"manual",signal:AbortSignal.timeout(25000)
    });
    const out = new Headers(noStore);
    for (const name of ["content-type","retry-after","content-disposition"]) {
      const value = res.headers.get(name); if(value) out.set(name,value);
    }
    for (const cookie of res.headers.getSetCookie()) out.append("set-cookie",cookie);
    if (res.status>=300 && res.status<400 && res.status!==304) return json(502,"Unexpected API redirect");
    return new Response(res.body,{status:res.status,headers:out});
  } catch { return json(502,"API unavailable"); }
}

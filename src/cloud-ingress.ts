import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Config } from "./config.js";

const publicPaths = new Set(["/healthz", "/readyz", "/webhooks/whatsapp"]);
const internalPaths = new Set([
  "/internal/web/message", "/internal/web/activate",
  "/internal/byon/message", "/internal/byon/activate",
  "/internal/byon/state", "/internal/byon/bootstrap"
]);

export function equalSecret(value: unknown, expected: string): boolean {
  if (typeof value !== "string") return false;
  const a = Buffer.from(value), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Cloud mode is opt-in; Lightsail retains its existing Nginx boundary.
// Internal routes retain their own gateway-token authentication.
export function installCloudIngress(app: FastifyInstance, cfg: Config) {
  const token = cfg.PORTAL_PROXY_TOKEN;
  if (!token) return;
  const portal = new URL(cfg.PORTAL_PUBLIC_URL!);
  app.addHook("onRequest", async (request, reply) => {
    const path = request.url.split("?")[0] ?? "";
    if (publicPaths.has(path) || internalPaths.has(path)) return;
    if (!path.startsWith("/portal/api/") || /[%\\]/.test(path) ||
        path.includes("//") || path.split("/").some(p => p === "." || p === "..") ||
        !equalSecret(request.headers["x-wbot-proxy-token"], token)) {
      return reply.code(404).send({ error: "Not found" });
    }
    if (request.headers.origin && request.headers.origin !== portal.origin) {
      return reply.code(403).send({ error: "Cross-origin request rejected" });
    }
    // The authenticated proxy checked the canonical portal origin; preserve
    // existing requireMutationHeader Host validation without trusting X-Forwarded-Host.
    request.raw.headers.host = portal.host;
  });
}

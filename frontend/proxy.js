import { next } from "@vercel/functions";
import { handleCloudRequest } from "./cloud/proxy.mjs";

export default async function proxy(request) {
  return (await handleCloudRequest(request, process.env, fetch)) ?? next();
}

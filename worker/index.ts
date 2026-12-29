import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { decodeDesign } from "../src/domain/share";
import { clientOf, digest, json, readBody, refuse, tooMany } from "./lib/web";
import { modelRequest } from "./models";
import { spend } from "./limits";
import { createShare, readShare } from "./shares";

declare const __APP_HTML__: string;
interface Env {
  DB: D1Database;
  BUCKET?: R2Bucket;
  MODEL_UPLOAD_TOKEN?: string;
  ANTHROPIC_API_KEY?: string;
}

async function share(request: Request, db: D1Database) {
  const received = await readBody(request, 20100);
  if ("refusal" in received) return received.refusal;
  const tank = (received.body as { tank?: unknown } | null)?.tank;
  if (typeof tank !== "string" || tank.length > 20000 || !decodeDesign(tank))
    return refuse("not-understood");
  const wait = await spend(db, "share", await clientOf(request));
  if (wait) return tooMany(wait);
  return json({ code: await createShare(db, tank, await digest(tank)) });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.endsWith(".glb") && env.BUCKET)
      return modelRequest(request, url.pathname, env.BUCKET, env.MODEL_UPLOAD_TOKEN);
    if (!url.pathname.startsWith("/api/")) {
      if (!["GET", "HEAD"].includes(request.method) || url.pathname.startsWith("/assets/"))
        return refuse("not-found");
      return new Response(request.method === "HEAD" ? null : __APP_HTML__, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
      });
    }
    const key = import.meta.env.VITE_CLAUDE === "true" && env.ANTHROPIC_API_KEY;
    if (request.method === "GET") {
      if (url.pathname === "/api/status") return json({ ask: Boolean(key) });
      if (url.pathname === "/api/share") {
        const code = url.searchParams.get("code") ?? "";
        if (!/^[a-z2-9]{8,32}$/.test(code)) return refuse("not-found");
        const tank = await readShare(env.DB, code);
        return tank ? json({ tank }) : refuse("not-found");
      }
    }
    if (request.method === "POST") {
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) return json({ error: "forbidden" }, 403);
      if (url.pathname === "/api/share") return share(request, env.DB);
      if (url.pathname === "/api/ask") {
        if (import.meta.env.VITE_CLAUDE === "true") {
          if (key) {
            const { ask } = await import("./ask");
            return ask(env.DB, request, key);
          }
        }
        return refuse("not-configured");
      }
    }
    return refuse("not-found");
  },
};

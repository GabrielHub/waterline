import { httpRouter } from "convex/server";
import { z } from "zod";
import type { BackendStatus } from "../src/advisor/wire";
import { decodeDesign } from "../src/domain/share";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { ask } from "./ask";
import { clientOf, cors, digest, json, readBody, refuse, tooMany } from "./lib/web";

const http = httpRouter();

http.route({
  path: "/status",
  method: "GET",
  handler: httpAction(async () => {
    const status: BackendStatus = { ask: Boolean(process.env.ANTHROPIC_API_KEY) };
    return json(status, 200, { "Cache-Control": "no-store" });
  }),
});

http.route({ path: "/ask", method: "POST", handler: ask });

const SHARE_LIMIT = 20_000;
const shareRequest = z.object({ tank: z.string().min(1).max(SHARE_LIMIT) });

/** Takes the long code of a tank and returns a short one. Only real tanks are kept. */
http.route({
  path: "/share",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const received = await readBody(request, SHARE_LIMIT + 100);
    if ("refusal" in received) return received.refusal;
    const shared = shareRequest.safeParse(received.body);
    if (!shared.success || !decodeDesign(shared.data.tank)) return refuse("not-understood");
    const wait = await ctx.runMutation(internal.limits.spend, {
      purpose: "share",
      client: await clientOf(ctx),
    });
    if (wait > 0) return tooMany(wait);
    const { tank } = shared.data;
    const code = await ctx.runMutation(internal.shares.create, {
      tank,
      digest: await digest(tank),
    });
    return json({ code });
  }),
});

/** Returns the long code behind a short one: /share?code=k3v9m2xq */
http.route({
  path: "/share",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const code = new URL(request.url).searchParams.get("code") ?? "";
    const tank = /^[a-z0-9]{8,32}$/.test(code)
      ? await ctx.runQuery(internal.shares.read, { code })
      : null;
    return tank === null ? refuse("not-found") : json({ tank });
  }),
});

/** Browsers ask first before they send JSON to another site. */
const preflight = httpAction(async () =>
  Promise.resolve(
    new Response(null, {
      status: 204,
      headers: {
        ...cors(),
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    }),
  ),
);
for (const path of ["/ask", "/share"]) http.route({ path, method: "OPTIONS", handler: preflight });

export default http;

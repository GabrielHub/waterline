import type { ActionCtx } from "../_generated/server";

/** Any site may call the backend unless APP_ORIGIN names the one that may. */
export const cors = (): Record<string, string> => ({
  "Access-Control-Allow-Origin": process.env.APP_ORIGIN ?? "*",
  Vary: "Origin",
});

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  Response.json(body, { status, headers: { ...cors(), ...headers } });

export type Refusal = "not-configured" | "not-understood" | "too-large" | "too-many" | "not-found";

const STATUS: Record<Refusal, number> = {
  "not-configured": 503,
  "not-understood": 400,
  "too-large": 413,
  "too-many": 429,
  "not-found": 404,
};

/** The app decides what to show, so an error is a code and not a sentence. */
export const refuse = (error: Refusal, headers?: Record<string, string>): Response =>
  json({ error }, STATUS[error], headers);

export const tooMany = (seconds: number): Response =>
  refuse("too-many", { "Retry-After": String(seconds) });

/** Reads a JSON body of at most `limit` characters. */
export async function readBody(
  request: Request,
  limit: number,
): Promise<{ body: unknown } | { refusal: Response }> {
  if (Number(request.headers.get("Content-Length") ?? 0) > limit)
    return { refusal: refuse("too-large") };
  const text = await request.text();
  if (text.length > limit) return { refusal: refuse("too-large") };
  try {
    return { body: JSON.parse(text) as unknown };
  } catch {
    return { refusal: refuse("not-understood") };
  }
}

/** Leaves out letters and digits that look alike. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** A SHA-256 digest as 32 letters and digits that are easy to read out. */
export async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

/** Tells clients apart for the rate limit without keeping their addresses. */
export async function clientOf(ctx: ActionCtx): Promise<string> {
  const { ip } = await ctx.meta.getRequestMetadata();
  return ip ? digest(ip) : "unknown";
}

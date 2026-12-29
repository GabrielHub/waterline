export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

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

/** Reads a JSON body of at most `limit` bytes. */
export async function readBody(
  request: Request,
  limit: number,
): Promise<{ body: unknown } | { refusal: Response }> {
  if (Number(request.headers.get("Content-Length") ?? 0) > limit)
    return { refusal: refuse("too-large") };
  const reader = request.body?.getReader();
  if (!reader) return { refusal: refuse("not-understood") };
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      void reader.cancel();
      return { refusal: refuse("too-large") };
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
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
export function clientOf(request: Request): Promise<string> {
  return digest(request.headers.get("CF-Connecting-IP") ?? "unknown");
}

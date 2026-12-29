import type { R2Bucket } from "@cloudflare/workers-types";
import { refuse } from "./lib/web";

declare const __MODELS__: Record<string, string>;

/** The build pins the only valid bytes for each public model URL. */
export async function modelRequest(
  request: Request,
  path: string,
  bucket: R2Bucket,
  token?: string,
) {
  const key = __MODELS__[path];
  if (!key) return refuse("not-found");
  const etag = '"' + key + '"';
  const headers = {
    "Content-Type": "model/gltf-binary",
    ETag: etag,
    "Cache-Control": "public, max-age=3600",
  };

  if (request.method === "PUT") {
    if (!token || request.headers.get("X-Model-Token") !== token) return refuse("not-found");
    const size = Number(request.headers.get("Content-Length"));
    if (!size || size > 24 * 1024 * 1024) return refuse("too-large");
    // R2 checks the checksum before committing the object.
    await bucket.put(key, await request.arrayBuffer(), { sha256: key });
    return new Response(null, { status: 201, headers: { ETag: etag } });
  }
  if (request.method === "HEAD") {
    const object = await bucket.head(key);
    return object
      ? new Response(null, { headers: { ...headers, "Content-Length": String(object.size) } })
      : refuse("not-found");
  }
  if (request.method !== "GET") return refuse("not-found");
  if (request.headers.get("If-None-Match") === etag)
    return new Response(null, { status: 304, headers });
  const object = await bucket.get(key);
  return object
    ? new Response(object.body as unknown as ReadableStream, { headers })
    : refuse("not-found");
}

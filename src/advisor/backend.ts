/** Convex answers web requests on another address than the one its own client uses. */
function siteOf(cloud: string): string {
  const url = new URL(cloud);
  if (url.hostname.endsWith(".convex.cloud")) url.hostname = url.hostname.replace(/cloud$/, "site");
  // A deployment on this computer uses the next port.
  else if (url.port) url.port = String(Number(url.port) + 1);
  return url.origin;
}

/** Where the optional backend answers, or null when the app was built without one. Then nothing leaves the device. */
export function backendUrl(): string | null {
  const cloud: unknown = import.meta.env.VITE_CONVEX_URL;
  const site: unknown = import.meta.env.VITE_CONVEX_SITE_URL;
  if (typeof cloud !== "string" || !URL.canParse(cloud)) return null;
  return typeof site === "string" && URL.canParse(site) ? new URL(site).origin : siteOf(cloud);
}

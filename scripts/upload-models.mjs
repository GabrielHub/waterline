import { readFile } from "node:fs/promises";

const origin = new URL(process.argv[2]);
if (origin.protocol !== "https:" || !origin.hostname.endsWith(".chatgpt.site"))
  throw new Error("Pass the HTTPS ChatGPT Site URL.");
const dir = "site-models.local";
const entries = Object.entries(JSON.parse(await readFile(dir + "/index.json", "utf8")));
const count = entries.length;

// The publishing client supplies the temporary Sites secret over stdin.
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  console.log("Ready for model token (input hidden)");
}
let token = "";
for await (const chunk of process.stdin) {
  token += chunk;
  if (/[\r\n]/.test(token)) break;
}
if (process.stdin.isTTY) process.stdin.setRawMode(false);
token = token.trim();

let completed = 0;
let uploaded = 0;
async function next() {
  while (entries.length) {
    const [path, key] = entries.pop();
    const url = new URL(path, origin);
    if (url.origin !== origin.origin) throw new Error("Invalid path");
    const etag = '"' + key + '"';
    for (let i = 0; ; i++) {
      try {
        const head = await fetch(url, { method: "HEAD", redirect: "error", cache: "no-store" });
        if (head.ok && head.headers.get("etag") === etag) break;
        if (!token) throw new Error("Missing model " + path);
        const response = await fetch(url, {
          method: "PUT",
          redirect: "error",
          headers: { "X-Model-Token": token, "Content-Type": "application/octet-stream" },
          body: await readFile(dir + "/" + key),
        });
        if (response.status !== 201 || response.headers.get("etag") !== etag)
          throw new Error(path + " returned " + response.status);
        uploaded++;
        break;
      } catch (error) {
        if (i >= 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** i));
      }
    }
    completed++;
    if (completed % 25 === 0 || completed === count)
      console.log(completed, "of", count, "verified,", uploaded, "uploaded");
  }
}
await Promise.all(Array.from({ length: 6 }, next));

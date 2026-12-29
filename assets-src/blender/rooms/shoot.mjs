// Real-time check of a finished room: opens ../roomview.html in headless Chrome and saves one picture per view.
// node assets-src/blender/rooms/shoot.mjs <room> "<name>=<query>" ...      query as in roomview.html, for example
//   "gl-main=day=1&pos=0,.45,1.6&target=0,.28,0&fov=45"      Pictures go to assets-src/renders/<room>/.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(fileURLToPath(import.meta.url), "../../../..");
const [room, ...shots] = process.argv.slice(2);
const out = join(root, "assets-src/renders", room);
mkdirSync(out, { recursive: true });
const cache = join(process.env.LOCALAPPDATA, "npm-cache/_npx");
const pw = readdirSync(cache).map((d) => join(cache, d, "node_modules/playwright-core")).filter(existsSync).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
const { chromium } = createRequire(import.meta.url)(pw);
const mime = { ".js": "text/javascript", ".html": "text/html", ".json": "application/json", ".glb": "model/gltf-binary", ".webp": "image/webp" };
const server = createServer((q, a) => {
  const f = resolve(root, "." + decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(root) || !existsSync(f)) { a.statusCode = 404; return a.end(); }
  a.setHeader("content-type", mime[extname(f)] ?? "application/octet-stream");
  a.end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const browser = await chromium.launch({ headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => console.log("page error", e.message));
page.on("console", (m) => m.type() === "error" && console.log("console", m.text().slice(0, 300)));
for (const s of shots) {
  const i = s.indexOf("="), name = s.slice(0, i);
  await page.goto(`http://127.0.0.1:${server.address().port}/assets-src/blender/roomview.html?room=${room}&${s.slice(i + 1)}`, { waitUntil: "commit" });
  await page.waitForFunction(() => document.title === "ready", null, { timeout: 180000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, name + ".png") });
  console.log(name, JSON.stringify(await page.evaluate(() => window.info)));
}
await browser.close();
server.close();

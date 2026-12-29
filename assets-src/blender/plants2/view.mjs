// Fast real-time look at the exported plants with three.js in headless Chrome.
// node view.mjs <id,id,...> <view,view,...> [px]   views: front close macro top below lods scatter scatlod (append 0-2 for the variant)
import http from "node:http"; import { spawn } from "node:child_process"; import { createReadStream, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../.."), out = path.join(root, "assets-src/renders/plants2"); mkdirSync(out, { recursive: true });
const [ids, views, px = 800] = process.argv.slice(2);
const T = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" };
let chrome; const end = (c) => { chrome?.kill(); setTimeout(() => process.exit(c), 300); };
const srv = http.createServer((q, s) => { const u = new URL(q.url, "http://x");
  if (q.method === "POST") { const b = []; q.on("data", (d) => b.push(d)); q.on("end", () => { const d = Buffer.concat(b); if (u.pathname === "/save") { writeFileSync(path.join(out, u.searchParams.get("name") + ".png"), d); console.log("saved", u.searchParams.get("name")); } else if (u.pathname === "/log") console.log(d.toString()); s.end("ok"); if (u.pathname === "/done") end(0); }); return; }
  const f = path.join(root, decodeURIComponent(u.pathname)); if (!f.startsWith(root) || !existsSync(f)) { s.statusCode = 404; return s.end(); }
  s.setHeader("content-type", T[path.extname(f)] ?? "application/octet-stream"); createReadStream(f).pipe(s); });
srv.listen(0, "127.0.0.1", () => { const url = `http://127.0.0.1:${srv.address().port}/assets-src/blender/plants2/view.html?ids=${ids}&views=${views}&px=${px}`;
  chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--no-first-run", "--disable-extensions", "--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=d3d11", `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), "p2v-"))}`, url], { stdio: ["ignore", "ignore", process.env.VERBOSE ? "inherit" : "ignore"] }); });
setTimeout(() => { console.log("timeout"); end(1); }, (+process.env.LIMIT || 240) * 1000);

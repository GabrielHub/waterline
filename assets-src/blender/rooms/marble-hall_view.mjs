// Real-time look at a room with three.js in headless Chrome, without Blender.
// node marble-hall_view.mjs <room> <mode> <view=px,py,pz;tx,ty,tz;fov[;w;h]> ...
//   mode geo: assets-src/renders/<room>/cache/geo.glb with plain lights, shows holes from wrong windings
//   mode day | evening | glow | day+glow ...: the shipped files, albedo x lightmap plus panorama reflections
// Writes assets-src/renders/<room>/gl-<view>-<mode>.png
import http from "node:http";
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../..");
const [room, mode, ...views] = process.argv.slice(2);
const out = path.join(root, "assets-src/renders", room);
const T = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary", ".webp": "image/webp", ".json": "application/json" };
let chrome;
const end = (c) => { chrome?.kill(); setTimeout(() => process.exit(c), 300); };
const srv = http.createServer((q, s) => {
  const u = new URL(q.url, "http://x");
  if (q.method === "POST") {
    const b = [];
    q.on("data", (d) => b.push(d));
    q.on("end", () => {
      const d = Buffer.concat(b);
      if (u.pathname === "/save") { writeFileSync(path.join(out, u.searchParams.get("name") + ".png"), d); console.log("saved", u.searchParams.get("name")); }
      if (u.pathname === "/log") console.log(d.toString());
      s.end("ok");
      if (u.pathname === "/done") end(0);
    });
    return;
  }
  const f = path.join(root, decodeURIComponent(u.pathname));
  if (!f.startsWith(root) || !existsSync(f)) { s.statusCode = 404; return s.end(); }
  s.setHeader("content-type", T[path.extname(f)] ?? "application/octet-stream");
  createReadStream(f).pipe(s);
});
srv.listen(0, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${srv.address().port}/assets-src/blender/rooms/marble-hall_view.html?${new URLSearchParams({ room, mode, views: views.join("|") })}`;
  chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--no-first-run", "--disable-extensions", "--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=d3d11",
    `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), "mhv-"))}`, url], { stdio: "ignore" });
});
setTimeout(() => { console.log("timeout"); end(1); }, 180_000);

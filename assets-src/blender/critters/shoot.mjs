// Real-time look-dev: renders shipped critter GLBs with three.js in headless Chrome, the way the app sees them.
// node assets-src/blender/critters/shoot.mjs <id,id,...> [views=side,front,macro,top] [width=1000] [height=700]
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, existsSync, statSync, mkdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
const root = resolve(fileURLToPath(import.meta.url), "../../../.."), out = join(root, "assets-src/renders/critters");
const [ids, views = "side,front,macro,top", W = "1000", H = "700"] = process.argv.slice(2);
const cache = join(process.env.LOCALAPPDATA, "npm-cache/_npx");
const pw = readdirSync(cache).map((d) => join(cache, d, "node_modules/playwright-core")).filter(existsSync).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
const { chromium } = createRequire(import.meta.url)(pw);
const page_ = `<!doctype html><body style="margin:0;background:#000"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as T from "three"; import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(${W}, ${H}); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.AgXToneMapping; r.toneMappingExposure = 1.15; document.body.append(r.domElement);
const env = new T.Scene(); env.background = new T.Color(0.10, 0.15, 0.16); const box = (x, y, z, sx, sy, sz, c, i) => { const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); env.add(m); };
box(0, 6, 0, 6, .1, 2.4, "#fff6e8", 16); box(0, -4, 0, 20, .1, 20, "#5b4a35", .55); box(-8, 1, 3, .1, 5, 6, "#9fc6cf", .8); box(8, 1, -3, .1, 5, 6, "#8fb3a0", .6); box(0, 1, 8, 9, 4, .1, "#cfe0e4", .7);
const pm = new T.PMREMGenerator(r).fromScene(env, 0.02).texture;
const s = new T.Scene(); s.environment = pm; s.environmentIntensity = 0.8; s.background = new T.Color("#16211f"); s.fog = new T.Fog("#16211f", 3, 9);
const sun = new T.DirectionalLight("#fff3e0", 3.0); sun.position.set(.6, 3, 1.1); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.002; sun.shadow.radius = 5; s.add(sun);
const cv = document.createElement("canvas"); cv.width = cv.height = 1024; const g = cv.getContext("2d"); g.fillStyle = "#43382a"; g.fillRect(0, 0, 1024, 1024); let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 26000; i++) { const l = 24 + rnd() * 62; g.fillStyle = "rgb(" + l * 1.05 + "," + l * .9 + "," + l * .7 + ")"; g.beginPath(); g.arc(rnd() * 1024, rnd() * 1024, 2 + rnd() * 3.4, 0, 7); g.fill(); }
const tx = new T.CanvasTexture(cv); tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.repeat.set(9, 9); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 16; const fl = new T.Mesh(new T.PlaneGeometry(16, 16), new T.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 2, roughness: .95 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; s.add(fl);
const cam = new T.PerspectiveCamera(32, ${W} / ${H}, .01, 50); let cur;
const V = { side: [[.25, .28, 1], [.05, .14, 0], 1.95], front: [[1, .35, .55], [.12, .12, 0], 1.75], top: [[.12, 1, .35], [.05, .05, 0], 2.1], rear: [[-1, .5, .8], [-.05, .1, 0], 1.8], macro: [[.62, .3, 1], [.3, .13, 0], .85], left: [[.3, .35, -1], [.05, .15, 0], 1.9], low: [[.6, .05, 1], [0, .1, 0], 1.9], face: [[1, .22, .12], [.36, .1, 0], .85], tail: [[-.7, .55, 1], [-.36, .1, 0], .8], back: [[-.3, .9, .8], [0, .12, 0], 1.1] };
window.load = async (id) => { if (cur) s.remove(cur); cur = (await new GLTFLoader().loadAsync("/public/assets/critters/" + id + ".glb")).scene; let n = 0;
  cur.traverse((o) => { if (!o.isMesh) return; n += o.geometry.index.count / 3; o.castShadow = o.receiveShadow = true; const m = o.material; m.vertexColors = false; for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 16; if (m.name.startsWith("fins")) { m.side = T.DoubleSide; m.alphaTest = .02; m.depthWrite = false; } m.needsUpdate = true; }); s.add(cur); return n; };
window.shot = (v) => { const [d, a, k] = V[v]; const at = new T.Vector3(...a); cam.position.copy(new T.Vector3(...d).normalize().multiplyScalar(k).add(at)); cam.lookAt(at); r.render(s, cam); r.render(s, cam); };
window.ready = true;
</script>`;
const mime = { ".js": "text/javascript", ".glb": "model/gltf-binary" };
const srv = createServer((q, a) => { const p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") { a.setHeader("content-type", "text/html"); return a.end(page_); } const f = resolve(root, "." + p); if (!f.startsWith(root) || !existsSync(f)) { a.statusCode = 404; return a.end(); } a.setHeader("content-type", mime[extname(f)] ?? "application/octet-stream"); a.end(readFileSync(f)); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const b = await chromium.launch({ headless: true, executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: +W, height: +H } }); p.on("pageerror", (e) => console.log("page error", e.message)); p.setDefaultTimeout(300000);
await p.goto(`http://127.0.0.1:${srv.address().port}/`, { waitUntil: "commit", timeout: 300000 }); await p.waitForFunction("window.ready"); mkdirSync(out, { recursive: true });
for (const id of ids.split(",")) {
  const tris = await p.evaluate((i) => window.load(i), id), shots = [];
  for (const v of views.split(",")) { await p.evaluate((x) => window.shot(x), v); shots.push(await p.screenshot({ type: "png" })); }
  const cols = shots.length > 1 ? 2 : 1, rows = Math.ceil(shots.length / cols);
  await sharp({ create: { width: cols * W, height: rows * H, channels: 3, background: "#000" } }).composite(shots.map((input, i) => ({ input, left: (i % cols) * W, top: Math.floor(i / cols) * H }))).jpeg({ quality: 92 }).toFile(join(out, `${id}-rt.jpg`));
  console.log(id, tris, "tris");
}
await b.close(); srv.close();

// Opens the pages of plants, animals and materials and names those whose large picture cannot be seen.
// The app has to be running. Takes about three seconds a page.
// node scripts/check-entries.mjs <address> [width=1440] [calm] [plants/duckweed animals/betta ...]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const [address, ...rest] = process.argv.slice(2);
const width = Number(rest.find((word) => /^\d+$/.test(word)) ?? 1440);
const calm = rest.includes("calm");
const named = rest.filter((word) => word.includes("/"));
const idsOf = (file, path) =>
  JSON.parse(readFileSync(new URL(`../src/data/kb/${file}.json`, import.meta.url), "utf8")).map(
    ({ id }) => `${path}/${id}`,
  );
const entries = named.length
  ? named
  : [
      ...idsOf("plants", "plants"),
      ...idsOf("materials", "materials"),
      ...idsOf("species", "animals"),
    ];

/** Share of the picture that can be seen in its place, or null where there is no picture. Runs in the page. */
function seen() {
  const stage = document.querySelector("figure.wl-drawn");
  const picture = stage?.querySelector("img");
  if (!picture) return null;
  // An engraving that is not printed yet.
  if (!picture.naturalWidth || picture.src.startsWith("data:image/svg")) return 0;
  const box = picture.getBoundingClientRect();
  const SIZE = 48;
  const alpha = (things) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const c = canvas.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.scale(SIZE / box.width, SIZE / box.height);
    for (const thing of things) {
      const { left, top, width, height } = thing.getBoundingClientRect();
      if (width) c.drawImage(thing, left - box.left, top - box.top, width, height);
    }
    return c.getImageData(0, 0, SIZE, SIZE).data.filter((_, i) => i % 4 === 3);
  };
  const shown = [...stage.querySelectorAll("img, canvas")].filter((thing) =>
    thing.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
  );
  // How much is there and not where, because a plant sways.
  const ink = (things) => alpha(things).filter((value) => value > 30).length;
  return Math.min(1, ink(shown) / Math.max(1, ink([picture])));
}

const cache = join(process.env.LOCALAPPDATA, "npm-cache/_npx");
const [playwright] = readdirSync(cache)
  .map((dir) => join(cache, dir, "node_modules/playwright-core"))
  .filter(existsSync)
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
const { chromium } = createRequire(import.meta.url)(playwright);
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await browser.newPage({
  viewport: { width, height: width < 700 ? 844 : 900 },
  reducedMotion: calm ? "reduce" : "no-preference",
});
/** The share once the canvas has had the time to take over from the picture. */
async function shareOf(entry) {
  await page.goto(`${address}/library/${entry}`);
  await page.waitForSelector("figure.wl-drawn");
  for (let tries = 0; tries < 24; tries++) {
    await page.waitForTimeout(250);
    const share = await page.evaluate(seen);
    if (share === null || share >= ENOUGH) break;
  }
  await page.waitForTimeout(900);
  return page.evaluate(seen);
}

/** One that is lost comes to about 0, or to what the gravel at its foot covers. */
const ENOUGH = 0.35;
const lost = [];
let bare = 0;
for (const entry of entries) {
  // A development server may load the page again in the middle of it.
  const share = await shareOf(entry)
    .catch(() => shareOf(entry))
    .catch(() => 0);
  if (share === null) bare++;
  else if (share < ENOUGH) {
    lost.push(entry);
    console.log(`${entry}: ${Math.round(share * 100)}% of the picture`);
  }
}
await browser.close();
console.log(`${entries.length} pages, ${bare} without a picture, ${lost.length} where it is lost`);
process.exitCode = lost.length ? 1 : 0;

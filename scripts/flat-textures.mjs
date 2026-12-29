// Writes public/assets/materials/<id>/flat.webp: every material at 512 px, for pages that show it as a plain surface.
// The 1024 px albedo.webp is six times as large and only the 3D view needs it. Run it after a change to the materials.
//   node scripts/flat-textures.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, "..", "public", "assets", "materials");
const materials = JSON.parse(readFileSync(join(root, "index.json"), "utf8"));
for (const { id } of materials) {
  const { size } = await sharp(join(root, id, "albedo.webp"))
    .resize(512, 512)
    .webp({ quality: 80, effort: 6 })
    .toFile(join(root, id, "flat.webp"));
  console.log(id, `${Math.round(size / 1000)} kB`);
}

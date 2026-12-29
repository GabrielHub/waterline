// node scripts/contact-sheet.mjs <dir> <out.jpg> [cols] [cellW] [cellH]
import sharp from "sharp";
import { readdirSync } from "node:fs";
const [dir, out, cols = 4, cw = 480, ch = 320] = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => /\.(png|webp|jpg)$/.test(f));
const C = +cols,
  W = +cw,
  H = +ch,
  rows = Math.ceil(files.length / C);
const comps = await Promise.all(
  files.map(async (f, i) => ({
    input: await sharp(`${dir}/${f}`)
      .resize(W, H, { fit: "contain", background: "#555" })
      .flatten({ background: "#555" })
      .composite([
        {
          input: Buffer.from(
            `<svg width="${W}" height="22"><text x="6" y="16" font-size="15" fill="#fff" font-family="Arial">${f}</text></svg>`,
          ),
          top: 0,
          left: 0,
        },
      ])
      .toBuffer(),
    left: (i % C) * W,
    top: Math.floor(i / C) * H,
  })),
);
await sharp({ create: { width: C * W, height: rows * H, channels: 3, background: "#222" } })
  .composite(comps)
  .jpeg({ quality: 82 })
  .toFile(out);
console.log(files.length, "images");

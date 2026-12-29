import type { Thing } from "../cutaway/things";
import type { Subject } from "../figures/engraving/builds";
import { engrave } from "../figures/engraving/press";
import { loadImage } from "../figures/loadImage";
import { clamp } from "../figures/shapes";

/** Pictures of animals, made ready once at the size they are shown and then drawn many times a second. */

export interface Look {
  /** Address of the cut-out, or null for an engraving. */
  photo: string | null;
  species: Subject;
}

export interface Portrait {
  picture: HTMLCanvasElement;
  /** Length of the animal itself in canvas px. The picture has a small margin around it. */
  width: number;
}

/** Halves a picture until it is near the size wanted: one big step down would drop scales and fin rays. */
function reduce(image: HTMLImageElement, width: number): CanvasImageSource {
  let source: CanvasImageSource = image;
  let w = image.naturalWidth;
  let h = image.naturalHeight;
  while (w > width * 2.2) {
    w = Math.max(1, Math.round(w / 2));
    h = Math.max(1, Math.round(h / 2));
    const half = document.createElement("canvas");
    half.width = w;
    half.height = h;
    const c = half.getContext("2d");
    if (!c) return image;
    c.imageSmoothingQuality = "high";
    c.drawImage(source, 0, 0, w, h);
    source = half;
  }
  return source;
}

/** A blank sheet in the size of the animal with its margin. */
function sheet(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  if (c) c.imageSmoothingQuality = "high";
  return { canvas, c };
}

/** The animal at the size it is shown, in the pixels of the screen, with `margin` of them free around it. */
export async function makePortrait(
  look: Look,
  widthPx: number,
  heightPx: number,
  scale: number,
  margin = 1,
): Promise<Portrait | null> {
  const width = Math.max(2, Math.round(widthPx * scale));
  const height = Math.max(2, Math.round(heightPx * scale));
  const photo =
    (look.photo && (await loadImage(look.photo).catch(() => null))) ||
    (await engrave(look.species, width)
      .then(loadImage)
      .catch(() => null));
  const { canvas, c } = sheet(width + margin * 2, height + margin * 2);
  if (!c || !photo) return null;
  c.translate(margin, margin);
  c.drawImage(reduce(photo, width), 0, 0, width, height);
  return { picture: canvas, width };
}

const OUTLINE_STEPS = 12;

/** Only the line around an animal, `line` px of the screen wide. It is painted like the animal, over it. */
export function makeOutline({ picture, width }: Portrait, colour: string, line: number): Portrait {
  const shape = sheet(picture.width, picture.height);
  const ring = sheet(picture.width, picture.height);
  if (!shape.c || !ring.c) return { picture, width };
  // Three times over itself, so that translucent fins count as part of the shape.
  for (let i = 0; i < 3; i++) shape.c.drawImage(picture, 0, 0);
  shape.c.globalCompositeOperation = "source-in";
  shape.c.fillStyle = colour;
  shape.c.fillRect(0, 0, picture.width, picture.height);
  for (let i = 0; i < OUTLINE_STEPS; i++) {
    const angle = (i / OUTLINE_STEPS) * Math.PI * 2;
    ring.c.drawImage(shape.canvas, Math.cos(angle) * line, Math.sin(angle) * line);
  }
  ring.c.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 3; i++) ring.c.drawImage(picture, 0, 0);
  return { picture: ring.canvas, width };
}

export interface Pose {
  x: number;
  y: number;
  /** Shown length in the unit of the context. */
  length: number;
  /** -1 faces left as the pictures do, 1 right. */
  face: number;
  roll: number;
  beat: number;
  /** How much the body bends, 0 for shells. */
  bend: number;
}

/**
 * Draws a swimming animal. The body bends towards and away from us, so seen from the side its slices get narrower
 * and wider, most at the tail. No drawing of each stroke is needed, and it holds for every fish.
 */
export function paintAnimal(c: CanvasRenderingContext2D, portrait: Portrait, pose: Pose): void {
  const { picture } = portrait;
  const unit = pose.length / portrait.width;
  const height = picture.height * unit;
  const full = picture.width * unit;
  const face = Math.abs(pose.face) < 0.12 ? 0.12 * (pose.face < 0 ? -1 : 1) : pose.face;
  c.save();
  c.translate(pose.x, pose.y);
  c.rotate(pose.roll * Math.sign(face));
  c.scale(-face, 1);
  const slices = pose.bend === 0 ? 1 : full < 30 ? 5 : full < 90 ? 9 : full < 260 ? 16 : 40;
  if (slices === 1) c.drawImage(picture, -full / 2, -height / 2, full, height);
  else {
    const each = picture.width / slices;
    let x = -full / 2;
    for (let i = 0; i < slices; i++) {
      const along = i / (slices - 1);
      const angle = Math.sin(pose.beat - along * 3.4) * (0.1 + 0.9 * along * along) * pose.bend;
      const wide = (full / slices) * Math.cos(angle);
      const tall = height * (1 + Math.sin(angle) * 0.05);
      const from = Math.min(i * each, picture.width - each);
      // A little overlap hides the seams.
      const extra = i === slices - 1 ? 0 : 0.6;
      c.drawImage(
        picture,
        from,
        0,
        Math.min(each + extra / unit, picture.width - from),
        picture.height,
        x,
        -tall / 2,
        wide + extra,
        tall,
      );
      x += wide;
    }
  }
  c.restore();
}

export interface Prop {
  picture: HTMLCanvasElement;
}

/** How far down from its top a thing catches the lamp, and how far up its foot stands in its own shade. */
const LIT_CM = 14;
const SHADE_CM = 4;

/** The picture of a plant, stone or device at the size it is shown, in the light of the lamp above the tank. */
export async function makeProp(
  thing: Pick<Thing, "url" | "cut" | "width" | "height" | "y" | "wet" | "veil" | "shade">,
  pxPerCm: number,
  scale: number,
): Promise<Prop | null> {
  const photo = await loadImage(thing.url).catch(() => null);
  if (!photo) return null;
  const canvas = document.createElement("canvas");
  const w = (canvas.width = Math.max(2, Math.round(thing.width * pxPerCm * scale)));
  const h = (canvas.height = Math.max(2, Math.round(thing.height * pxPerCm * scale)));
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.imageSmoothingQuality = "high";
  if (thing.cut) {
    c.beginPath();
    for (const [x, y] of thing.cut) c.lineTo(x * w, y * h);
    c.clip();
  }
  c.drawImage(reduce(photo, w), 0, 0, w, h);
  c.globalCompositeOperation = "source-atop";
  // Water swallows light on the way, so what stands farther back is darker and takes on its colour.
  const line = Math.max(0, h * (1 - thing.wet));
  c.fillStyle = `rgb(20 60 66 / ${thing.veil})`;
  c.fillRect(0, line, w, h - line);
  // The lamp hangs above: less of its light gets down with every hand's breadth, and least to where things stand.
  const shade = (from: number, to: number, most: number) => {
    const dark = c.createLinearGradient(0, from, 0, to);
    dark.addColorStop(0, "rgb(3 24 27 / 0)");
    dark.addColorStop(1, `rgb(3 24 27 / ${most})`);
    c.fillStyle = dark;
    c.fillRect(0, line, w, h - line);
  };
  const px = pxPerCm * scale;
  shade(line, line + LIT_CM * px, 0.26);
  if (thing.shade) {
    const ground = h - (thing.shade.y - thing.y) * px;
    shade(ground - Math.min(h * 0.4, SHADE_CM * px), ground, 0.5);
  }
  return { picture: canvas };
}

/** A soft round spot of dark, for every shadow on the bed. */
let spot: HTMLCanvasElement | null = null;
function softSpot(): HTMLCanvasElement {
  if (spot) return spot;
  const { canvas, c } = sheet(64, 64);
  const dark = c?.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (c && dark) {
    for (const [at, alpha] of [
      [0, 0.62],
      [0.45, 0.46],
      [0.75, 0.16],
      [1, 0],
    ])
      dark.addColorStop(at, `rgb(4 18 20 / ${alpha})`);
    c.fillStyle = dark;
    c.fillRect(0, 0, 64, 64);
  }
  return (spot = canvas);
}

/** What belongs behind a thing: its shadow on the bed, and the cable that leads up to the rim. */
export function paintBehind(
  c: CanvasRenderingContext2D,
  { x, shade, cord }: Thing,
  pxPerCm: number,
): void {
  if (shade) {
    const w = (shade.width * 1.15 + 1.5) * pxPerCm;
    const h = clamp(shade.width * 0.1, 0.7, 2.4) * pxPerCm;
    c.drawImage(softSpot(), x * pxPerCm - w / 2, -shade.y * pxPerCm - h / 2, w, h);
  }
  if (!cord) return;
  const [from, top, across] = [-cord.y * pxPerCm, -cord.top * pxPerCm, cord.x * pxPerCm];
  c.beginPath();
  c.moveTo(across, from);
  c.bezierCurveTo(
    across,
    from + (top - from) * 0.45,
    across + pxPerCm,
    top - (top - from) * 0.4,
    across + pxPerCm,
    top,
  );
  c.lineWidth = Math.max(1, 0.45 * pxPerCm);
  c.strokeStyle = cord.air ? "rgb(196 226 216 / 0.4)" : "rgb(9 24 27 / 0.9)";
  c.stroke();
}

/** Draws it standing at its foot. A plant is cut into rows that give way more the higher they are. */
export function paintProp(
  c: CanvasRenderingContext2D,
  { picture }: Prop,
  thing: Thing,
  pxPerCm: number,
  time: number,
): void {
  const w = thing.width * pxPerCm;
  const h = thing.height * pxPerCm;
  c.save();
  c.translate(thing.x * pxPerCm, -thing.y * pxPerCm);
  if (thing.lean) c.rotate(thing.lean);
  if (thing.mirrored) c.scale(-1, 1);
  c.translate((0.5 - thing.root) * w, 0);
  const reach = thing.sway * h;
  if (reach < 0.4 || time === 0) c.drawImage(picture, -w / 2, -h, w, h);
  else {
    const rows = Math.max(5, Math.min(26, Math.round(h / 9)));
    const each = picture.height / rows;
    const tall = h / rows;
    for (let i = 0; i < rows; i++) {
      const up = thing.hangs ? i / rows : 1 - i / rows;
      const bend =
        Math.sin(time * 0.62 + thing.x * 0.05 - up * 1.1) +
        Math.sin(time * 1.13 + thing.x * 0.17 - up * 1.9) * 0.45;
      const from = i * each;
      c.drawImage(
        picture,
        0,
        from,
        picture.width,
        Math.min(each + 1, picture.height - from),
        -w / 2 + bend * reach * up * up,
        -h + i * tall,
        w,
        Math.min(tall + tall / each, h - i * tall),
      );
    }
  }
  c.restore();
}

import type { PlacedItem, TankDesign } from "../../domain/types";
import type { AssetEntry, AssetFolder } from "../figures/assetIndex";
import { clamp, lerp, random } from "../figures/shapes";
import devices from "./devices.json";
import { bedHeight } from "./layout";

/** Plants, stones, wood, ornaments and equipment of a design as seen from the front, at true size. Centimetres. */

export const FOLDER = {
  plant: "plants",
  hardscape: "hardscape",
  decor: "decor",
  equipment: "equipment",
} as const satisfies Record<PlacedItem["kind"], AssetFolder>;

export type ThingIndex = Record<
  (typeof FOLDER)[PlacedItem["kind"]],
  ReadonlyMap<string, AssetEntry>
>;

type Point = readonly [number, number];

export interface Thing {
  id: string;
  url: string;
  /** Outline of what is shown of the picture, as shares of it: it ends where the ground begins. Null for all of it. */
  cut: readonly Point[] | null;
  /** Middle of the foot. y is height above the floor. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Where the middle of the foot is in the picture, as a share of its width. */
  root: number;
  /** Turned round, so its picture is mirrored. */
  mirrored: boolean;
  /** Leaning, in radians, clockwise. */
  lean: number;
  /** 0 at the back wall, 1 at the front glass. */
  near: number;
  /** How far its top moves with the water, as a share of its height. 0 for stone. */
  sway: number;
  /** Hangs from the surface, so it is the foot that moves. */
  hangs: boolean;
  /** The shadow on the bed under it: height of the ground there, and its width. */
  shade: { y: number; width: number } | null;
  /** Height of the water line above its foot, as a share of its height. */
  wet: number;
  /** How much of the colour of the water lies over it, 0 to 1. */
  veil: number;
  /** The cable or hose that runs up from here and over the rim. */
  cord: { x: number; y: number; top: number; air: boolean } | null;
}

/** Plants of which the leaves lie on the water. */
const FLOATING = /frogbit|duckweed|salvinia|floater|lettuce/;
/** Low plants stand stiff. */
const SWAY: Partial<Record<string, number>> = { carpet: 0.01, moss: 0.008, epiphyte: 0.018 };
/** Creeps over stone and wood instead of rooting in the bed. */
const CREEPS = /^(epiphyte|moss)$/;
/** Share of the height that goes into the ground: feet of stone, the flat underside of a mat, roots. */
const SUNK: Partial<Record<string, number>> = { carpet: 0.1, moss: 0.12, epiphyte: 0.13 };
/** Leaves are thin at their ends, so this much of a plant may go past the glass. */
const LOOSE = 0.05;

/** At the back wall, and at the front glass. What a keeper has to find is easier to see than what grows there. */
const veilOf = (near: number, back: number) => back * (1 - near);

/** Equipment that hangs above the tank and is not in the picture. */
const ABOVE = /^(rim-rest|suspended)$/;
/** Left, foot, width and height of a picture in cm, from the origin of the model. */
type Box = readonly number[];
interface Device {
  front: Box;
  side: Box;
  cord?: readonly number[];
  /** How far it stands above the rim that it hangs on. */
  over?: number;
}
/** Seen straight on and to scale: assets-src/blender/equipment/section.py. */
const DEVICES: Readonly<Record<string, Device>> = devices;
const PICTURES = import.meta.glob<string>("./devices/*.webp", {
  query: "?url&no-inline",
  import: "default",
  eager: true,
});
const AIR = /^(air|sponge)/;

/**
 * Outline of a picture that ends where the ground begins. `lowAt` gives how much of it is hidden there in cm, for a
 * distance from its middle, 0 to 1, and a share of its width.
 */
function groundLine(grains: number, lowAt: (side: number, share: number) => number): Point[] {
  return Array.from({ length: grains + 1 }, (_, i) => {
    const share = 1 - i / grains;
    return [share, lowAt(Math.abs(share * 2 - 1), share)];
  });
}

/** A stone or ornament that others can stand on, in front of or behind. */
interface Host {
  thing: Thing;
  /** Half of its depth and its front edge as shares of the width of the tank. */
  half: number;
  crest: readonly number[];
  wood: boolean;
}

interface Perch {
  x: number;
  y: number;
  lean: number;
  near: number;
  /** Height of what is under it. */
  topAt: (x: number) => number;
  /** The lower the better it suits. */
  cost: number;
}

/**
 * The best place on top of a stone or a branch for something `wide` that was put down at `x`: near to that, not on a
 * slope, and with all of its foot on it.
 */
function perchOn({ thing, crest, wood }: Host, x: number, wide: number): Perch {
  const steps = crest.length - 1;
  const topAt = (at: number) => {
    const share = ((at - thing.x) / thing.width) * (thing.mirrored ? -1 : 1) + 0.5;
    if (share < 0 || share > 1) return thing.y;
    const low = Math.min(steps - 1, Math.floor(share * steps));
    const top = lerp(crest[low], crest[low + 1], share * steps - low) * thing.height;
    return thing.y + top - (at - thing.x) * thing.lean;
  };
  const places = crest.map((_, i): Perch => {
    const at = thing.x + (i / steps - 0.5) * thing.width;
    const [left, middle, right] = [-0.4, 0, 0.4].map((share) => topAt(at + wide * share));
    const slope = Math.atan2(left - right, wide * 0.8);
    // Wood carries it where it is thick: low down, and not where there is only a twig.
    const thin = wood ? (middle > thing.y + 1 ? ((middle - thing.y) / thing.height) * 1.5 : 9) : 0;
    return {
      x: at,
      // It holds on to a branch, and lies on a stone.
      y: wood ? middle : Math.min(middle, (left + right) / 2),
      lean: wood ? 0 : clamp(slope, -0.4, 0.4),
      near: thing.near + 0.001,
      topAt,
      cost: Math.abs(at - x) / wide + Math.abs(slope) * (wood ? 0.5 : 2) + thin,
    };
  });
  return places.reduce((best, place) => (place.cost < best.cost ? place : best));
}

/** Equipment hangs from the rim, sticks to the glass or stands by it, as in the 3D view. */
function deviceOf(
  item: PlacedItem,
  { mount, size: [wide = 0.1, tall = 0.1, deep = 0.1] = [] }: AssetEntry,
  { scene, tank }: Pick<TankDesign, "scene" | "tank">,
): Thing[] {
  const shown = DEVICES[item.asset];
  if (!shown || !mount || ABOVE.test(mount.type)) return [];
  const { lengthCm, widthCm, heightCm } = tank;
  const waterCm = heightCm - tank.waterGapCm;
  const { type, rimY = 0, waterY = 0, anchor = [0, 0, 0], wallZ = -deep / 2 } = mount;
  const [turnX, turnZ] = [Math.sin(item.rotY), Math.cos(item.rotY)];
  /** Its back is at the left or right glass. */
  const sideways = Math.abs(turnX) > Math.abs(turnZ);
  const right = (sideways ? turnX : turnZ) >= 0;
  const u = clamp((item.x * 100) / lengthCm + 0.5, 0, 1);
  const v = clamp((item.z * 100) / widthCm + 0.5, 0, 1);
  const stands = type === "substrate";
  // What closes off one end of the tank reaches up to the front glass.
  const closes = sideways && wide * item.scale * 100 > widthCm * 0.8;
  const near = closes ? 1 : sideways || stands ? v : right ? 0 : 1;
  const bed = bedHeight(scene.substrate, u, near);
  const room =
    type === "rim-hang"
      ? (heightCm - bed - 1.5) / (rimY * 100)
      : type === "surface"
        ? Infinity
        : (waterCm - bed) / (tall * 104);
  const scale = Math.min(item.scale, room);
  const cm = scale * 100;
  let x = u * lengthCm;
  if (!sideways) x = clamp(x, (wide * cm) / 2, lengthCm - (wide * cm) / 2);
  else if (!stands) x = right ? -anchor[2] * cm : lengthCm + anchor[2] * cm;
  else if (right) x = Math.max(x, -wallZ * cm);
  else x = Math.min(x, lengthCm + wallZ * cm);
  const y =
    type === "rim-hang"
      ? heightCm - rimY * cm
      : type === "surface"
        ? waterCm - waterY * cm
        : type === "suction" || type === "magnet"
          ? Math.max(bed + 0.4, heightCm - rimY * cm)
          : bed;
  const view = sideways ? "side" : "front";
  const [left, foot, width, height] = shown[view].map((length) => length * scale);
  const mirrored = sideways && !right;
  const way = mirrored ? -1 : 1;
  const [cordX, cordZ, cordY] = shown.cord ?? [];
  return [
    {
      id: item.id,
      url: PICTURES[`./devices/${item.asset}-${view}.webp`],
      cut: null,
      x: x + way * (left + width / 2),
      y: y + foot,
      width,
      height,
      root: 0.5,
      mirrored,
      lean: 0,
      near,
      sway: 0,
      hangs: false,
      shade: stands && !closes ? { y: bed, width } : null,
      wet: (waterCm - y - foot) / height,
      // What hangs outside of the back glass is seen through all of the water.
      veil: anchor[2] > 0 ? 0.5 : veilOf(near, 0.26),
      cord: shown.cord
        ? {
            x: x + way * (sideways ? cordZ : cordX) * scale,
            y: y + cordY * scale,
            top: heightCm + 0.6,
            air: AIR.test(item.asset),
          }
        : null,
    },
  ];
}

/** How far equipment reaches above the rim of the tank. */
export const overRimCm = (items: readonly PlacedItem[]): number =>
  Math.max(0, ...items.map(({ asset, scale }) => (DEVICES[asset]?.over ?? 0) * scale));

/** Back row first. Things without a picture are left out. */
export function thingsOf(design: Pick<TankDesign, "scene" | "tank">, index: ThingIndex): Thing[] {
  const { lengthCm, widthCm, heightCm, waterGapCm } = design.tank;
  const waterCm = heightCm - waterGapCm;
  const bedAt = (u: number, v: number) => bedHeight(design.scene.substrate, u, v);
  const hosts: Host[] = [];

  /** On the bed, or on the stone below it. */
  const standing = (item: PlacedItem, entry: AssetEntry): Thing[] => {
    const plant = item.kind === "plant";
    const kind = entry.kind ?? "";
    const aspect = entry.aspect ?? 1;
    const [wide = 0.1, , deep = 0.1] = entry.size ?? [];
    // Seen a little from the side, so the picture of a stone is as wide as the stone and its height follows.
    let width = (plant ? (entry.height ?? 0.2) * aspect : wide) * 100 * item.scale;
    let height = width / aspect;
    const [from, to] = (plant && entry.foot) || [0, 1];
    const root = (from + to) / 2;

    let u = clamp((item.x * 100) / lengthCm + 0.5, 0, 1);
    let v = clamp((item.z * 100) / widthCm + 0.5, 0, 1);
    // Turned round it is seen from behind. Leaves that would end at the glass trail into the tank instead.
    let mirrored = Math.cos(item.rotY) < 0;
    const over = (flip: boolean) => {
      const left = (flip ? 1 - root : root) * width;
      return Math.max(0, left - u * lengthCm, u * lengthCm + width - left - lengthCm);
    };
    if (plant && over(mirrored) > over(!mirrored) + width * 0.1) mirrored = !mirrored;
    // As in the 3D view, it stands clear of the glass, and only the ends of leaves brush it.
    const loose = plant ? width * LOOSE : 0;
    const left = (mirrored ? 1 - root : root) * width - loose;
    const right = width - left - loose * 2;
    const x =
      left + right < lengthCm
        ? clamp(u * lengthCm, left, lengthCm - right)
        : (left / (left + right)) * lengthCm;
    u = x / lengthCm;

    const hangs = plant && FLOATING.test(item.asset);
    /** An ornament that hangs on the glass or drifts on the water has nothing under it. */
    const held = plant ? undefined : entry.mount;
    /** Of the ground it covers from the middle to its front edge, as a share of the width of the tank. */
    const half = (plant ? (width * (to - from)) / 2 : deep * 50 * item.scale) / widthCm;
    const next = random(item.seed);
    let perch = null as Perch | null;
    if (plant && !hangs)
      for (const host of hosts) {
        const { thing } = host;
        const behind = thing.near - v;
        if (Math.abs(x - thing.x) > thing.width / 2 || Math.abs(behind) > host.half) continue;
        // Nothing can stand on the face of a stone. What creeps climbs on top of it, all else roots before it.
        if (CREEPS.test(kind) && Math.abs(behind) < host.half * 0.6) {
          const place = perchOn(host, x, width * (to - from));
          if (!perch || place.cost < perch.cost) perch = place;
        } else if (behind <= 0) v = Math.min(0.97, thing.near + host.half + 0.02 + next() * 0.2);
      }

    const front = plant ? v : Math.min(1, v + half);
    const bed = bedAt(u, front);
    const sunk = (SUNK[kind] ?? (plant ? 0.03 : 0.07)) * height;
    const y = hangs
      ? // Floating leaves stand a little out of the water.
        waterCm - height * 0.86
      : held
        ? Math.max(bed, waterCm - (held.waterY ?? 0) * 100 * item.scale)
        : perch
          ? perch.y - height * (kind === "moss" ? 0.34 : 0.2)
          : bed - sunk + (plant && CREEPS.test(kind) ? 0 : item.y * 100);
    const room = waterCm - y - 0.5;
    if (plant && !hangs && height > room) {
      // Leaves that reach the surface lie along it.
      height = Math.max(height * 0.45, room);
    }
    const buried = !hangs && !held && !perch && item.y < 0.01;
    const rise = buried ? clamp(bedAt(u, front - half) - bed, 0, height * 0.2) : 0;
    if (!plant) width = height * aspect;
    const grains = clamp(Math.round(width / 0.7), 6, 48);
    const lean = -item.tiltZ + (perch?.lean ?? 0);
    let cut: Point[] | null = null;
    if (buried) cut = groundLine(grains, (side) => sunk + rise * side * side + 0.25 * next());
    // On a stone it ends in a ragged edge that follows the top of it.
    else if (perch) {
      const { x: at, topAt } = perch;
      cut = groundLine(grains, (_, share) => {
        const away = ((mirrored ? 1 - share : share) - (mirrored ? 1 - root : root)) * width;
        return clamp(topAt(at + away) + away * lean - y - 0.4 - next() * 1.1, 0, height * 0.5);
      });
    }
    return [
      {
        id: item.id,
        url: `${import.meta.env.BASE_URL}assets/${FOLDER[item.kind]}/${entry.thumb ?? `${item.asset}.webp`}`,
        cut: cut && [
          [0, 0],
          [1, 0],
          ...cut.map(([share, low]): Point => [share, 1 - low / height]),
        ],
        x: perch?.x ?? x,
        y,
        width,
        height,
        root,
        mirrored,
        lean,
        near: perch?.near ?? v,
        sway: plant ? (SWAY[kind] ?? 0.032) : 0,
        hangs,
        shade: buried ? { y: y + sunk, width: width * (to - from) } : null,
        wet: 1,
        veil: veilOf(perch?.near ?? v, 0.42),
        cord: null,
      },
    ];
  };

  const things = [...design.scene.items]
    // Plants look for a place among what is already there.
    .sort((a, b) => Number(a.kind === "plant") - Number(b.kind === "plant"))
    .flatMap((item): Thing[] => {
      const entry = index[FOLDER[item.kind]].get(item.asset);
      if (!entry) return [];
      if (item.kind === "equipment") return deviceOf(item, entry, design);
      const made = standing(item, entry);
      const [, tall = 0, deep = 0] = entry.size ?? [];
      // Nothing grows on what floats or hangs over the bed.
      if (entry.crest && !entry.mount && tall * item.scale > 0.04)
        hosts.push({
          thing: made[0],
          half: (deep * 50 * item.scale) / widthCm,
          crest: entry.crest,
          wood: entry.category === "wood",
        });
      return made;
    });
  return things.sort((a, b) => a.near - b.near);
}

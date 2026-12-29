import type { Species } from "../../data/schema.ts";
import { wholeLengthCm } from "../../domain/size.ts";
import type { StockEntry } from "./types.ts";
import { clamp } from "./maths.ts";

/**
 * How an animal moves and thinks, derived once per stock entry from its knowledge base record.
 * Nothing here is keyed on a species id: body shape, group, level, activity, temperament, flags and
 * the keeper-facing notes decide everything, so new records behave sensibly without code changes.
 */

export type Style =
  /** Open-water fish that live in a school or loose shoal. */
  | "shoaler"
  /** Hangs in the water on its pectoral fins: angelfish, gouramis, bettas, puffers. */
  | "hoverer"
  /** Owns a patch of the tank and walks its bounds: most cichlids. */
  | "patroller"
  /** Goes where it likes: livebearers, goldfish, large open-water fish. */
  | "cruiser"
  /** Sifts the substrate in company: corydoras and similar catfish. */
  | "forager"
  /** Snakes through gaps and sleeps in a heap: loaches and other eel-shaped fish. */
  | "weaver"
  /** Sits on the bottom and hops: gobies, darters, idle catfish. */
  | "percher"
  /** Holds on to glass, stone and wood with its mouth: plecos, otocinclus, hillstream loaches. */
  | "clinger"
  | "shrimp"
  | "snail"
  /** Crabs and crayfish. */
  | "walker"
  | "frog"
  | "axolotl"
  | "turtle";

export interface Traits {
  style: Style;
  profile?: StockEntry["profile"];
  /** Adult body length after fitting to the tank, metres. */
  length: number;
  /** Half extents above, below and beside the body axis, as fractions of length, fins included. */
  top: number;
  belly: number;
  side: number;
  /** The model's origin is under its feet instead of on the body axis. */
  footed: boolean;

  /** Everyday swimming or walking speed, m/s. */
  cruise: number;
  /** Fastest dash, m/s. */
  burst: number;
  /** Fastest routine turn, rad/s. An escape may reach ESCAPE_TURN times this. */
  turnCap: number;
  /** Tightest turning circle at speed, in body lengths. */
  turnRadius: number;
  /** Turn rate available while hovering on the spot, rad/s. */
  pivot: number;
  /** Steepest everyday climb or dive, radians. */
  pitchLimit: number;
  /** Nose angle at rest, radians, positive is head up. */
  restPitch: number;
  /** Bank angle in a full-rate turn, radians. */
  lean: number;
  /** 0 beats its tail steadily .. 1 kicks and glides. */
  kicky: number;
  /** 0 tail only .. 1 rows with the pectoral fins. */
  sculling: number;

  /** Preferred part of the water column, 0 substrate .. 1 surface. */
  low: number;
  high: number;
  /** Spends its time touching the substrate. */
  grounded: boolean;

  /** 0 keeps to itself .. 1 a tight, polarised school. */
  cohesion: number;
  /** Comfortable distance to a neighbour, body lengths. */
  spacing: number;
  /** Share of time spent out of formation, 0..1. */
  independence: number;

  shy: number;
  nocturnal: boolean;
  /** Radius of the patch it defends, metres, 0 for none. */
  territory: number;
  /** Playful or rank-settling chases per second. */
  chase: number;
  /** Seconds between trips to the surface for air, or null. */
  breath: readonly [number, number] | null;
  grazer: boolean;
  /** Small animals keep a wary distance. */
  predator: boolean;
  /** Share of the day spent doing nothing much. */
  idle: number;
  /** -1 avoids current .. 1 seeks it. */
  currentTaste: number;
  /** Never moves from its spot (clams). */
  sessile: boolean;
  /** Walks sideways (crabs). */
  sidles: boolean;
}

export const ESCAPE_TURN = 2.2;

const PROPORTIONS: Record<
  Species["bodyShape"],
  readonly [top: number, belly: number, side: number]
> = {
  slender: [0.13, 0.11, 0.055],
  standard: [0.18, 0.16, 0.07],
  deep: [0.33, 0.31, 0.065],
  stocky: [0.19, 0.14, 0.11],
  eel: [0.07, 0.06, 0.05],
  flat: [0.08, 0.05, 0.24],
  invert: [0.12, 0.12, 0.12],
};

/** Total height, half width of animals whose origin sits under their feet, as fractions of length. */
const FOOTED: Record<
  Exclude<StockEntry["locomotion"], "fish">,
  readonly [height: number, side: number]
> = {
  shrimp: [0.24, 0.09],
  snail: [0.6, 0.32],
  crab: [0.32, 0.3],
  frog: [0.26, 0.24],
  axolotl: [0.16, 0.11],
  turtle: [0.34, 0.36],
};

/** Everyday speed in body lengths per second for activity 1..5, for a 5 cm fish. */
const CRUISE_BL = [0.3, 0.5, 0.85, 1.4, 2] as const;

const SCHOOLING_GROUPS: Partial<Record<Species["group"], number>> = {
  tetra: 0.52,
  rasbora: 0.5,
  "danio-minnow": 0.42,
  rainbowfish: 0.45,
  barb: 0.36,
  "pencilfish-hatchetfish": 0.4,
  corydoras: 0.42,
  "small-catfish": 0.3,
  loach: 0.25,
  livebearer: 0.12,
  "goldfish-koi": 0.15,
};

const HOVER_GROUPS = new Set<Species["group"]>(["angelfish-discus", "gourami", "betta", "puffer"]);

function cohesionOf(s: Species): number {
  if (s.minGroup < 3) return 0;
  let c = SCHOOLING_GROUPS[s.group] ?? 0.34;
  c += clamp((s.minGroup - 6) * 0.045, -0.1, 0.2);
  if (s.bodyShape === "slender") c += 0.08;
  if (s.bodyShape === "deep") c -= 0.08;
  if (s.activity >= 4 && s.group === "tetra") c += 0.05;
  if (s.temperament !== "peaceful") c -= 0.12;
  if (s.flags.includes("fin-nipper")) c -= 0.12;
  if (s.flags.includes("conspecific-aggression") || s.flags.includes("territorial")) c -= 0.12;
  if (s.shoal) c += s.shoal === "tight" ? 0.2 : -0.2;
  return clamp(c, 0.08, 1);
}

function styleOf(entry: StockEntry): Style {
  const { species: s, locomotion } = entry;
  if (locomotion === "crab") return "walker";
  if (locomotion !== "fish") return locomotion;
  const bottomOnly = s.levels.every((l) => l === "bottom");
  if (s.group === "pleco") return "clinger";
  // Suckermouths hold on to bare rock in the current. Members of the group that need a cave, such
  // as the freshwater sharks, swim along the floor and defend it instead.
  const suckermouth = s.activity <= 3 && !s.flags.includes("needs-cover");
  if (s.group === "algae-eater" && suckermouth) return "clinger";
  if (s.group === "loach" && s.bodyShape === "flat") return "clinger";
  if (s.group === "corydoras") return "forager";
  if (s.group === "loach") return "weaver";
  if (s.bodyShape === "eel" && s.levels.includes("bottom")) {
    // Snakeheads lie in wait; spiny eels and reedfish nose about.
    const ambusher = s.flags.includes("air-breather") && s.flags.includes("territorial");
    return ambusher ? "percher" : "weaver";
  }
  if (s.group === "small-catfish" && bottomOnly && s.minGroup >= 3) return "forager";
  const cichlid = s.group.endsWith("cichlid");
  const idler = bottomOnly && s.activity <= 2 && s.bodyShape !== "flat";
  if (s.group === "goby" || (idler && !cichlid)) return "percher";
  if (HOVER_GROUPS.has(s.group)) return "hoverer";
  const openWaterShoal =
    s.minGroup >= 6 && s.temperament === "peaceful" && !s.levels.includes("bottom");
  if (cichlid && !openWaterShoal) return "patroller";
  if (s.minGroup >= 4) return "shoaler";
  if (s.flags.includes("territorial")) return "patroller";
  if (s.look.fins === "flowing" || (s.bodyShape === "deep" && s.activity <= 2)) return "hoverer";
  return "cruiser";
}

const BANDS = { bottom: [0.02, 0.3], mid: [0.28, 0.74], top: [0.68, 0.97] } as const;

const PITCH: Record<Style, number> = {
  shoaler: 0.42,
  hoverer: 0.3,
  patroller: 0.4,
  cruiser: 0.4,
  forager: 0.5,
  weaver: 0.6,
  percher: 0.5,
  clinger: 0.5,
  shrimp: 0.5,
  snail: 0.3,
  walker: 0.3,
  frog: 0.75,
  axolotl: 0.5,
  turtle: 0.5,
};

const IDLE: Record<Style, number> = {
  shoaler: 0.2,
  hoverer: 0.6,
  patroller: 0.4,
  cruiser: 0.25,
  forager: 0.25,
  weaver: 0.45,
  percher: 0.8,
  clinger: 0.75,
  shrimp: 0.35,
  snail: 0.3,
  walker: 0.6,
  frog: 0.65,
  axolotl: 0.8,
  turtle: 0.3,
};

/** Seconds between visits to the surface. Corydoras gulp air even though few records flag it. */
function breathOf(s: Species, style: Style): readonly [number, number] | null {
  if (style === "turtle") return [40, 120];
  if (style === "frog") return [50, 170];
  if (style === "axolotl") return [150, 420];
  const breathes = s.flags.includes("air-breather");
  if (style === "snail") return breathes ? [240, 700] : null;
  if (s.group === "corydoras") return [80, 300];
  if (!breathes) return null;
  return style === "hoverer" ? [35, 130] : [90, 320];
}

function shynessOf(s: Species, style: Style, count: number): number {
  let shy = 0.42 - Math.min(0.22, s.sizeCm * 0.011);
  if (s.flags.includes("needs-cover")) shy += 0.14;
  if (s.flags.includes("wild-caught")) shy += 0.06;
  if (s.flags.includes("nocturnal")) shy += 0.12;
  if (s.flags.includes("predator")) shy -= 0.08;
  if (s.temperament !== "peaceful") shy -= 0.12;
  if (s.group === "betta" || s.group === "goldfish-koi" || s.group === "livebearer") shy -= 0.14;
  if (style === "weaver" || style === "shrimp") shy += 0.12;
  // Too few of their own kind and social fish lose their nerve.
  shy += 0.35 * clamp(1 - count / s.minGroup, 0, 1);
  return clamp(shy, 0.04, 0.95);
}

/** @param longest Largest body length that can still turn around in this tank, metres. */
export function deriveTraits(entry: StockEntry, longest: number, tankLength: number): Traits {
  const { species: s, count } = entry;
  const style = styleOf(entry);
  const length = Math.min(wholeLengthCm(s) / 100, longest);
  const footed = entry.locomotion !== "fish";
  const flagged = (f: Species["flags"][number]) => s.flags.includes(f);
  const longFins = s.look.fins === "long" || s.look.fins === "flowing" || flagged("long-fins");

  let top: number, belly: number, side: number;
  if (entry.locomotion === "fish") {
    [top, belly, side] = PROPORTIONS[s.bodyShape];
    if (s.group === "angelfish-discus" && longFins) top = belly = 0.48;
    else if (longFins) {
      top += 0.04;
      belly += 0.04;
    }
    if (style === "clinger") {
      belly = Math.min(belly, 0.09);
      if (s.bodyShape === "flat") side = 0.16;
    }
    if (style === "forager" || style === "percher") belly = Math.min(belly, 0.13);
  } else {
    const [height, half] = FOOTED[entry.locomotion];
    top = belly = height / 2;
    side = s.kind === "crayfish" ? 0.2 : half;
  }

  const activity = CRUISE_BL[s.activity - 1];
  let cruise = activity * length * Math.pow(Math.max(length, 0.015) / 0.05, -0.35);
  if (style === "hoverer") cruise *= 0.8;
  if (style === "shrimp") cruise = 0.7 * length;
  if (style === "snail") cruise = (0.05 + 0.015 * s.activity) * length;
  if (style === "walker") cruise = (s.kind === "crab" ? 0.7 : 0.4) * length;
  if (style === "frog") cruise = 0.9 * length;
  if (style === "axolotl") cruise = 0.14 * length;
  if (style === "turtle") cruise = 0.45 * length;
  cruise = Math.min(cruise, 0.17 * tankLength);

  let burst = Math.min(10 * length, 0.62 * Math.pow(length / 0.05, 0.3), 0.55 * tankLength);
  if (style === "snail") burst = cruise * 1.2;
  if (style === "walker" || style === "axolotl" || style === "turtle")
    burst = Math.min(burst, 2.5 * length);
  burst = Math.max(burst, cruise * (style === "snail" ? 1.2 : 2.4));

  // Small, flexible bodies whip round; long or boxy ones need room and time.
  let turnCap = clamp(4.6 * Math.sqrt(0.05 / length), 0.9, 7);
  if (s.bodyShape === "stocky" || s.bodyShape === "deep") turnCap *= 0.85;
  if (style === "hoverer") turnCap *= 0.75;
  if (style === "snail") turnCap = 0.35;
  if (style === "walker") turnCap = Math.min(turnCap, 1.8);
  if (style === "axolotl" || style === "turtle") turnCap = Math.min(turnCap, 1.3);
  const turnRadius = s.bodyShape === "eel" ? 0.16 : s.bodyShape === "deep" ? 0.24 : 0.3;
  const pivot = turnCap * (style === "hoverer" ? 0.4 : s.bodyShape === "eel" ? 0.35 : 0.22);

  let kicky = 0;
  if (style === "shoaler") kicky = 0.9;
  else if (style === "cruiser") kicky = s.bodyShape === "deep" || length > 0.2 ? 0.35 : 0.6;
  else if (style === "forager" || style === "percher") kicky = 0.7;
  else if (style === "patroller") kicky = 0.45;
  else if (style === "frog") kicky = 1;
  else if (style === "clinger") kicky = 0.6;
  const sculling =
    style === "hoverer" ? 0.9 : style === "patroller" ? 0.55 : style === "shoaler" ? 0.3 : 0.4;

  let low = 1;
  let high = 0;
  for (const level of s.levels) {
    low = Math.min(low, BANDS[level][0]);
    high = Math.max(high, BANDS[level][1]);
  }
  const grounded = ["forager", "weaver", "percher", "walker", "frog", "axolotl"].includes(style);

  const cohesion = cohesionOf(s);
  const quarrelsome =
    flagged("territorial") || flagged("conspecific-aggression") || s.temperament !== "peaceful";
  let territory = 0;
  if ((style === "patroller" || style === "walker") && quarrelsome) territory = 4.5 * length;
  else if (style === "hoverer" && quarrelsome) territory = 3.5 * length;
  else if (style === "percher" && quarrelsome) territory = 3 * length;
  if (territory) territory = clamp(territory, 0.1, 0.4 * tankLength);

  let chase = 0;
  if (style === "shoaler" || style === "cruiser") {
    if (s.group === "barb" || s.group === "danio-minnow") chase = 0.012;
    if (s.group === "livebearer") chase = 0.008;
    if (flagged("fin-nipper") || flagged("conspecific-aggression")) chase += 0.01;
    if (s.temperament !== "peaceful") chase += 0.006;
    if (cohesion > 0.72) chase *= 0.25;
  }

  const restPitch = s.poise === "head-up" ? 0.55 : s.poise === "head-down" ? -0.6 : 0;

  return {
    style,
    profile: entry.profile,
    length,
    top,
    belly,
    side,
    footed,
    cruise,
    burst,
    turnCap,
    turnRadius,
    pivot,
    pitchLimit: PITCH[style],
    restPitch,
    lean: s.bodyShape === "deep" ? 0.2 : s.bodyShape === "eel" ? 0.25 : 0.42,
    kicky,
    sculling,
    low,
    high,
    grounded,
    cohesion,
    spacing: clamp(1.9 - 1.05 * cohesion, 0.85, 1.9),
    independence: clamp(0.75 - cohesion, 0.02, 0.6),
    shy: shynessOf(s, style, count),
    nocturnal: flagged("nocturnal"),
    territory,
    chase,
    breath: breathOf(s, style),
    grazer: s.diet === "herbivore" || s.group === "livebearer" || s.group === "algae-eater",
    predator: flagged("predator"),
    idle: clamp(IDLE[style] + (3 - s.activity) * 0.12, 0.05, 0.92),
    currentTaste: s.flow === "high" ? 1 : s.flow === "low" ? -0.6 : 0,
    sessile: s.kind === "clam",
    sidles: s.kind === "crab",
  };
}

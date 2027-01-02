import { dayNumber, dayStart } from "./days";
import { newId } from "./defaults";
import { SHARE_WORDS } from "./share-words";
import { withKnownSubstrate } from "./substrate";
import type {
  EquipmentSpec,
  Goals,
  HomeCosts,
  Livestock,
  PlacedItem,
  Planting,
  SceneSpec,
  TankDesign,
  TankSpec,
  WaterSpec,
} from "./types";
import { WATER_VALUES } from "./water";

/*
 * A share code is a compact binary layout in URL-safe base64. Written byte by byte because JSON, even
 * compressed, is too long for a link that people paste into a message.
 *
 *   version (1 byte) | fields in the order written below | checksum (2 bytes)
 *
 * Numbers are rounded to less than a person would notice: positions to 1 mm, temperature to 0.1 degrees C, rotation
 * to within 1.5 degrees. Water tests, finished jobs, the diary and purchase dates stay on the owner's device. Nothing
 * checks that ids exist, so a code made with a newer or older knowledge base still opens and unknown animals are left to the caller.
 *
 * To change the layout, add a new version and keep reading the old one.
 *
 *   version 1   everything a tank has to have
 *   version 2   the same, then the heater's power and the home costs. Written only when one of them is set, so
 *               that other codes stay short and still open in a copy of the app that knows version 1 alone
 *   version 3   the same as version 2, then which of the water values were measured. Written only when that is known
 *   version 4   the same as version 2, then whether version 3's part follows, then which plant of the plan each plant in
 *               the scene stands for: plants share models. Written only when a plant says so
 *   version 5   the same as version 4, but each id of something owned is cut at its slash, so that both halves are
 *               words, and at the end stands the starter kit that the tank is bought as, or an empty text. Written
 *               only when there is a kit or such an id: "plants/java-fern"
 */
const VERSION = 1;
const VERSION_WITH_EXTRAS = 2;
const VERSION_WITH_MEASURED = 3;
const VERSION_WITH_PLANTS = 4;
const VERSION_WITH_PARTS = 5;

/** Positions in these lists are part of the format. Add new values at the end. */
const SHAPE: readonly TankSpec["shape"][] = ["rectangle", "cube"];
const GLASS: readonly TankSpec["glass"][] = ["standard", "low-iron", "acrylic"];
const FRAME: readonly TankSpec["frame"][] = ["rimless", "black", "brass", "oak"];
const STATUS: readonly TankDesign["status"][] = ["planning", "cycling", "running"];
const TREATMENT: readonly WaterSpec["tapTreatment"][] = [
  "chlorine",
  "chloramine",
  "none",
  "unknown",
];
/** WATER_VALUES in water.ts is part of the format too. */
const SOURCE: readonly WaterSpec["source"][] = ["measured", "estimated"];
const FILTER: readonly EquipmentSpec["filterType"][] = [
  "sponge",
  "hob",
  "internal",
  "canister",
  "matten",
  "sump",
  "none",
];
const STRENGTH: readonly EquipmentSpec["filterStrength"][] = ["standard", "heavy", "very-heavy"];
const CO2: readonly EquipmentSpec["co2"][] = ["none", "liquid", "injected"];
const LIGHT: readonly EquipmentSpec["lightLevel"][] = ["low", "medium", "high"];
const PLANTED: readonly TankDesign["plantLevel"][] = ["none", "light", "moderate", "heavy"];
const METHOD: readonly TankDesign["stockingMethod"][] = [
  "bioload",
  "inch-per-gallon",
  "cm-per-litre",
];
const EXPERIENCE: readonly Goals["experience"][] = ["new", "some", "seasoned"];
const STYLE: readonly Goals["style"][] = [
  "nature",
  "iwagumi",
  "dutch",
  "jungle",
  "biotope",
  "classical",
  "bare",
];
const ROOM: readonly Goals["room"][] = ["living", "bedroom", "office", "kids", "other"];
const TIME: readonly SceneSpec["time"][] = ["day", "evening", "night"];
const STAND: readonly SceneSpec["stand"]["style"][] = ["cabinet", "antique", "frame", "plinth"];
const LAMP: readonly SceneSpec["lamp"]["style"][] = [
  "slim",
  "wood",
  "pendant-brass",
  "pendant-black",
];
const BACKGROUND: readonly SceneSpec["background"]["type"][] = [
  "clear",
  "black",
  "white",
  "frosted",
  "blue-gradient",
  "material",
];
const KIND: readonly PlacedItem["kind"][] = ["plant", "hardscape", "decor", "equipment"];

/** Dates are stored as days since this one. */
const EPOCH_DAY = dayNumber("2000-01-01");
const TURN = Math.PI * 2;
/** Sculpted sand is stored in steps of 2.5 mm. */
const SCULPT_STEP_CM = 0.25;

const WORD_CODE = new Map(SHARE_WORDS.map((w, i) => [w, i + 1]));
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;

class Writer {
  private readonly bytes: number[] = [];

  uint(value: number): void {
    let n = Number.isFinite(value)
      ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.round(value)))
      : 0;
    while (n >= 128) {
      this.bytes.push((n % 128) + 128);
      n = Math.floor(n / 128);
    }
    this.bytes.push(n);
  }

  /** Signed, small magnitudes stay short. */
  int(value: number): void {
    const n = Number.isFinite(value) ? Math.round(value) : 0;
    this.uint(n < 0 ? -2 * n - 1 : 2 * n);
  }

  /** Several small choices in one number. */
  pack(...choices: (readonly [index: number, size: number])[]): void {
    this.uint(choices.reduce((n, [index, size]) => n * size + Math.max(0, index), 0));
  }

  /** Ids become word codes. Anything else is stored as UTF-8. */
  text(value: string): void {
    if (KEBAB.test(value)) {
      const parts = value.split("-");
      this.uint(parts.length * 2 + 1);
      for (const part of parts) {
        const code = WORD_CODE.get(part);
        if (code !== undefined) this.uint(code);
        else {
          this.uint(0);
          this.raw(part);
        }
      }
    } else {
      const utf8 = new TextEncoder().encode(value);
      this.uint(utf8.length * 2);
      this.bytes.push(...utf8);
    }
  }

  private raw(value: string): void {
    const utf8 = new TextEncoder().encode(value);
    this.uint(utf8.length);
    this.bytes.push(...utf8);
  }

  list<T>(items: readonly T[], write: (item: T) => void): void {
    this.uint(items.length);
    for (const item of items) write(item);
  }

  finish(): Uint8Array {
    return Uint8Array.from([...this.bytes, ...checksum(this.bytes)]);
  }
}

class Reader {
  private at = 0;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  private byte(): number {
    if (this.at >= this.bytes.length) throw new RangeError("Share code ends early");
    return this.bytes[this.at++];
  }

  uint(max = Number.MAX_SAFE_INTEGER): number {
    let value = 0;
    let unit = 1;
    for (;;) {
      const b = this.byte();
      value += (b % 128) * unit;
      if (value > max) throw new RangeError("Number out of range");
      if (b < 128) return value;
      unit *= 128;
    }
  }

  int(): number {
    const n = this.uint();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  }

  /** Reads what `pack` wrote, given the same sizes in the same order. */
  unpack(...sizes: number[]): number[] {
    let n = this.uint();
    const out: number[] = [];
    for (let i = sizes.length - 1; i >= 0; i--) {
      out[i] = n % sizes[i];
      n = Math.floor(n / sizes[i]);
    }
    return out;
  }

  text(maxLength = 120): string {
    const header = this.uint(maxLength * 2 + 1);
    const n = Math.floor(header / 2);
    if (header % 2 === 0) return this.raw(n);
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      const code = this.uint();
      const word = code === 0 ? this.raw(this.uint(maxLength)) : SHARE_WORDS[code - 1];
      if (word === undefined) throw new RangeError("Unknown word");
      parts.push(word);
    }
    return parts.join("-");
  }

  private raw(length: number): string {
    if (this.at + length > this.bytes.length) throw new RangeError("Share code ends early");
    const part = this.bytes.subarray(this.at, this.at + length);
    this.at += length;
    return new TextDecoder("utf-8", { fatal: true }).decode(part);
  }

  list<T>(max: number, read: () => T): T[] {
    return Array.from({ length: this.uint(max) }, read);
  }

  get done(): boolean {
    return this.at === this.bytes.length;
  }
}

/** Fletcher-16. Catches a code that lost characters on its way through a chat app. */
function checksum(bytes: ArrayLike<number>): [number, number] {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 255;
    b = (b + a) % 255;
  }
  return [a, b];
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
}

/** Picks from a list of choices, and rejects positions this version does not know. */
function pick<T>(list: readonly T[], index: number): T {
  if (index >= list.length) throw new RangeError("Unknown choice");
  return list[index];
}
const place = <T>(list: readonly T[], value: T): readonly [number, number] => [
  list.indexOf(value),
  list.length,
];

function within(value: number, low: number, high: number): number {
  if (value < low || value > high) throw new RangeError("Value out of range");
  return value;
}

function writeSculpt(w: Writer, heights: readonly number[]): void {
  w.uint(heights.length);
  let last = 0;
  let still = 0;
  const flush = (): void => {
    if (!still) return;
    w.uint(0);
    w.uint(still);
    still = 0;
  };
  for (const h of heights) {
    const step = Number.isFinite(h) ? Math.round(h / SCULPT_STEP_CM) : 0;
    if (step === last) still++;
    else {
      flush();
      // Zero marks a run of equal heights, and a real change is never zero.
      w.int(step - last);
      last = step;
    }
  }
  flush();
}

function readSculpt(r: Reader): number[] {
  const length = r.uint(4096);
  const out: number[] = [];
  let level = 0;
  while (out.length < length) {
    const change = r.int();
    const run = change === 0 ? r.uint(length - out.length) : 1;
    if (run === 0) throw new RangeError("Empty run");
    level += change;
    for (let i = 0; i < run; i++) out.push(level * SCULPT_STEP_CM);
  }
  return out;
}

function writeItems(w: Writer, items: readonly PlacedItem[]): void {
  const assets = [...new Set(items.map((i) => i.asset))];
  const position = new Map(assets.map((a, i) => [a, i]));
  w.list(assets, (a) => w.text(a));
  w.list(items, (item) => {
    const raised = Math.round(item.y * 1000) !== 0;
    const tilted = Math.round(item.tiltX * 100) !== 0 || Math.round(item.tiltZ * 100) !== 0;
    w.pack(place(KIND, item.kind), [raised ? 1 : 0, 2], [tilted ? 1 : 0, 2]);
    w.uint(position.get(item.asset) ?? 0);
    w.int(item.x * 1000);
    w.int(item.z * 1000);
    if (raised) w.int(item.y * 1000);
    // 127 steps keep the angle in one byte.
    w.uint(Math.round((((item.rotY % TURN) + TURN) % TURN) * (127 / TURN)) % 127);
    if (tilted) {
      w.int(item.tiltX * 100);
      w.int(item.tiltZ * 100);
    }
    w.uint(item.scale * 100);
    w.uint(item.seed);
  });
}

function readItems(r: Reader): PlacedItem[] {
  const assets = r.list(2000, () => r.text());
  let n = 0;
  return r.list(5000, () => {
    const [kind, raised, tilted] = r.unpack(KIND.length, 2, 2);
    const asset = pick(assets, r.uint());
    const x = r.int() / 1000;
    const z = r.int() / 1000;
    const y = raised ? r.int() / 1000 : 0;
    const rotY = r.uint(126) * (TURN / 127);
    const tiltX = tilted ? r.int() / 100 : 0;
    const tiltZ = tilted ? r.int() / 100 : 0;
    const scale = within(r.uint() / 100, 0.01, 50);
    n += 1;
    return {
      id: `s${n}`,
      kind: pick(KIND, kind),
      asset,
      x,
      y,
      z,
      rotY,
      tiltX,
      tiltZ,
      scale,
      seed: r.uint(),
    };
  });
}

interface Extras {
  heaterWatts?: number;
  costs?: HomeCosts;
}

function writeExtras(w: Writer, { heaterWatts, costs }: Extras, hasParts: boolean): void {
  w.pack([heaterWatts === undefined ? 0 : 1, 2], [costs ? 1 : 0, 2]);
  if (heaterWatts !== undefined) w.uint(heaterWatts);
  if (!costs) return;
  // Names of plants are long, and a part carries the id of its line as well.
  w.list(costs.owned.slice(0, 100), (id) =>
    hasParts
      ? w.list(id.split("/").slice(0, 2), (half) => w.text(half.slice(0, 60)))
      : w.text(id.slice(0, 60)),
  );
  w.int(costs.roomTempC * 10);
  w.uint(costs.pricePerKwh * 10_000);
}

function readExtras(r: Reader, hasParts: boolean): Extras {
  const [hasWatts, hasCosts] = r.unpack(2, 2);
  const extras: Extras = hasWatts ? { heaterWatts: r.uint(10_000) } : {};
  if (hasCosts)
    extras.costs = {
      owned: r.list(100, () => (hasParts ? r.list(2, () => r.text(240)).join("/") : r.text(240))),
      roomTempC: within(r.int() / 10, -40, 60),
      pricePerKwh: within(r.uint() / 10_000, 0, 1000),
    };
  return extras;
}

function write(w: Writer, d: TankDesign): void {
  const { tank, water, equipment: eq, goals, scene } = d;
  const started = d.startedAt === null ? Number.NaN : dayNumber(d.startedAt);
  const extras: Extras = { heaterWatts: eq.heaterWatts, costs: d.costs };
  const { measured } = water;
  // Counted from 1. Zero is a plant that the plan does not have, or an item that does not say.
  const rows = new Map(d.plants.map(({ plantId }, i) => [plantId, i + 1]));
  const planted = scene.items
    .filter((item) => item.kind === "plant")
    .map(({ plantId }) => (plantId && rows.get(plantId)) || 0);
  const kit = d.costs?.kit ?? "";
  const hasParts = kit !== "" || (d.costs?.owned.some((id) => id.includes("/")) ?? false);
  const hasPlants = hasParts || planted.some((row) => row > 0);
  const hasExtras =
    hasPlants ||
    measured !== undefined ||
    extras.heaterWatts !== undefined ||
    extras.costs !== undefined;

  w.uint(
    hasParts
      ? VERSION_WITH_PARTS
      : hasPlants
        ? VERSION_WITH_PLANTS
        : measured
          ? VERSION_WITH_MEASURED
          : hasExtras
            ? VERSION_WITH_EXTRAS
            : VERSION,
  );
  w.text(d.name.slice(0, 60));
  w.pack(place(STATUS, d.status), place(PLANTED, d.plantLevel), place(METHOD, d.stockingMethod));
  w.uint(Number.isFinite(started) ? Math.max(0, started - EPOCH_DAY) + 1 : 0);

  w.pack(place(SHAPE, tank.shape), place(GLASS, tank.glass), place(FRAME, tank.frame), [
    tank.lid ? 1 : 0,
    2,
  ]);
  for (const cm of [tank.lengthCm, tank.widthCm, tank.heightCm, tank.waterGapCm]) w.uint(cm * 10);

  w.pack(place(TREATMENT, water.tapTreatment), place(SOURCE, water.source));
  w.uint(water.tempC * 10);
  w.uint(water.ph * 100);
  for (const n of [water.gh, water.kh, water.tapNitrate]) w.uint(n * 10);

  w.text(d.substrateId);
  w.pack(
    place(FILTER, eq.filterType),
    place(STRENGTH, eq.filterStrength),
    [eq.heater ? 1 : 0, 2],
    [eq.airStone ? 1 : 0, 2],
  );
  w.pack(place(CO2, eq.co2), place(LIGHT, eq.lightLevel), [eq.filterId === null ? 0 : 1, 2]);
  if (eq.filterId !== null) w.text(eq.filterId);
  w.uint(eq.turnover * 10);
  w.uint(eq.lightHours * 4);

  w.list(d.livestock, (l) => {
    w.text(l.speciesId);
    w.uint(Math.max(0, Math.round(l.count)) * 2 + (l.variety ? 1 : 0));
    if (l.variety) w.text(l.variety.slice(0, 60));
  });
  w.list(d.plants, (p) => {
    w.text(p.plantId);
    w.uint(p.count);
  });

  w.pack(
    place(EXPERIENCE, goals.experience),
    [Math.min(5, Math.max(1, Math.round(goals.activity))) - 1, 5],
    place(ROOM, goals.room),
    place(STYLE, goals.style),
  );
  for (const n of [goals.minutesPerWeek, goals.budgetUsd, goals.monthlyUsd]) w.uint(n);
  w.list(goals.interests.slice(0, 30), (i) => w.text(i.slice(0, 60)));

  const { material } = scene.background;
  w.text(scene.roomId);
  w.pack(place(TIME, scene.time), place(STAND, scene.stand.style), place(LAMP, scene.lamp.style));
  w.text(scene.stand.material);
  w.text(scene.stand.accent);
  w.pack(place(BACKGROUND, scene.background.type), [material === undefined ? 0 : 1, 2]);
  if (material !== undefined) w.text(material);
  w.text(scene.substrate.asset);
  w.uint(scene.substrate.frontCm * 10);
  w.uint(scene.substrate.backCm * 10);
  w.uint(scene.lamp.intensity * 100);
  w.uint(scene.lamp.kelvin / 50);
  w.uint(scene.tannins * 100);
  writeSculpt(w, scene.substrate.sculpt);
  writeItems(w, scene.items);
  if (hasExtras) writeExtras(w, extras, hasParts);
  if (hasPlants) w.uint(measured ? 1 : 0);
  if (measured) w.pack(...WATER_VALUES.map((key) => [measured.includes(key) ? 1 : 0, 2] as const));
  if (hasPlants) for (const row of planted) w.uint(row);
  if (hasParts) w.text(kit.slice(0, 60));
}

function read(r: Reader): TankDesign {
  const version = r.uint();
  if (version < VERSION || version > VERSION_WITH_PARTS) throw new RangeError("Unknown version");
  const name = r.text(240);
  const [status, planted, method] = r.unpack(STATUS.length, PLANTED.length, METHOD.length);
  const day = r.uint(100_000);

  const [shape, glass, frame, lid] = r.unpack(SHAPE.length, GLASS.length, FRAME.length, 2);
  const tank: TankSpec = {
    shape: pick(SHAPE, shape),
    lengthCm: within(r.uint() / 10, 5, 1000),
    widthCm: within(r.uint() / 10, 5, 1000),
    heightCm: within(r.uint() / 10, 5, 500),
    waterGapCm: within(r.uint() / 10, 0, 500),
    glass: pick(GLASS, glass),
    frame: pick(FRAME, frame),
    lid: lid === 1,
  };

  const [treatment, source] = r.unpack(TREATMENT.length, SOURCE.length);
  const water: WaterSpec = {
    tempC: within(r.uint() / 10, 0, 45),
    ph: within(r.uint() / 100, 0, 14),
    gh: within(r.uint() / 10, 0, 200),
    kh: within(r.uint() / 10, 0, 200),
    tapNitrate: within(r.uint() / 10, 0, 1000),
    tapTreatment: pick(TREATMENT, treatment),
    source: pick(SOURCE, source),
  };

  const substrateId = r.text();
  const [filterType, strength, heater, air] = r.unpack(FILTER.length, STRENGTH.length, 2, 2);
  const [co2, light, hasFilter] = r.unpack(CO2.length, LIGHT.length, 2);
  const equipment: EquipmentSpec = {
    filterId: hasFilter ? r.text() : null,
    filterType: pick(FILTER, filterType),
    turnover: within(r.uint() / 10, 0, 200),
    filterStrength: pick(STRENGTH, strength),
    heater: heater === 1,
    airStone: air === 1,
    co2: pick(CO2, co2),
    lightLevel: pick(LIGHT, light),
    lightHours: within(r.uint() / 4, 0, 24),
  };

  const livestock = r.list(500, (): Livestock => {
    const speciesId = r.text();
    const packed = r.uint(200_000);
    const count = Math.floor(packed / 2);
    return packed % 2 ? { speciesId, count, variety: r.text(240) } : { speciesId, count };
  });
  const plants = r.list(500, (): Planting => ({ plantId: r.text(), count: r.uint(100_000) }));

  const [experience, activity, room, style] = r.unpack(
    EXPERIENCE.length,
    5,
    ROOM.length,
    STYLE.length,
  );
  const goals: Goals = {
    experience: pick(EXPERIENCE, experience),
    activity: activity + 1,
    room: pick(ROOM, room),
    style: pick(STYLE, style),
    minutesPerWeek: r.uint(10_080),
    budgetUsd: r.uint(100_000_000),
    monthlyUsd: r.uint(100_000_000),
    interests: r.list(30, () => r.text(240)),
  };

  const roomId = r.text();
  const [time, standStyle, lampStyle] = r.unpack(TIME.length, STAND.length, LAMP.length);
  const stand = { style: pick(STAND, standStyle), material: r.text(), accent: r.text() };
  const [backgroundType, hasMaterial] = r.unpack(BACKGROUND.length, 2);
  const type = pick(BACKGROUND, backgroundType);
  const background = hasMaterial ? { type, material: r.text() } : { type };
  const asset = r.text();
  const frontCm = within(r.uint() / 10, 0, 200);
  const backCm = within(r.uint() / 10, 0, 200);
  const intensity = within(r.uint() / 100, 0, 10);
  const kelvin = within(r.uint() * 50, 0, 50_000);
  const tannins = within(r.uint() / 100, 0, 1);
  const scene: SceneSpec = {
    roomId,
    time: pick(TIME, time),
    stand,
    background,
    substrate: { asset, frontCm, backCm, sculpt: readSculpt(r) },
    lamp: { style: pick(LAMP, lampStyle), intensity, kelvin },
    tannins,
    items: readItems(r),
  };
  const { heaterWatts, costs } =
    version >= VERSION_WITH_EXTRAS ? readExtras(r, version >= VERSION_WITH_PARTS) : {};
  const hasPlants = version >= VERSION_WITH_PLANTS;
  if (hasPlants ? r.uint(1) === 1 : version >= VERSION_WITH_MEASURED) {
    const flags = r.unpack(...WATER_VALUES.map(() => 2));
    water.measured = WATER_VALUES.filter((_, i) => flags[i] === 1);
  }
  if (hasPlants)
    for (const item of scene.items) {
      const row = item.kind === "plant" ? r.uint(plants.length) : 0;
      if (row > 0) item.plantId = plants[row - 1].plantId;
    }
  const kit = version >= VERSION_WITH_PARTS ? r.text(240) : "";
  if (kit && costs) costs.kit = kit;
  if (!r.done) throw new RangeError("Share code has extra data");
  if (heaterWatts !== undefined) equipment.heaterWatts = heaterWatts;

  return withKnownSubstrate({
    version: 1,
    id: newId(),
    name,
    status: pick(STATUS, status),
    startedAt: day === 0 ? null : dayStart(EPOCH_DAY + day - 1).toISOString(),
    updatedAt: new Date().toISOString(),
    tank,
    water,
    substrateId,
    equipment,
    plantLevel: pick(PLANTED, planted),
    livestock,
    plants,
    goals,
    scene,
    tests: [],
    tasksDone: {},
    stockingMethod: pick(METHOD, method),
    ...(costs ? { costs } : {}),
  });
}

/** A short, URL-safe code for one design. */
export function encodeDesign(design: TankDesign): string {
  const w = new Writer();
  write(w, design);
  return toBase64Url(w.finish());
}

/** Rebuilds a design under a new id, or returns null when the code is damaged or from an unknown version. */
export function decodeDesign(code: string): TankDesign | null {
  const text = code.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const bytes = fromBase64Url(text);
    const body = bytes.subarray(0, -2);
    const [a, b] = checksum(body);
    if (bytes.length < 3 || bytes.at(-2) !== a || bytes.at(-1) !== b) return null;
    return read(new Reader(body));
  } catch {
    return null;
  }
}

/** The code inside whatever was pasted: a full link, a link with extra text around it, or the code alone. */
export function codeFrom(text: string): string {
  const trimmed = text.trim();
  return /\/s\/([A-Za-z0-9_-]+)/.exec(trimmed)?.[1] ?? trimmed;
}

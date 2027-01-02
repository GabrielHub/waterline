/**
 * The plan as a list to take to the shop, in the order the things are needed. Every price comes from a line of the
 * budget, so for a planned tank the list and the budget always add up to the same. For a tank that holds water, the
 * list leaves out what stands in it.
 */
import { FILTER_READY, FILTER_READY_WITH_ANIMALS } from "../copy/chemistry";
import { SCHEDULE_COPY } from "../copy/schedule";
import { SHOPPING_COPY } from "../copy/shopping";
import type { Kb } from "../data/kb";
import type { Product } from "../data/schema";
import { bagLabel, FILTER_ROWS, firstFoods, lampRows, oneOffLines } from "./budget";
import type { BudgetLine, BudgetPart } from "./budget";
import { bedEstimate, filterFlow } from "./calculators";
import { substrateOf } from "./chemistry";
import { flowNeed } from "./flow";
import { bedLitres, grossLitres } from "./geometry";
import { titleName } from "./names";
import { animalsPresent, arrivalDay, stockingOrder } from "./order";
import { isForTank, productFit } from "./productFit";
import { isAmmonia, isUnread } from "./productRisks";
import { ADD_ANIMALS_JOB, animalsInside } from "./readings";
import { filterReadyDay, PLANTING_DAY } from "./schedule";
import { DIRT_ID } from "./substrate";
import { tankInSentence, tankSizeName } from "./tankSize";
import type { Preferences, TankDesign } from "./types";
import { fmtLength, fmtMoneyRange, fmtRange, numberFor } from "./units";

/** Before anything stands, when plants go in, once the filter can take animals, and the groups after that. */
export type TripKind = "now" | "planting" | "ready" | "later";

export interface ShoppingItem {
  /** Stays the same while the plan does. A ticked item is saved under it in `design.costs.owned`. */
  id: string;
  /** The budget line its price is part of. */
  lineId: string;
  /** What to ask for, for example "Heater, 100 W" or "2 bags of substrate, 20 lb each". */
  label: string;
  /** What to look for on the box, or why this one. */
  detail?: string;
  /** USD, for all of them together. */
  low: number;
  high: number;
  basis: BudgetLine["basis"];
  ref?: { kind: "equipment" | "materials" | "plants" | "species"; id: string };
  /** Products that suit this tank, best first. Empty until they are loaded, and short until their notes are. */
  products: readonly string[];
  owned: boolean;
}

export interface ShoppingTrip {
  /** "now", "planting", "ready" or "later:2". */
  id: string;
  kind: TripKind;
  title: string;
  /** When to go and what has to be true first. */
  note?: string;
  /** Days from the start of the tank. */
  day: number;
  /** Nobody can say yet when the filter is ready, so `day` is only the slow end of what is usual. */
  dayUnsure?: true;
  items: ShoppingItem[];
  /** USD left to pay on this trip. */
  low: number;
  high: number;
}

export interface ShoppingList {
  trips: ShoppingTrip[];
  /** USD left to pay in all. */
  low: number;
  high: number;
}

/** Saved designs, links and questions to the advisor all take at least this many ids. */
const MOST_OWNED = 100;

/** What goes in with the plants. */
const PLANTING = new Set(["plants", "first-fertiliser", "root-tabs"]);
/** What a tank uses up before it is running. */
const STARTERS = new Set(["first-fertiliser", "root-tabs", "ammonia"]);

const say = SHOPPING_COPY;

/** What a whole line is called in a shop, and what to look for. Parts have their own labels. */
function askFor(
  { id, label, detail }: BudgetLine,
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
): Pick<ShoppingItem, "label" | "detail"> {
  const { tank, equipment, water } = design;
  const litres = grossLitres(tank);
  const size = tankSizeName(tank, prefs);
  const length = fmtLength(tank.lengthCm, prefs);
  switch (id) {
    case "tank": {
      const sides = [tank.lengthCm, tank.widthCm].map((cm) => numberFor("length", cm, prefs));
      const inside = [...sides, fmtLength(tank.heightCm, prefs)].join(" × ");
      return { label: say.lines.tank(size), detail: say.details.sides(inside) };
    }
    case "stand":
      return { label: say.lines.stand(tankInSentence(tank, prefs)), detail };
    case "kit":
      return { label: say.lines.kit(size), detail };
    case "lid":
      return {
        label: say.lines.lid(
          numberFor("length", tank.lengthCm, prefs),
          fmtLength(tank.widthCm, prefs),
        ),
        detail: say.details.lid,
      };
    case "filter": {
      const { filterType } = equipment;
      // Air drives these two, so their boxes name no flow of their own.
      const byAir = filterType === "sponge" || filterType === "matten";
      const flow = filterFlow(litres, flowNeed(design, kb));
      return {
        label: say.lines.filters[filterType],
        detail: byAir
          ? say.details.sponge(tankInSentence(tank, prefs))
          : say.details.flow(fmtRange("volume", flow, prefs)),
      };
    }
    case "light":
      return { label: say.lines.lights[equipment.lightLevel], detail: say.details.light(length) };
    case "air":
      return { label, detail: say.details.air };
    case "test-kit":
      return { label, detail: say.details.testKit };
    case "conditioner":
      return water.tapTreatment === "chloramine"
        ? { label: say.lines.ammoniaBinder, detail: say.details.chloramine }
        : { label };
    case "substrate": {
      const material = substrateOf(design, kb);
      const volume = bedLitres(design);
      const { kg } = bedEstimate(tank, design.substrateId, volume, material);
      const name = material ? titleName(material.name) : label;
      return { label: bagLabel(name, material, { litres: volume, kg }, prefs) };
    }
    case "ammonia":
      return { label, detail };
    default:
      return { label };
  }
}

/** What an item is, whether it is a line of its own or a part of one. */
type Piece = Omit<ShoppingItem, "products">;

const piecesOf = (line: BudgetLine, design: TankDesign, kb: Kb, prefs: Preferences): Piece[] => {
  const from = ({ id, label, low, high, basis, ref, owned }: BudgetLine | BudgetPart): Piece => ({
    id,
    lineId: line.id,
    label,
    low,
    high,
    basis,
    owned,
    ...(ref ? { ref } : {}),
  });
  return line.parts
    ? line.parts.map(from)
    : [{ ...from(line), ...askFor(line, design, kb, prefs) }];
};

/** Where to look for an animal that few shops have. */
function whereSold(speciesId: string, kb: Kb): Pick<ShoppingItem, "detail"> {
  const soldAt = kb.speciesById.get(speciesId)?.soldAt;
  return soldAt === "order" || soldAt === "specialist" ? { detail: say.details[soldAt] } : {};
}

/* ---------------------------------------------------------------- products */

const MOST_PRODUCTS = 4;

const middle = ([low, high]: readonly [number, number]): number => (low + high) / 2;

/**
 * Whether a product is the thing that an item asks for. That says nothing yet about whether it suits the tank: see
 * productFit.ts. Null for what has no brand, such as animals and plants.
 */
function askedBy(
  { ref, lineId, id }: Piece,
  design: TankDesign,
): ((product: Product) => boolean) | null {
  switch (lineId) {
    case "kit":
      return (p) => p.kind === "kit" && p.equipmentId === ref?.id;
    case "filter": {
      const rows = FILTER_ROWS[design.equipment.filterType];
      return (p) => p.kind === "filter" && rows.test(p.equipmentId ?? "");
    }
    case "heater":
      // The item names a power, so the product has to name its own.
      return (p) => p.kind === "heater" && p.watts !== undefined;
    case "light": {
      const rows = lampRows(design);
      return (p) => p.kind === "light" && rows.test(p.equipmentId ?? "");
    }
    case "ammonia":
      return isAmmonia;
    case "ornaments":
      return ({ asset }) => asset === id.slice(lineId.length + 1);
    default:
      if (ref?.kind === "materials") return ({ materialId }) => materialId === ref.id;
      return ref?.kind === "equipment" ? ({ equipmentId }) => equipmentId === ref.id : null;
  }
}

/**
 * Real things that would do, the best first. Nothing speaks against them: the list has no room for a warning. Where the
 * notes of a product can name an animal of this tank, it waits for them.
 */
function productsFor(item: Piece, design: TankDesign, kb: Kb): string[] {
  const isAsked = kb.productsById.size ? askedBy(item, design) : null;
  if (!isAsked) return [];
  const stocked = design.livestock.some((l) => l.count > 0);
  return [...kb.productsById.values()]
    .filter((p) => isAsked(p) && !(stocked && isUnread(p)) && isForTank(p, design, kb))
    .map((product) => ({ product, away: productFit(product, design, kb)?.away ?? 0 }))
    .toSorted((a, b) => a.away - b.away || middle(a.product.priceUsd) - middle(b.product.priceUsd))
    .slice(0, MOST_PRODUCTS)
    .map(({ product }) => product.id);
}

/* ---------------------------------------------------------------- the list */

interface Group {
  /** Counted from 1, as the jobs that add them are. */
  n: number;
  day: number;
  why: string;
  week: number;
  /** Its job is ticked off, so the animals are in the tank. */
  done: boolean;
  speciesIds: readonly string[];
}

/** Most of what stands beside the tank is ticked off, so what is not ticked off is missing. */
const keepsRecord = (pieces: readonly Piece[]): boolean =>
  pieces.filter((p) => p.owned).length > pieces.length / 2;

/** `keep`: ids that stay on the list of a tank that holds water although they are owned. */
export function shoppingList(
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
  keep?: ReadonlySet<string>,
): ShoppingList {
  const lines = oneOffLines(design, kb, { prefs });
  const planning = design.status === "planning";
  const found = design.status === "running" ? null : filterReadyDay(design, kb);
  const ready = found ?? kb.parametersById.get("biofilter-maturation-time")?.high ?? 60;
  const groups =
    design.status === "running"
      ? []
      : stockingOrder(design, kb).map((stage, i): Group => ({
          n: i + 1,
          day: ready + arrivalDay(stage),
          week: stage.week,
          why: stage.why,
          done: Boolean(design.tasksDone[`${ADD_ANIMALS_JOB}${i + 1}`]),
          speciesIds: stage.animals.map((l) => l.speciesId),
        }));
  const present = new Set(animalsPresent(design, kb).map((l) => l.speciesId));
  const foods = new Map(firstFoods(design, kb).map((f) => [f.food.id, f.speciesIds]));

  /** The group that an item waits for, 0 for what is bought before any animals, or null for what is there. */
  const groupOf = ({ id, lineId }: Piece): number | null => {
    const key = id.slice(lineId.length + 1);
    if (lineId === "first-food") {
      const eaters = foods.get(key) ?? [];
      if (eaters.some((s) => present.has(s))) return null;
      return groups.find((g) => g.speciesIds.some((s) => eaters.includes(s)))?.n ?? null;
    }
    const speciesId = lineId.replace(/^animal-/, "");
    const group = key
      ? groups.find((g) => String(g.n) === key)
      : groups.find((g) => g.speciesIds.includes(speciesId));
    return group && !group.done ? group.n : null;
  };
  const isLiving = ({ group, id }: BudgetLine): boolean =>
    group === "animals" || id === "first-food";
  const fixed = lines.filter((line) => !isLiving(line) && line.group !== "scape");
  const recorded =
    planning ||
    keepsRecord(
      fixed.filter((l) => !PLANTING.has(l.id)).flatMap((l) => piecesOf(l, design, kb, prefs)),
    );
  /** A tank that holds water holds its bed, its stones and its plants too. */
  const isThere = (line: BudgetLine, piece: Piece): boolean =>
    !planning &&
    (!recorded ||
      (piece.owned && !keep?.has(piece.id)) ||
      line.group === "scape" ||
      line.id === "plants" ||
      (design.status === "running" && STARTERS.has(line.id)));

  // A kit without a heater will do where the list names one beside it.
  const beside = lines.some((line) => line.id === "heater");
  const kitDesign = beside
    ? { ...design, equipment: { ...design.equipment, heater: false } }
    : design;

  const trips = new Map<string, ShoppingTrip>();
  const put = (piece: Piece, trip: Omit<ShoppingTrip, "items" | "low" | "high">): void => {
    const into = trips.get(trip.id) ?? { ...trip, items: [], low: 0, high: 0 };
    into.items.push({
      ...piece,
      products: productsFor(piece, piece.lineId === "kit" ? kitDesign : design, kb),
    });
    if (!piece.owned) {
      into.low += piece.low;
      into.high += piece.high;
    }
    trips.set(trip.id, into);
  };
  const { now, planting, ready: first, later } = say.trips;
  const nowTrip = {
    id: "now",
    kind: "now",
    day: 0,
    title: planning ? now.title : now.missing,
    note: planning ? now.note : now.missingNote,
  } as const;
  const plantingTrip =
    PLANTING_DAY === 0
      ? nowTrip
      : ({ id: "planting", kind: "planting", day: PLANTING_DAY, ...planting } as const);
  const readyWords =
    animalsInside(design) === "yes"
      ? FILTER_READY_WITH_ANIMALS
      : design.substrateId === DIRT_ID
        ? SCHEDULE_COPY.setup.growth
        : FILTER_READY;
  const tripOf = ({ n, day, week, why }: Group): Omit<ShoppingTrip, "items" | "low" | "high"> => {
    const weekNumber = Math.ceil(day / 7);
    const unsure = found === null ? ({ dayUnsure: true } as const) : {};
    if (n === 1)
      return {
        id: "ready",
        kind: "ready",
        day,
        title: week > 0 ? first.settled : first.title,
        note: [
          found === null ? first.unsure : first.note(weekNumber),
          readyWords,
          week > 0 ? why : "",
        ]
          .filter(Boolean)
          .join(" "),
        ...unsure,
      };
    return {
      id: `later:${n}`,
      kind: "later",
      day,
      title: found === null ? later.unsure(week - groups[0].week) : later.title(weekNumber),
      note: why,
      ...unsure,
    };
  };

  for (const line of lines.filter((l) => !isLiving(l)))
    for (const piece of piecesOf(line, design, kb, prefs))
      if (!isThere(line, piece)) put(piece, PLANTING.has(line.id) ? plantingTrip : nowTrip);
  const living = lines
    .filter(isLiving)
    .flatMap((line) => piecesOf(line, design, kb, prefs))
    .map((piece) => ({ piece, n: groupOf(piece) }));
  for (const group of groups)
    for (const { piece, n } of living)
      if (n === group.n)
        put(
          piece.ref?.kind === "species" ? { ...piece, ...whereSold(piece.ref.id, kb) } : piece,
          tripOf(group),
        );

  const list = [...trips.values()].toSorted((a, b) => a.day - b.day);
  const total = (end: "low" | "high"): number => list.reduce((sum, trip) => sum + trip[end], 0);
  return { trips: list, low: total("low"), high: total("high") };
}

/** The list as plain text for a message or a note: an empty box for each thing, and under it what to look for. */
export function shoppingText(list: ShoppingList): string {
  const trips = list.trips.flatMap(({ title, note, items }) => {
    const left = items.filter((item) => !item.owned);
    return left.length
      ? [
          [
            title,
            ...(note ? [note] : []),
            ...left.map(
              ({ label, detail, low, high }) =>
                `${say.text.box} ${label} (${fmtMoneyRange(low, high)})${detail ? `\n    ${detail}` : ""}`,
            ),
          ].join("\n"),
        ]
      : [];
  });
  return trips.length
    ? [...trips, say.text.total(fmtMoneyRange(list.low, list.high))].join("\n\n")
    : "";
}

/**
 * The ids to save in `design.costs.owned` once an item, or a whole budget line, is ticked or no longer ticked. A line
 * that was saved as a whole falls apart into its parts when one of them goes.
 */
export function ownedAfter(design: TankDesign, kb: Kb, id: string, owned: boolean): string[] {
  const lines = oneOffLines(design, kb);
  const partsOf = (line: BudgetLine): string[] => line.parts?.map((p) => p.id) ?? [];
  const line = lines.find((l) => l.id === id || partsOf(l).includes(id));
  const now = design.costs?.owned ?? [];
  const mine = line ? partsOf(line) : [];
  if (owned) return tidy([...now.filter((o) => o !== id), id], lines);
  const rest = now.filter((o) => o !== id && !(line?.id === id && mine.includes(o)));
  return line && line.id !== id && now.includes(line.id)
    ? tidy([...rest.filter((o) => o !== line.id), ...mine.filter((p) => p !== id)], lines)
    : rest;
}

/** Keeps the list short enough to save: ids of things that left the plan go first, then full lines become one id. */
function tidy(owned: readonly string[], lines: readonly BudgetLine[]): string[] {
  let ids = [...new Set(owned)];
  if (ids.length > MOST_OWNED) {
    const known = new Set(lines.flatMap((l) => [l.id, ...(l.parts ?? []).map((p) => p.id)]));
    ids = ids.filter((id) => known.has(id));
  }
  for (const { id, parts = [] } of lines) {
    if (ids.length <= MOST_OWNED) break;
    if (parts.length && parts.every((p) => ids.includes(p.id)))
      ids = [...ids.filter((o) => !parts.some((p) => p.id === o)), id];
  }
  return ids;
}

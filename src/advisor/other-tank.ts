import type { Kb } from "../data/kb";
import { grossLitres } from "../domain/geometry";
import { SHOP_TANKS } from "../domain/tankSize";
import type { ShopTank } from "../domain/tankSize";
import type { TankDesign } from "../domain/types";
import { CM_PER_IN } from "../domain/units";
import { clean, sizesInDigits } from "./language";
import { keptOf } from "./mentions";
import type { Topic } from "./types";
import type { Query } from "./understand";

const LITRES_PER_GALLON = 3.785;
const TANK_OF =
  /\b(\d+(?:\.\d+)?) ?-?(l|litres?|gal|gallons?|g(?= (?:long|high|tall|breeder|tank|aquarium)\b|(?<=\b(?:in|for) (?:an?|my|the) [\d.]+ ?-?g)\??$))\b(?= (?:\w+ ){0,2}(?:tank|aquarium|cube|setup|bowl|jar|vase|kit|enough|too)\b| (?:long|high|tall|breeder)\b|\s*\??$|,? (?:what|which|can|could|would|will|is|are)\b)/;
const NAMED_TANK = /^ (glass |nano |fish )?(tank|aquarium|cube|bowl|jar|vase)\b/;
const ABOUT_WATER = /\b(chang(e|ing)|top ?up|drain|refill|bucket|per)\b/;
/** The room a tank without a heater usually sits in. */
const UNHEATED_C = 20;

/** Questions about a tank that somebody has not bought yet: "what filter would that need". */
const ABOUT_THAT = /\b(that|it|one|this)\b/;
const FOR_A_TANK = /^(filter-size|heater-size|cost-start|cost-run|tank-weight|substrate-depth)$/;

/** The size of the tank that the last answer was about, when it told what a kind of animal needs. */
function sizeBefore(q: Query, text: string, topic: Topic | null, kb: Kb): number | null {
  if (!topic || !FOR_A_TANK.test(q.meaning ?? "") || !ABOUT_THAT.test(text)) return null;
  const said = TANK_OF.exec(clean(sizesInDigits(topic.question)));
  if (said) return litresOf(said);
  if (topic.meaning !== "tank-size-for") return null;
  const needs = topic.animals.map(({ id }) => kb.speciesById.get(id)?.minTankL ?? 0);
  return Math.max(0, ...needs) || null;
}

const litresOf = ([, number, unit]: RegExpExecArray): number =>
  Number(number) * (unit.startsWith("g") ? LITRES_PER_GALLON : 1);

/** The sides of a tank of that size, cm: "20 gallon long" as the shops have it, and any other like the nearest of those. */
function sidesOf(litres: number, text: string, size: RegExpExecArray | null) {
  const rest = size ? text.slice(size.index + size[0].length) : "";
  const kind = /^ (?:tank |aquarium )?(long|breeder)\b/.exec(rest)?.[1] ?? "high";
  const gallons = litres / LITRES_PER_GALLON;
  const farFrom = (tank: ShopTank): number =>
    Math.abs(Number(tank.gallons) - gallons) + (tank.kind === kind ? 0 : 0.01);
  const like = SHOP_TANKS.reduce((best, tank) => (farFrom(tank) < farFrom(best) ? tank : best));
  const factor = Math.cbrt(gallons / Number(like.gallons)) * CM_PER_IN;
  const [lengthCm, widthCm] = like.inches.map((side) => side * factor);
  // Not rounded: the "10 gallon" of a question must not come out a little short of 10 gallons.
  return { lengthCm, widthCm, heightCm: (litres * 1000) / (lengthCm * widthCm) };
}

/** A tank other than the open one that a question describes, or null when it is about the open one. */
export function otherTank(
  q: Query,
  design: TankDesign,
  topic: Topic | null,
  kb: Kb,
): TankDesign | null {
  // What is written down holds for a tank of any size.
  if (q.meaning && (q.reply || q.basic || q.intent === "health")) return null;
  const own = grossLitres(design.tank);
  const text = q.typed ?? q.text;
  const size = ABOUT_WATER.test(text) ? null : TANK_OF.exec(text);
  const litres = size ? litresOf(size) : (sizeBefore(q, text, topic, kb) ?? own);
  // "2 litres" may be water. "A 1 gallon tank" is a tank, and far too small for what fits in the open one.
  const least = size && NAMED_TANK.test(text.slice(size.index + size[0].length)) ? 1 : 4;
  const resized = litres >= least && Math.abs(litres / own - 1) > 0.12;
  const unheated = q.wishes.unheated === true && q.intent === "suggest";
  if (!resized && !unheated) return null;
  const { tank, water, scene } = design;
  const sides = resized ? sidesOf(litres, text, size) : tank;
  return {
    ...design,
    status: "planning",
    startedAt: null,
    tank: {
      ...tank,
      lengthCm: sides.lengthCm,
      widthCm: sides.widthCm,
      heightCm: sides.heightCm,
      waterGapCm: (tank.waterGapCm * sides.heightCm) / tank.heightCm,
      lid: true,
    },
    // The stones and ornaments stand in the open one.
    scene: { ...scene, items: [] },
    water: unheated ? { ...water, tempC: UNHEATED_C } : water,
    // "If I upgrade to 300 litres" takes the animals along.
    // "Two goldfish in a 10 gallon" are two that live nowhere yet.
    livestock:
      q.meaning === "upgrade" &&
      q.animals.every((a) => a.count === null && keptOf(design, [a.item]).length > 0)
        ? design.livestock
        : [],
    plants: [],
    tests: [],
    tasksDone: {},
  };
}

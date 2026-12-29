import type { Kb } from "../data/kb";
import { grossLitres } from "../domain/geometry";
import type { TankDesign } from "../domain/types";
import { clean } from "./language";
import type { Topic } from "./types";
import type { Query } from "./understand";

const LITRES_PER_GALLON = 3.785;
const TANK_OF =
  /\b(\d+(?:\.\d+)?) ?-?(l|litres?|gal|gallons?)\b(?= (?:\w+ ){0,2}(?:tank|aquarium|cube|setup|bowl|enough)\b|\s*\??$|,? (?:what|which|can|could|would|will|is|are)\b)/;
const ABOUT_WATER = /\b(chang(e|ing)|top ?up|drain|refill|bucket|per)\b/;
/** The room a tank without a heater usually sits in. */
const UNHEATED_C = 20;

/** Questions about a tank that somebody has not bought yet: "what filter would that need". */
const ABOUT_THAT = /\b(that|it|one|this)\b/;
const FOR_A_TANK = /^(filter-size|heater-size|cost-start|cost-run|tank-weight|substrate-depth)$/;

/** The size of the tank that the last answer was about, when it told what a kind of animal needs. */
function sizeBefore(q: Query, text: string, topic: Topic | null, kb: Kb): number | null {
  if (!topic || !FOR_A_TANK.test(q.meaning ?? "") || !ABOUT_THAT.test(text)) return null;
  const said = TANK_OF.exec(clean(topic.question));
  if (said) return litresOf(said);
  if (topic.meaning !== "tank-size-for") return null;
  const needs = topic.animals.map(({ id }) => kb.speciesById.get(id)?.minTankL ?? 0);
  return Math.max(0, ...needs) || null;
}

const litresOf = ([, number, unit]: RegExpExecArray): number =>
  Number(number) * (unit.startsWith("g") ? LITRES_PER_GALLON : 1);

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
  const resized = litres >= 4 && Math.abs(litres / own - 1) > 0.12;
  const unheated = q.wishes.unheated === true && q.intent === "suggest";
  if (!resized && !unheated) return null;
  const factor = resized ? Math.cbrt(litres / own) : 1;
  const scaled = (cm: number): number => Math.round(cm * factor * 10) / 10;
  const { tank, water } = design;
  return {
    ...design,
    status: "planning",
    startedAt: null,
    tank: {
      ...tank,
      lengthCm: scaled(tank.lengthCm),
      widthCm: scaled(tank.widthCm),
      heightCm: scaled(tank.heightCm),
      waterGapCm: scaled(tank.waterGapCm),
      lid: true,
    },
    water: unheated ? { ...water, tempC: UNHEATED_C } : water,
    // "If I upgrade to 300 litres" takes the animals along.
    livestock: q.meaning === "upgrade" ? design.livestock : [],
    plants: [],
    tests: [],
    tasksDone: {},
  };
}

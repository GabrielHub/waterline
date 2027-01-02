import { planCopy } from "../../../copy/plan";
import type { Kb } from "../../../data";
import { freeAmmonia } from "../../../domain/calculators";
import { nitrateChange } from "../../../domain/chemistry";
import { KH_SPENT, nitrateTarget, parameterWindow, RANGE_MARGIN } from "../../../domain/limits";
import type { RangeKey, SharedRange } from "../../../domain/limits";
import {
  animalsInside,
  MEASURES,
  newestReadings,
  toxinSeverity,
  toxinState,
} from "../../../domain/readings";
import type { Measure, ToxinState } from "../../../domain/readings";
import { listNames, lowerName, pluralName, sentence } from "../../../domain/names";
import { SMALL_CHANGE, toxinResponse } from "../../../domain/toxins";
import { waterShare } from "../../../domain/tankSize";
import type { Preferences, TankDesign, WaterTest } from "../../../domain/types";
import { withoutTest, withTest } from "../../../domain/water";
import { fmt, fmtRange, fmtTempStep } from "../../../domain/units";

export type Health = "good" | "note" | "warn" | "stop";

export interface Reading {
  measure: Measure;
  /** Null when it was never tested. */
  value: number | null;
  at: string | null;
  /** The range to aim for, formatted. */
  target: string;
  health: Health | null;
  /** What the value means. */
  meaning: string | null;
  /** What to do about it. */
  action: string | null;
  /** The answer in one line, for a value that needs attention. */
  headline: string | null;
  /** The action has to be read before the explanation. */
  urgent: boolean;
}

const copy = planCopy.water;

const round = (n: number, places = 1): number => Math.round(n * 10 ** places) / 10 ** places;

export function formatMeasure(measure: Measure, value: number, prefs: Preferences): string {
  switch (measure) {
    case "tempC":
      return fmt("temp", value, prefs);
    case "ph":
    case "gh":
    case "kh":
      return fmt(measure, value, prefs);
    default:
      return copy.ppm(String(round(value, value < 1 ? 2 : value < 10 ? 1 : 0)));
  }
}

/** All values of a test in one line: "78 °F, ammonia 0 ppm, pH 7". */
export const testText = (test: WaterTest, prefs: Preferences): string =>
  MEASURES.flatMap((m) => {
    const value = test[m];
    if (value === undefined) return [];
    const text = formatMeasure(m, value, prefs);
    // These carry no name of their own, while "pH 7" and "4 dKH" do.
    return [
      m === "ammonia" || m === "nitrite" || m === "nitrate"
        ? `${copy.measures[m].toLowerCase()} ${text}`
        : text,
    ];
  }).join(", ");

/** Part of the tank's water in percent, with the volume it comes to: "50% (77 L)". */
export const partOfWater = (design: TankDesign, percent: number, prefs: Preferences): string =>
  copy.share(percent, waterShare(design, percent, prefs));

type Judged = Pick<Reading, "health" | "meaning" | "action"> &
  Partial<Pick<Reading, "headline" | "urgent">>;
const good = (meaning: string): Judged => ({ health: "good", meaning, action: null });

interface Setting {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  window: ReturnType<typeof parameterWindow>;
  kh: number | null;
  /** Ammonia and nitrite as last tested, and what they call for together. */
  toxins: ToxinState;
}

const shareOf = ({ design, prefs }: Setting, percent: number): string =>
  partOfWater(design, percent, prefs);

function toxicPart(value: number, { ph, tempC }: ToxinState): string {
  const { free } = freeAmmonia(value, ph, tempC);
  const say = copy.meaning;
  return free < 0.01 ? say.lessThan(copy.ppm("0.01")) : say.about(copy.ppm(String(round(free, 2))));
}

function judgeToxin(measure: "ammonia" | "nitrite", value: number, s: Setting): Judged {
  const { ph, tempC, measuredPh, response } = s.toxins;
  const own = toxinResponse({ [measure]: value, ph, tempC });
  const say = copy.meaning;
  if (!own || !response) return good(say.zero);
  const { percent, trapped } = response;
  const inside = animalsInside(s.design);
  const sure = inside === "yes";
  const action = trapped
    ? say.trappedDo(shareOf(s, SMALL_CHANGE), sure)
    : (measure === "ammonia" ? say.ammoniaDo : say.nitriteDo)(shareOf(s, percent), {
        sure,
        stopFeeding: percent === 50,
      });
  if (!sure) {
    const meaning = measure === "ammonia" ? say.cyclingAmmonia : say.cyclingNitrite;
    if (inside === "no") return { health: "note", meaning, action };
    const headline = copy.headline.unsure(copy.measures[measure]);
    return { health: toxinSeverity(s.design), headline, meaning, action, urgent: true };
  }
  const toxicity = trapped ? say.trapped : say.ammonia(toxicPart(value, s.toxins), measuredPh);
  return {
    health: toxinSeverity(s.design),
    meaning: measure === "ammonia" ? toxicity : say.nitrite,
    action,
    urgent: true,
  };
}

function nitrateAction(value: number, s: Setting): string {
  const say = copy.meaning;
  if (s.toxins.response?.trapped) return say.ammoniaFirst;
  // Ammonia or nitrite decides how much water to change today, so nitrate must not name another amount.
  if (s.toxins.response && animalsInside(s.design) !== "no") return say.nitrateToo;
  const change = nitrateChange(s.design, s.kb, value);
  if (!change) return say.nitrateTap(formatMeasure("nitrate", s.design.water.tapNitrate, s.prefs));
  const share = shareOf(s, change.percent);
  return change.everyDays === null
    ? say.nitrateOnce(share)
    : say.nitrateSteps(share, change.everyDays);
}

function judgeNitrate(value: number, s: Setting): Judged {
  const target = nitrateTarget(s.design, s.kb);
  if (value <= target) return good(copy.meaning.nitrateFine);
  return {
    health: "warn",
    meaning: copy.meaning.nitrateHigh,
    action: nitrateAction(value, s),
  };
}

function judgeKh(value: number, s: Setting): Judged {
  const say = copy.meaning;
  if (value < KH_SPENT)
    return {
      health: "warn",
      meaning: say.khEmpty,
      action: s.toxins.response?.trapped
        ? say.ammoniaFirst
        : say.khDo(shareOf(s, s.toxins.response?.percent ?? 25)),
    };
  if (value < 3) return { health: "note", meaning: say.khLow, action: null };
  return good(say.khFine);
}

/** The most the water may warm or cool in an hour. */
const hourlyStep = ({ kb, prefs }: Setting): string =>
  fmtTempStep(kb.parametersById.get("maximum-temperature-change-rate")?.value ?? 1, prefs, {
    atMost: true,
  });

/** Who a value harms most when the animals and plants share no range. Between two ranges it is wrong for both. */
function clash(measure: RangeKey, value: number, range: SharedRange, { kb }: Setting): string {
  const nameOf = (id: string): string => {
    const animal = kb.speciesById.get(id);
    return animal ? pluralName(animal.name) : lowerName(kb.plantsById.get(id)?.name ?? id);
  };
  const say = copy.clash[measure];
  const faults = [
    ...(value < range.low ? [say.low(nameOf(range.lowFrom))] : []),
    ...(value > range.high ? [say.high(nameOf(range.highFrom))] : []),
  ];
  return copy.meaning.clash(sentence(listNames(faults)));
}

function judgeRange(measure: RangeKey, value: number, s: Setting): Judged {
  const range = s.window[measure];
  if (!range) return { health: "good", meaning: null, action: null };
  const judged = judgeInRange(measure, value, range, s);
  if (range.overlaps) return judged;
  // Between the two ranges, any change that helps one side harms the other.
  const between = value < range.low && value > range.high;
  return {
    ...judged,
    meaning: clash(measure, value, range, s),
    action: between ? null : judged.action,
  };
}

function judgeInRange(measure: RangeKey, value: number, range: SharedRange, s: Setting): Judged {
  const m = copy.meaning;
  const under = range.low - value;
  const over = value - range.high;
  if (under <= 0 && over <= 0)
    return measure === "ph" && value < 6
      ? { health: "note", meaning: m.phAcid, action: null }
      : good(m.fine);
  const health: Health = Math.max(under, over) > RANGE_MARGIN[measure] ? "warn" : "note";
  const low = under > 0;
  if (measure === "tempC") {
    const shared = fmtRange("temp", [range.low, range.high], s.prefs);
    const { heater } = s.design.equipment;
    return low
      ? { health, meaning: m.tempLow(shared), action: m.tempLowDo(hourlyStep(s), heater) }
      : { health, meaning: m.tempHigh(shared), action: m.tempHighDo(hourlyStep(s), heater) };
  }
  if (measure === "gh")
    return low
      ? { health, meaning: m.ghLow, action: m.ghLowDo }
      : { health, meaning: m.ghHigh, action: m.ghHighDo };
  if (low) {
    const soft = s.kh !== null && s.kh < 3;
    const raise = s.toxins.response?.trapped ? m.ammoniaFirst : m.phLowDo;
    return { health, meaning: m.phLow, action: soft ? raise : m.phDo };
  }
  return { health, meaning: m.phHigh, action: m.phDo };
}

function judge(measure: Measure, value: number, s: Setting): Judged {
  switch (measure) {
    case "ammonia":
    case "nitrite":
      return judgeToxin(measure, value, s);
    case "nitrate":
      return judgeNitrate(value, s);
    case "kh":
      return judgeKh(value, s);
    default:
      return judgeRange(measure, value, s);
  }
}

function targetText(measure: Measure, { design, kb, prefs, window }: Setting): string {
  const say = copy.target;
  if (measure === "ammonia" || measure === "nitrite") return say.zero;
  if (measure === "nitrate") return say.upTo(copy.ppm(String(nitrateTarget(design, kb))));
  if (measure === "kh") return say.atLeast(fmt("kh", 3, prefs));
  const range = window[measure];
  if (!range) return say.any;
  if (!range.overlaps) return say.clash;
  return fmtRange(measure === "tempC" ? "temp" : measure, [range.low, range.high], prefs);
}

/** Every measure with its newest value, what to aim for, what it means and what to do. */
export function readings(design: TankDesign, kb: Kb, prefs: Preferences): Reading[] {
  const latest = newestReadings(design.tests);
  const setting: Setting = {
    design,
    kb,
    prefs,
    window: parameterWindow(design, kb),
    kh: latest.kh?.value ?? null,
    toxins: toxinState(design),
  };
  return MEASURES.map((measure) => {
    const found = latest[measure];
    const judged: Judged = found
      ? judge(measure, found.value, setting)
      : { health: null, meaning: null, action: null };
    const { health } = judged;
    return {
      measure,
      value: found?.value ?? null,
      at: found?.at ?? null,
      target: targetText(measure, setting),
      headline:
        health === "warn" || health === "stop"
          ? copy.headline[health](copy.measures[measure])
          : null,
      urgent: false,
      ...judged,
    };
  });
}

/** What changes when a test is saved, also over an older version of itself: what that one brought into the plan goes. */
export const withNewTest = (
  design: Pick<TankDesign, "water" | "tests">,
  test: WaterTest,
): Partial<TankDesign> => {
  const before = design.tests.some((t) => t.id === test.id) ? withoutTest(design, test.id) : {};
  return { ...before, ...withTest({ ...design, ...before }, test) };
};

const RANK: Record<Health, number> = { good: 0, note: 1, warn: 2, stop: 3 };
const gravity = ({ health, urgent }: Reading): number =>
  health ? RANK[health] + (urgent ? 0.5 : 0) : -1;

/** Everything that was tested, the reading that matters most first. */
export const byGravity = (rows: readonly Reading[]): Reading[] =>
  rows.filter((r) => r.health).sort((a, b) => gravity(b) - gravity(a));

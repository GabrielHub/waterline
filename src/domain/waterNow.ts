import { waterNowCopy as say } from "../copy/compatibility";
import type { KbFacts } from "../data/kb";
import { listNames, sentence } from "./names";
import {
  animalsInside,
  newestReadings,
  poorReadings,
  readiness,
  recentReadings,
  toxinState,
  waterAsRead,
} from "./readings";
import type { Measure, TestValues } from "./readings";
import type { Preferences, TankDesign } from "./types";
import { fmt, fmtTemp, METRIC } from "./units";

export interface WaterNow {
  /**
   * "unsafe": the last test shows something that harms the animals now. "off": a reading needs attention, but not
   * today. "untested": nobody knows, because ammonia or nitrite has no recent reading. "toxic": the filter is starting
   * up and the last test shows ammonia or nitrite, which would harm the animals on the list if they went in.
   * "not-ready": a plan, or a filter that is still starting up. "safe": everything that harms quickly was tested lately
   * and is fine.
   */
  state: "unsafe" | "off" | "untested" | "toxic" | "not-ready" | "safe";
  /** The recent readings that this rests on, in metric units. Null when there are none. */
  values: TestValues | null;
  /** When the newest of them was taken. */
  at: string | null;
  /** The temperature to compare with: the measured one, or else the plan's. */
  tempC: number;
  tempMeasured: boolean;
  /** The first words of every page that speaks about the water: "Not safe right now." */
  headline: string;
  /** "Your last test read 84 °F and 1 ppm ammonia." */
  detail: string;
  /** Where to go, and the words of that link. Null when nothing has to be done. */
  link: { to: string; label: string } | null;
  /** One quiet line for a page about something else: "Ammonia is dangerous." Null unless the water is unsafe. */
  alert: string | null;
}

/** This far outside the shared range the temperature is a danger of its own, °C. */
const DANGEROUS_STEP = 3;
const ORDER = ["tempC", "ammonia", "nitrite", "nitrate", "ph", "gh", "kh"] as const;

interface Reading {
  measure: Measure;
  value: number;
}
function readingText({ measure, value }: Reading, prefs: Preferences): string {
  const ppm = String(Math.round(value * 100) / 100);
  switch (measure) {
    case "ammonia":
    case "nitrite":
      return say.toxin(measure, ppm);
    case "nitrate":
      return say.nitrate(ppm);
    case "tempC":
      return fmtTemp(value, prefs);
    default:
      return fmt(measure, value, prefs);
  }
}

/** What the water is like now, in one answer for every page. It compares what was measured, not what was planned. */
export function waterNow(
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences = METRIC,
  now = new Date(),
): WaterNow {
  const values = recentReadings(design, now);
  const toxins = toxinState(design);
  const newest = newestReadings(design.tests);
  const used = ORDER.filter((m) => values?.[m] !== undefined);
  const dates = used.map((m) => newest[m]?.at ?? "").sort();
  const tempMeasured = values?.tempC !== undefined;
  const base = {
    values,
    at: dates.at(-1) ?? null,
    tempC: waterAsRead(design, now).tempC,
    tempMeasured,
  };
  const steps = { to: "/plan#water", label: say.steps };

  const poor = design.status === "running" ? poorReadings(design, kb, now) : [];
  const inside = animalsInside(design);
  const found = (toxins.response?.shows ?? []).map((measure) => ({
    measure,
    value: toxins[measure] ?? 0,
  }));
  const shows = inside === "yes" ? found : [];
  const heat = poor.find(({ measure }) => measure === "tempC");
  const hot = heat !== undefined && heat.off > DANGEROUS_STEP;
  if (shows.length || hot) {
    // What harms today. High nitrate or a low pH can wait until the water change that this calls for.
    const harmful: Reading[] = [...(heat ? [heat] : []), ...shows];
    const dangers = [
      ...(hot ? [say.names.tempC] : []),
      ...shows.map(({ measure }) => say.names[measure]),
    ];
    return {
      ...base,
      state: "unsafe",
      headline: say.headline.unsafe,
      detail: say.read(listNames(harmful.map((r) => readingText(r, prefs)))),
      link: steps,
      alert: say.alert(sentence(listNames(dangers)), dangers.length === 1),
    };
  }
  if (found.length && inside === "unsure")
    return {
      ...base,
      state: "toxic",
      headline: say.headline.notReady,
      detail: say.read(listNames(found.map((r) => readingText(r, prefs)))),
      link: steps,
      alert: null,
    };
  const { state, ...rest } = readiness(design, kb, now);
  if (design.status !== "running")
    return {
      ...base,
      state: "not-ready",
      headline: say.headline.notReady,
      detail: state === "planned" ? `${say.empty} ${say.notReady}` : say.notReady,
      link: { to: "/plan#jobs", label: say.steps },
      alert: null,
    };
  if (poor.length)
    return {
      ...base,
      state: "off",
      headline: say.headline.off,
      detail: say.read(listNames(poor.map((r) => readingText(r, prefs)))),
      link: steps,
      alert: null,
    };
  if ("missing" in rest)
    return {
      ...base,
      state: "untested",
      headline: say.headline.untested,
      detail: say.untested(listNames(rest.missing)),
      link: { to: "/plan#water", label: say.test },
      alert: null,
    };
  return {
    ...base,
    state: "safe",
    headline: say.headline.safe,
    detail: say.read(
      listNames(used.map((m) => readingText({ measure: m, value: values?.[m] ?? 0 }, prefs))),
    ),
    link: null,
    alert: null,
  };
}

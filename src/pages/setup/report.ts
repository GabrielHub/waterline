import { setupCopy } from "../../copy/setup";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import { nitrateChange, plannedWaterChange } from "../../domain/chemistry";
import { nitrateTarget } from "../../domain/limits";
import type { WaterChange } from "../../domain/chemistry";
import { checkTank, ruleOf } from "../../domain/compatibility";
import { waterLitres } from "../../domain/geometry";
import { listNames } from "../../domain/names";
import { schedule, scheduleSummary } from "../../domain/schedule";
import { stocking, stockRows, tankFit } from "../../domain/stocking";
import type { StockingResult } from "../../domain/stocking";
import type { Issue, Preferences, Severity, TankDesign } from "../../domain/types";
import { fmt, fmtTemp, fmtWater } from "../../domain/units";
import { isMeasured } from "../../domain/water";
import type { SetupForm } from "./form";
import type { Line } from "./result/Lines";

/** The check-up of a tank that already exists: the main finding, then everything else in order of weight. */
export interface Report {
  /** Null when nothing needs doing. */
  main: Issue | null;
  /** Other things to fix. */
  more: Issue[];
  notes: Issue[];
  good: Line[];
  /** What the answers leave open, so silence is not read as "fine". */
  unknown: Line[];
  stocking: StockingResult;
  waterChange: WaterChange & { volume: string };
  minutesPerWeek: number;
}

const copy = setupCopy.report;
const ORDER: Record<Severity, number> = { stop: 0, warn: 1, note: 2 };

const readable = (v: number): string => String(Math.round(v * 100) / 100);

/** A share of the water in the tank, in the units of the reader. */
const shareOf = (design: TankDesign, percent: number, prefs: Preferences): string =>
  fmtWater((waterLitres(design) * percent) / 100, prefs);

function nitrateIssue(
  design: TankDesign,
  { ammonia = 0, nitrite = 0, nitrate }: SetupForm["readings"],
  kb: Kb,
  prefs: Preferences,
): Issue | null {
  const limit = nitrateTarget(design, kb);
  if (nitrate === undefined || nitrate <= limit) return null;
  const change = nitrateChange(design, kb, nitrate);
  return {
    id: "nitrate-high",
    severity: "warn",
    topic: "cycle",
    speciesIds: [],
    title: copy.nitrateTitle(readable(nitrate)),
    detail: copy.nitrateDetail(String(limit)),
    // Ammonia and nitrite come with water changes of their own, which can be much smaller.
    fix:
      Math.max(ammonia, nitrite) > 0
        ? copy.nitrateLater
        : change
          ? copy.nitrateFix({
              ...change,
              volume: shareOf(design, change.percent, prefs),
              limit: String(limit),
            })
          : copy.nitrateTap(readable(design.water.tapNitrate)),
  };
}

const note = (id: string, title: string, detail: string, fix: string): Issue => ({
  id,
  severity: "note",
  topic: "equipment",
  speciesIds: [],
  title,
  detail,
  fix,
});

const within = (v: number, [low, high]: readonly [number, number]): boolean =>
  v >= low && v <= high;

function goodNews(
  design: TankDesign,
  animals: readonly { species: Species; count: number }[],
  form: SetupForm,
  kb: Kb,
  prefs: Preferences,
): Line[] {
  if (!animals.length) return [];
  const { water } = design;
  const every = (test: (s: Species, count: number) => boolean): boolean =>
    animals.every(({ species, count }) => test(species, count));
  const { ammonia, nitrite, nitrate } = form.readings;
  const out: Line[] = [];
  if (ammonia === 0 && nitrite === 0) out.push({ id: "cycle", text: copy.goodCycle });
  if (form.tempC !== null && every((s) => within(water.tempC, s.tempC)))
    out.push({ id: "temperature", text: copy.goodTemp(fmtTemp(water.tempC, prefs)) });
  const tested = isMeasured(design, "ph") && isMeasured(design, "gh");
  if (tested && every((s) => within(water.ph, s.ph) && within(water.gh, s.gh)))
    out.push({
      id: "water",
      text: copy.goodWater(fmt("ph", water.ph, prefs), fmt("gh", water.gh, prefs)),
    });
  const fits = animals.map(({ species }) => tankFit(design, species));
  if (fits.every((fit) => fit.workable))
    out.push({
      id: "space",
      text: fits.every((fit) => fit.ratio >= 1) ? copy.goodSpace : copy.goodSpaceClose,
    });
  if (every((s, count) => count >= s.minGroup)) out.push({ id: "groups", text: copy.goodGroups });
  if (nitrate !== undefined && nitrate <= nitrateTarget(design, kb))
    out.push({ id: "nitrate", text: copy.goodNitrate(readable(nitrate)) });
  return out;
}

/** Readings that are missing, and what the check-up put in their place. */
function gaps({ water }: TankDesign, form: SetupForm, prefs: Preferences): Line[] {
  const { readings } = form;
  const missing = (["ph", "gh", "kh"] as const).filter((key) => readings[key] === undefined);
  const tapped = form.tap === "measured" ? form.measured : {};
  const fromTap = missing.filter((key) => tapped[key] !== undefined);
  const assumed = [
    ...(form.tempC === null ? [fmtTemp(water.tempC, prefs)] : []),
    ...missing.filter((key) => !fromTap.includes(key)).map((key) => fmt(key, water[key], prefs)),
  ];
  return [
    ...(readings.ammonia === undefined || readings.nitrite === undefined
      ? [{ id: "no-tests", text: copy.noTests }]
      : []),
    ...(readings.nitrate === undefined ? [{ id: "no-nitrate", text: copy.noNitrate }] : []),
    ...(fromTap.length
      ? [
          {
            id: "tap-water",
            text: copy.tapWater(listNames(fromTap.map((key) => fmt(key, water[key], prefs)))),
          },
        ]
      : []),
    ...(assumed.length ? [{ id: "assumed", text: copy.assumed(listNames(assumed)) }] : []),
  ];
}

export function healthReport(
  design: TankDesign,
  form: SetupForm,
  kb: Kb,
  prefs: Preferences,
): Report {
  const animals = stockRows(design, kb);
  const time = scheduleSummary(design, schedule(design, kb, { prefs }));
  const nitrate = nitrateIssue(design, form.readings, kb, prefs);
  const waterChange = plannedWaterChange(design, kb);
  const issues = [
    // The check-up says more about nitrate than the rule does.
    ...checkTank(design, kb, prefs).filter((i) => ruleOf(i) !== "reading-nitrate"),
    ...(nitrate ? [nitrate] : []),
    ...(form.daylight === "direct"
      ? [note("sun", copy.sunTitle, copy.sunDetail, copy.sunFix)]
      : []),
    ...(form.minutes !== null && !time.fits
      ? [
          note(
            "time",
            copy.timeTitle(time.minutesPerWeek, time.goalMinutes),
            copy.timeDetail,
            copy.timeFix,
          ),
        ]
      : []),
  ];
  const actions = issues
    .filter((i) => i.severity !== "note")
    // Poison in the water comes before everything else of the same weight: it is measured, and it kills in days.
    .toSorted(
      (a, b) =>
        ORDER[a.severity] - ORDER[b.severity] ||
        Number(b.topic === "cycle") - Number(a.topic === "cycle"),
    );
  return {
    main: actions[0] ?? null,
    more: actions.slice(1),
    notes: issues.filter((i) => i.severity === "note"),
    good: goodNews(design, animals, form, kb, prefs),
    unknown: animals.length ? gaps(design, form, prefs) : [],
    stocking: stocking(design, kb, prefs),
    waterChange: { ...waterChange, volume: shareOf(design, waterChange.percent, prefs) },
    minutesPerWeek: time.minutesPerWeek,
  };
}

import { CHEMISTRY_COPY } from "../../../copy/chemistry";
import type { Kb } from "../../../data";
import {
  adviceFrom,
  chemistryInput,
  forecast,
  plannedWaterChange,
  simulate,
  summarise,
} from "../../../domain/chemistry";
import type {
  ChemistryAdvice,
  ChemistryEvent,
  ChemistryInput,
  ChemistryPoint,
  ChemistrySummary,
  WaterChange,
} from "../../../domain/chemistry";
import { withAdditions } from "../../../domain/compatibility";
import { waterShare } from "../../../domain/tankSize";
import { CLEAR_PPM, URGENT_PPM } from "../../../domain/toxins";
import type {
  FilterStrength,
  Livestock,
  PlantLevel,
  Preferences,
  TankDesign,
} from "../../../domain/types";

/** What the person is trying out. Undefined means "as planned". */
export interface Trial {
  waterChange?: WaterChange;
  /** 1 = the normal ration. */
  feeding?: number;
  animals: readonly Livestock[];
  plantLevel?: PlantLevel;
  filter?: FilterStrength | "none";
}
export const NO_TRIAL: Trial = { animals: [] };

/** How a new tank is started. A running tank ignores it. */
export interface Start {
  method: "fishless" | "fish-in";
  seeded: boolean;
}

export type Line = Pick<ChemistryAdvice, "tone" | "text">;

export interface Outlook {
  planned: ChemistryPoint[];
  /** Null while nothing is being tried out. */
  changed: ChemistryPoint[] | null;
  /** What the changes do, worst first. */
  lines: Line[];
  /** What to expect with the changes, or without any. */
  advice: ChemistryAdvice[];
}

const SEEDED_SHARE = 0.3;

export const isTrying = (trial: Trial): boolean =>
  trial.animals.length > 0 ||
  trial.waterChange !== undefined ||
  trial.feeding !== undefined ||
  trial.plantLevel !== undefined ||
  trial.filter !== undefined;

/** The design as it would be. Water changes and feeding are habits, so they are not part of it. */
export function applyTrial(design: TankDesign, trial: Trial): TankDesign {
  const next = trial.animals.length ? withAdditions(design, trial.animals) : design;
  const { equipment } = design;
  return {
    ...next,
    plantLevel: trial.plantLevel ?? design.plantLevel,
    equipment:
      trial.filter === undefined
        ? equipment
        : trial.filter === "none"
          ? { ...equipment, filterType: "none" }
          : { ...equipment, filterStrength: trial.filter },
  };
}

const ppm = (v: number): string =>
  v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);

/** One sentence for each thing that really changes, worst first. */
export function compare(before: ChemistrySummary, after: ChemistrySummary, target: number): Line[] {
  const say = CHEMISTRY_COPY.whatIf;
  const bad: Line[] = [];
  const better: Line[] = [];
  const spike = (was: number, is: number, days: number, text: typeof say.ammoniaWorse): void => {
    if (is >= CLEAR_PPM && is > was * 1.3)
      bad.push({ tone: is >= URGENT_PPM ? "stop" : "warn", text: text(ppm(is), days) });
  };
  spike(before.ammoniaPeak, after.ammoniaPeak, after.ammoniaDays, say.ammoniaWorse);
  spike(before.nitritePeak, after.nitritePeak, after.nitriteDays, say.nitriteWorse);

  const breath = after.oxygen - before.oxygen;
  if (breath < -0.4)
    bad.push({
      tone: after.oxygen < 3.5 ? "stop" : after.oxygen < 5 ? "warn" : "note",
      text: say.oxygenLess(ppm(before.oxygen), ppm(after.oxygen)),
    });
  else if (breath > 0.4)
    better.push({ tone: "good", text: say.oxygenMore(ppm(before.oxygen), ppm(after.oxygen)) });

  const noticeable = Math.max(3, before.nitrate * 0.15);
  if (after.nitrate - before.nitrate > noticeable)
    bad.push({
      tone: after.nitrate > target ? "warn" : "note",
      text: say.nitrateMore(ppm(before.nitrate), ppm(after.nitrate)),
    });
  else if (before.nitrate - after.nitrate > noticeable)
    better.push({ tone: "good", text: say.nitrateLess(ppm(before.nitrate), ppm(after.nitrate)) });

  if (Math.abs(after.ph - before.ph) >= 0.2)
    bad.push({
      tone: "note",
      text: (after.ph < before.ph ? say.phLess : say.phMore)(
        before.ph.toFixed(1),
        after.ph.toFixed(1),
      ),
    });
  if (after.algae - before.algae > 0.1) bad.push({ tone: "note", text: say.algaeMore });
  else if (before.algae - after.algae > 0.1) better.push({ tone: "good", text: say.algaeLess });

  const lines = [...bad, ...better];
  return lines.length ? lines : [{ tone: "good", text: say.same }];
}

/** Long enough for the bacteria, hardness and nitrate of a running tank to settle. */
const SETTLE_DAYS = 90;

const waterChanges = (
  { percent, everyDays }: WaterChange,
  from: number,
  days: number,
): ChemistryEvent[] => {
  const step = Math.ceil(everyDays);
  return Array.from({ length: Math.floor(days / step) }, (_, i) => ({
    day: from + (i + 1) * step,
    type: "water-change" as const,
    percent,
  }));
};

/**
 * A running tank after the changes. The run begins months back with the present animals and routine, so the
 * bacteria are used to that load, and not to the new one, on the day everything changes. Only the plant level
 * is the new one from the beginning, because the model grows plants in rather than swapping them.
 */
function fromToday(
  design: TankDesign,
  next: TankDesign,
  trial: Trial,
  kb: Kb,
  options: { days: number; planned: WaterChange; today: ChemistryPoint },
): ChemistryPoint[] {
  const { days, planned, today } = options;
  const input = chemistryInput(design, kb);
  const then = chemistryInput(next, kb);
  const day = SETTLE_DAYS;
  const { ammonia, nitrite, nitrate, kh, gh } = today;
  const events: ChemistryEvent[] = [
    ...waterChanges(planned, 0, SETTLE_DAYS - 1),
    { day, type: "reading", ammonia, nitrite, nitrate, kh, gh },
    ...waterChanges(trial.waterChange ?? planned, SETTLE_DAYS, days),
  ];
  if (trial.animals.length) events.push({ day, type: "animals", ...then.animals });
  if (trial.filter !== undefined) events.push({ day, type: "filter", ...then.filter });
  if (trial.feeding !== undefined) events.push({ day, type: "feeding", factor: trial.feeding });
  const settled: ChemistryInput = {
    ...input,
    plants: then.plants,
    // Every change is in the events above, since the routine itself cannot change halfway through a run.
    waterChange: { percent: 0, everyDays: Infinity },
    start: { kind: "mature" },
    events,
  };
  return simulate(settled, SETTLE_DAYS + days)
    .slice(SETTLE_DAYS)
    .map((p) => ({ ...p, day: p.day - SETTLE_DAYS }));
}

/** The next weeks as planned and with the changes: from today for a running tank, from the day it is filled for a new one. */
export function outlook(
  design: TankDesign,
  kb: Kb,
  trial: Trial,
  options: { days: number; start: Start; nitrateTarget: number; prefs: Preferences },
): Outlook {
  const { days, start, nitrateTarget, prefs } = options;
  const running = design.status === "running";
  const plan = {
    days,
    method: start.method,
    seed: start.seeded ? SEEDED_SHARE : 0,
    waterChange: plannedWaterChange(design, kb),
  };
  const wording = {
    startedAt: running ? null : design.startedAt,
    volume: (percent: number) => waterShare(design, percent, prefs),
  };
  const planned = forecast(design, kb, plan);
  if (!isTrying(trial))
    return { planned, changed: null, lines: [], advice: adviceFrom(planned, wording) };

  const next = applyTrial(design, trial);
  const changed = running
    ? fromToday(design, next, trial, kb, {
        days,
        planned: plan.waterChange,
        today: planned[0],
      })
    : forecast(next, kb, {
        ...plan,
        waterChange: trial.waterChange ?? plan.waterChange,
        events:
          trial.feeding === undefined ? [] : [{ day: 0, type: "feeding", factor: trial.feeding }],
      });
  return {
    planned,
    changed,
    lines: compare(summarise(planned), summarise(changed), nitrateTarget),
    advice: adviceFrom(changed, wording),
  };
}

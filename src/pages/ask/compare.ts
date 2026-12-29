import type { AnswerVerdict } from "../../advisor";
import { ask as copy } from "../../copy/ask";
import type { Kb } from "../../data";
import { budget } from "../../domain/budget";
import { nitrateRise } from "../../domain/chemistry";
import { parameterWindow } from "../../domain/compatibility";
import type { SharedRange } from "../../domain/compatibility";
import { waterLitres } from "../../domain/geometry";
import type { Preferences, TankDesign } from "../../domain/types";
import { fmtMoney, fmtRange, fmtTemp, fmtWater } from "../../domain/units";
import type { Quantity } from "../../domain/units";
import type { Tone } from "../../ui";

export interface NumberRow {
  id: string;
  label: string;
  before: string;
  after: string;
  /** Set when the new value is a problem. */
  tone?: Tone;
}

function rangeRow(
  id: keyof typeof copy.numbers.shared,
  kind: Quantity,
  before: SharedRange | null,
  after: SharedRange | null,
  prefs: Preferences,
): NumberRow {
  const text = (range: SharedRange | null): string => {
    if (!range) return copy.numbers.any;
    return range.overlaps ? fmtRange(kind, [range.low, range.high], prefs) : copy.numbers.noOverlap;
  };
  return {
    id,
    label: copy.numbers.shared[id],
    before: text(before),
    after: text(after),
    ...(after && !after.overlaps ? { tone: "cardinal" as const } : {}),
  };
}

/**
 * What a change does to the figures people watch. Only the ones that move are returned, so an answer about one
 * shrimp does not come with a table of identical columns. The stocking level is told by StockingLine.
 */
export function compareTanks(
  before: TankDesign,
  after: TankDesign,
  kb: Kb,
  prefs: Preferences,
): NumberRow[] {
  const water = { before: parameterWindow(before, kb), after: parameterWindow(after, kb) };
  const nitrate = (design: TankDesign): string => {
    const weekly = nitrateRise(design, kb) * 7;
    return copy.numbers.ppm(weekly < 10 ? weekly.toFixed(1) : String(Math.round(weekly)));
  };
  const monthly = (design: TankDesign): string =>
    fmtMoney(Math.round(budget(design, kb, { prefs }).running.mid));

  const rows: NumberRow[] = [
    {
      id: "water",
      label: copy.numbers.water,
      before: fmtWater(waterLitres(before), prefs),
      after: fmtWater(waterLitres(after), prefs),
    },
    {
      id: "temperature",
      label: copy.numbers.temperature,
      before: fmtTemp(before.water.tempC, prefs),
      after: fmtTemp(after.water.tempC, prefs),
    },
    rangeRow("tempC", "temp", water.before.tempC, water.after.tempC, prefs),
    rangeRow("ph", "ph", water.before.ph, water.after.ph, prefs),
    rangeRow("gh", "gh", water.before.gh, water.after.gh, prefs),
    { id: "nitrate", label: copy.numbers.nitrate, before: nitrate(before), after: nitrate(after) },
    { id: "monthly", label: copy.numbers.monthly, before: monthly(before), after: monthly(after) },
  ];
  return rows.filter((row) => row.before !== row.after);
}

/** A table earns its place with several rows, and nobody weighs up a tank they are told not to have. */
export const worthComparing = (rows: readonly NumberRow[], verdict: AnswerVerdict): boolean =>
  rows.length > 1 && verdict !== "no";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { planCopy } from "../../copy/plan";
import { stockCopy } from "../../copy/stock";
import { weightCopy } from "../../copy/weight";
import type { Kb } from "../../data";
import type { BudgetResult } from "../../domain/budget";
import { grossLitres, hasBed, waterLitres } from "../../domain/geometry";
import { sentence } from "../../domain/names";
import type { Task } from "../../domain/schedule";
import { stocking, stockRows } from "../../domain/stocking";
import type { Preferences, TankDesign } from "../../domain/types";
import { tankSizeName } from "../../domain/tankSize";
import {
  fmtLength,
  fmtMoneyRange,
  fmtRange,
  fmtVolume,
  fmtWater,
  fmtWeight,
} from "../../domain/units";
import { useTankTools } from "../../ui";
import { displayName } from "../stock/logic/text";
import { bedAmount, floorLoad } from "./logic/ground";
import { groupOf, rhythmOf } from "./logic/jobs";
import { plantingPlan } from "./logic/planting";
import type { Part, SizingCheck } from "./logic/sizing";
import { formatMeasure } from "./logic/water";
import type { Reading } from "./logic/water";
import { fmtDate, fmtDay } from "./shared/dates";
import "./print.css";

const copy = planCopy.print;
/** With today’s jobs above it, a plan of the usual size fits on three sheets. */
const EMPTY_LOG_ROWS = 16;

function Table({
  title,
  head,
  rows,
}: {
  title: string;
  head?: readonly string[];
  rows: readonly (readonly ReactNode[])[];
}) {
  return (
    <section>
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p>{copy.none}</p>
      ) : (
        <table>
          {head && (
            <thead>
              <tr>
                {head.map((text) => (
                  <th key={text} scope="col">
                    {text}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((cells, row) => (
              // Rows are never reordered while a page is being printed.
              <tr key={row}>
                {cells.map((cell, i) => (
                  <td key={i}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Today, brought up to date before each print, since a plan can stay open for days. */
function usePrintDate(): string {
  const [today, setToday] = useState(() => new Date().toISOString());
  useEffect(() => {
    const refresh = () => flushSync(() => setToday(new Date().toISOString()));
    window.addEventListener("beforeprint", refresh);
    return () => window.removeEventListener("beforeprint", refresh);
  }, []);
  return today;
}

/** Prints when the tank menu asked for it, on this page or on another one that led here. */
function usePrinting(): void {
  const wanted = useTankTools((s) => s.printing);
  useEffect(() => {
    // Asked of the store again, because an effect can run twice.
    if (!wanted || !useTankTools.getState().printing) return;
    useTankTools.setState({ printing: false });
    // After the menu has gone and the page has been drawn. The browser stands still while it prints.
    window.setTimeout(() => void document.fonts.ready.then(() => window.print()), 300);
  }, [wanted]);
}

interface PrintSheetProps {
  design: TankDesign;
  /** False for the sample tank, which nobody looks after. */
  own: boolean;
  kb: Kb;
  prefs: Preferences;
  rows: readonly Reading[];
  checks: Readonly<Record<Part, SizingCheck>>;
  costs: BudgetResult;
  tasks: readonly Task[];
}

/** The plan on paper, for the shop and for the cupboard door. Only there when the page is printed. */
export function PrintSheet({
  design,
  own,
  kb,
  prefs,
  rows,
  checks,
  costs,
  tasks,
}: PrintSheetProps) {
  const { tank } = design;
  const { filterType, turnover } = design.equipment;
  const today = usePrintDate();
  usePrinting();
  const level = stocking(design, kb, prefs);
  const bed = bedAmount(design, kb, prefs);
  const { weight } = floorLoad(design, kb);
  const planting = plantingPlan(design, kb, prefs);
  const dated = own && design.status !== "planning";
  const due = tasks.filter((task) => groupOf(task, dated) === "due");
  const say = planCopy.equipment;
  const setting: Record<Part, string> = {
    filter: [
      say.filterTypes[filterType],
      ...(filterType === "none"
        ? []
        : [say.turnoverValue(String(turnover), fmtVolume(turnover * grossLitres(tank), prefs))]),
    ].join(", "),
    heater: checks.heater.text,
    light: `${say.lightLevels[design.equipment.lightLevel]}, ${say.hours(design.equipment.lightHours)}`,
    co2: say.co2Kinds[design.equipment.co2],
    air: design.equipment.airStone ? say.airOn : copy.none,
    lid: tank.lid ? say.lidOn : copy.none,
  };
  return (
    <div className="plan-sheet hidden print:block">
      <header>
        <h1>{design.name}</h1>
        <p>{copy.made(fmtDate(today))}</p>
      </header>
      {/* Whoever takes the sheet to the tank reads first what cannot wait. */}
      {due.length > 0 && (
        <Table
          title={planCopy.jobs.groups.due}
          rows={due.map((task) => [
            <strong key="title">{task.title}</strong>,
            rhythmOf(task),
            task.why,
          ])}
        />
      )}
      <Table
        title={copy.tank}
        rows={[
          [
            copy.volume,
            `${tankSizeName(tank, prefs)}, ${copy.size(
              fmtLength(tank.lengthCm, prefs),
              fmtLength(tank.widthCm, prefs),
              fmtLength(tank.heightCm, prefs),
            )}`,
          ],
          [copy.water, fmtWater(waterLitres(design), prefs)],
          [weightCopy.filled, fmtWeight(weight.filledKg, prefs)],
          [weightCopy.total, fmtWeight(weight.totalKg, prefs)],
          [copy.stocking, `${Math.round(level.percent)}%`],
        ]}
      />
      <Table
        title={copy.targets}
        head={[planCopy.water.columns.measure, planCopy.water.columns.target, copy.last]}
        rows={rows.map((r) => [
          planCopy.water.measures[r.measure],
          r.target,
          r.value === null
            ? planCopy.water.noReading
            : `${formatMeasure(r.measure, r.value, prefs)}${r.at ? `, ${fmtDay(r.at)}` : ""}`,
        ])}
      />
      <Table
        title={copy.animals}
        rows={stockRows(design, kb).map(({ species, count }) => [
          count,
          displayName(species.name),
          stockCopy.species.size(fmtLength(species.sizeCm, prefs)),
          `${copy.group}: ${species.minGroup}`,
        ])}
      />
      <Table
        title={copy.equipment}
        rows={(Object.keys(setting) as Part[]).map((part) => [say[part], setting[part]])}
      />
      <Table
        title={copy.ground}
        rows={
          hasBed(design)
            ? [
                [
                  bed.material?.name ?? design.substrateId,
                  planCopy.ground.bags(
                    bed.bags.count,
                    bed.bags.bagUnit === "l"
                      ? fmtVolume(bed.bags.bagSize, prefs)
                      : fmtWeight(bed.bags.bagSize, prefs),
                  ),
                  `${fmtVolume(bed.litres, prefs)}, ${fmtWeight(bed.kg, prefs)}`,
                ],
              ]
            : []
        }
      />
      <Table
        title={copy.plants}
        rows={planting.rows.map((r) => [
          r.count,
          displayName(r.plant.name),
          planCopy.plants.zones[r.zone],
          sentence(planCopy.plants.height(fmtRange("length", r.plant.heightCm, prefs))),
        ])}
      />
      <Table
        title={copy.costs}
        rows={[
          ...costs.oneOff
            .filter((l) => !l.owned)
            .map((l) => [l.label, fmtMoneyRange(l.low, l.high)]),
          [
            <strong key="setup">{planCopy.costs.setup}</strong>,
            fmtMoneyRange(costs.setup.low, costs.setup.high),
          ],
          [
            <strong key="monthly">{planCopy.costs.monthly}</strong>,
            fmtMoneyRange(costs.running.low, costs.running.high),
          ],
        ]}
      />
      <Table
        title={copy.jobs}
        head={[copy.job, copy.every, copy.minutes]}
        rows={tasks
          .filter((t) => !due.includes(t) && groupOf(t, dated) !== "done")
          .map((t) => [t.title, t.frequency, planCopy.jobs.minutes(t.minutes)])}
      />
      <Table
        title={copy.log}
        head={[copy.date, ...rows.map((r) => planCopy.water.measures[r.measure]), copy.changed]}
        rows={Array.from({ length: EMPTY_LOG_ROWS }, () =>
          Array.from({ length: rows.length + 2 }, () => ""),
        )}
      />
    </div>
  );
}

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
import type { ShoppingItem, ShoppingList } from "../../domain/shopping";
import type { Issue, Preferences, TankDesign } from "../../domain/types";
import { tankSizeName } from "../../domain/tankSize";
import {
  fmtLength,
  fmtMoneyRange,
  fmtRange,
  fmtVolume,
  fmtWater,
  fmtWeight,
} from "../../domain/units";
import { displayName } from "../stock/logic/text";
import { bagText, bedAmount, floorLoad } from "./logic/ground";
import { groupOf, rhythmOf } from "./logic/jobs";
import type { NextStep } from "./logic/next";
import { plantingPlan } from "./logic/planting";
import { examplesOf } from "./logic/shopping";
import type { ShopProducts } from "./logic/shopping";
import type { Part, SizingCheck } from "./logic/sizing";
import { formatMeasure } from "./logic/water";
import type { Reading } from "./logic/water";
import { fmtDate, fmtDay } from "./shared/dates";
import type { Paper } from "./shared/usePrinting";
import "./print.css";

const copy = planCopy.print;
/** With today’s jobs above it, a tank of the usual size fits on three sheets. */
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

/** What has to be bought, trip by trip, with a box to tick at the shelf. What is there already stays out. */
function ListSheet({ list, products }: Pick<PrintSheetProps, "list" | "products">) {
  const { products: example, or } = planCopy.shopping;
  /** What to look for, and names that stand on the shelf. */
  const help = (item: ShoppingItem): string => {
    const names = examplesOf(item, products).map(({ name }) => name);
    return [item.detail, names.length ? `${example} ${names.join(or)}.` : null]
      .filter(Boolean)
      .join(" ");
  };
  const trips = list.trips.flatMap((trip) => {
    const items = trip.items.filter((item) => !item.owned);
    return items.length ? [{ ...trip, items }] : [];
  });
  if (!trips.length) return null;
  return (
    <section className="plan-sheet-list">
      <h2>{planCopy.sections.shopping}</h2>
      {trips.map(({ id, title, note, items, low, high }) => (
        <section key={id}>
          <h3>{title}</h3>
          {note && <p>{note}</p>}
          <table>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className="plan-sheet-box" />
                  </td>
                  <td>
                    {item.label}
                    <small>{help(item)}</small>
                  </td>
                  <td>{fmtMoneyRange(item.low, item.high)}</td>
                </tr>
              ))}
              <tr className="plan-sheet-total">
                <td />
                <td>
                  <strong>{copy.toPay}</strong>
                </td>
                <td>
                  <strong>{fmtMoneyRange(low, high)}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      ))}
    </section>
  );
}

interface PrintSheetProps {
  paper: Paper;
  /** What is wrong with the plan, most serious first. */
  fixes: readonly NextStep[];
  /** Cautions that the owner lives with. */
  watched: readonly Issue[];
  list: ShoppingList;
  products: ShopProducts;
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
  paper,
  fixes,
  watched,
  list,
  products,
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
  const level = stocking(design, kb, prefs);
  const bed = bedAmount(design, kb, prefs);
  const { weight } = floorLoad(design, kb);
  const planting = plantingPlan(design, kb, prefs);
  const planning = design.status === "planning";
  const dated = own && !planning;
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
  const plan = (
    <>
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
            ? bed.layers.map((layer) => [
                layer.name,
                bagText(layer, prefs),
                `${fmtVolume(layer.litres, prefs)}, ${fmtWeight(layer.kg, prefs)}`,
              ])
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
          // What a planned tank takes has a page of its own.
          ...(planning
            ? [
                [
                  <strong key="setup">{planCopy.costs.setup}</strong>,
                  fmtMoneyRange(costs.setup.low, costs.setup.high),
                ],
              ]
            : list.trips
                .flatMap((trip) => trip.items)
                .filter((item) => !item.owned)
                .map((item) => [item.label, fmtMoneyRange(item.low, item.high)])),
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
      {/* Water is logged once there is some. Until then the last pages go along to the shop. */}
      {planning ? (
        <ListSheet list={list} products={products} />
      ) : (
        <Table
          title={copy.log}
          head={[copy.date, ...rows.map((r) => planCopy.water.measures[r.measure]), copy.changed]}
          rows={Array.from({ length: EMPTY_LOG_ROWS }, () =>
            Array.from({ length: rows.length + 2 }, () => ""),
          )}
        />
      )}
    </>
  );
  return (
    <div className="plan-sheet hidden print:block" data-paper={paper}>
      <header>
        <h1>{design.name}</h1>
        <p>{copy.made(fmtDate(today))}</p>
      </header>
      {/* A warning can still stop a bad purchase, so it stands before everything else. */}
      {fixes.length > 0 && (
        <Table
          title={planning ? copy.fixFirst : copy.fix}
          rows={fixes.map(({ id, title, detail }) => [<strong key={id}>{title}</strong>, detail])}
        />
      )}
      {watched.length > 0 && (
        <p className="plan-sheet-watched">
          <strong>{copy.watching}:</strong> {watched.map(({ title }) => title).join(". ")}.
        </p>
      )}
      {paper === "list" ? <ListSheet list={list} products={products} /> : plan}
    </div>
  );
}

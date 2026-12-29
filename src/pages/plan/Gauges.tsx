import clsx from "clsx";
import { useMemo } from "react";
import type { CSSProperties } from "react";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import { daysSince } from "../../domain/days";
import { nitrateTarget, parameterWindow } from "../../domain/limits";
import { lowerName } from "../../domain/names";
import type { Preferences, TankDesign } from "../../domain/types";
import { numberFor, unitLabel } from "../../domain/units";
import type { Measure } from "../../domain/readings";
import { PlantFigure, Rolling, SpeciesFigure, TONE_TEXT } from "../../ui";
import { formatMeasure } from "./logic/water";
import type { Health, Reading } from "./logic/water";
import { gaugeFor, LAYER } from "./shared/gauge";
import type { Gauge } from "./shared/gauge";
import { HealthMark } from "./shared/Section";
import "./plan.css";

const copy = planCopy.water;

const VALUE_TONE: Record<Health, string> = {
  good: "text-ink",
  note: "text-ink",
  warn: TONE_TEXT.amber,
  stop: TONE_TEXT.cardinal,
};

/** Custom properties for src/pages/plan/plan.css. */
const place = (vars: Record<`--${string}`, number | string>): CSSProperties =>
  vars as CSSProperties;

/** What the plan counts on until a value has been tested. Nobody can guess ammonia, nitrite or nitrate. */
function planned(measure: Measure, { water }: TankDesign): number | null {
  switch (measure) {
    case "tempC":
    case "ph":
    case "gh":
    case "kh":
      return water[measure];
    default:
      return null;
  }
}

/** The figure of a value without its unit, which is told once beside it. */
function figureOf(measure: Measure, value: number, prefs: Preferences): [string, string] {
  switch (measure) {
    case "tempC":
      return [numberFor("temp", value, prefs), unitLabel("temp", prefs)];
    case "ph":
      return [numberFor("ph", value, prefs), ""];
    case "gh":
    case "kh":
      return [numberFor(measure, value, prefs), unitLabel(measure, prefs)];
    default: {
      const [figure, unit] = formatMeasure(measure, value, prefs).split(" ");
      return [figure, unit];
    }
  }
}

/** The animal or plant that sets a limit, at the edge it sets. */
function Setter({ id, at, above, kb }: { id: string; at: number; above: boolean; kb: Kb }) {
  const animal = kb.speciesById.get(id);
  const plant = animal ? undefined : kb.plantsById.get(id);
  if (!animal && !plant) return null;
  return (
    <span
      className="plan-setter w-28"
      style={place({ "--at": at, "--shift": above ? "-8px" : "calc(100% + 8px)" })}
    >
      {animal && <SpeciesFigure species={animal} className="mx-auto max-h-18 w-full" />}
      {plant && <PlantFigure plant={plant} className="mx-auto max-h-20 w-full" />}
    </span>
  );
}

function Scale({
  gauge,
  row,
  estimate,
  kb,
  prefs,
}: {
  gauge: Gauge;
  row: Reading;
  estimate: number | null;
  kb: Kb;
  prefs: Preferences;
}) {
  const { measure, value, health } = row;
  const { layer, low, high, at } = gauge;
  const edge = (limit: number) => figureOf(measure, limit, prefs)[0];
  const shown = value ?? estimate;
  const now = shown === null ? Number.NaN : at(shown);
  const [figure, unit] = shown === null ? ["", ""] : figureOf(measure, shown, prefs);
  return (
    <div className="plan-scale" aria-hidden>
      {layer !== "none" && (
        <span
          className="plan-layer"
          data-layer={layer}
          style={place({ "--low": LAYER.low, "--high": LAYER.high })}
        />
      )}
      <span className="plan-line" style={place({ "--from": at(gauge.ticks[0]) })} />
      {gauge.ticks.map((tick) => (
        <span key={tick} className="plan-tick" style={place({ "--at": at(tick) })} />
      ))}
      {low !== null && (
        <span className="plan-edge text-sm font-medium text-ink" style={place({ "--at": at(low) })}>
          {edge(low)}
        </span>
      )}
      {high !== null && (
        <span
          className="plan-edge text-sm font-medium text-ink"
          style={place({ "--at": at(high) })}
        >
          {edge(high)}
        </span>
      )}
      {/* They stand outside the layer, and make room for a reading that has left it on their side. */}
      {gauge.highFrom && high !== null && (
        <Setter id={gauge.highFrom} at={at(high)} above={!(now > at(high))} kb={kb} />
      )}
      {gauge.lowFrom && low !== null && (
        <Setter id={gauge.lowFrom} at={at(low)} above={now < at(low)} kb={kb} />
      )}
      {shown !== null && (
        <span className="plan-mark" style={place({ "--at": at(shown) })}>
          <span className="plan-drop" data-planned={value === null ? "" : undefined} />
          <span
            className={clsx(
              "title absolute left-5 -translate-y-1/2 whitespace-nowrap max-xl:hidden",
              value === null ? "text-lg text-ink" : "text-2xl",
              health && VALUE_TONE[health],
            )}
          >
            <Rolling>{figure}</Rolling>
            {unit && (
              <span className="ml-1 font-sans text-sm font-medium tracking-normal text-ink">
                {unit}
              </span>
            )}
          </span>
        </span>
      )}
    </div>
  );
}

/** Who sets the limits, in words, because the pictures at the edges cannot be heard. */
function settersOf({ lowFrom, highFrom }: Gauge, kb: Kb): string | null {
  const names = [...new Set([lowFrom, highFrom])].flatMap((id) => {
    const found = id && (kb.speciesById.get(id) ?? kb.plantsById.get(id));
    return found ? [lowerName(found.name)] : [];
  });
  return names.length ? copy.scale.setBy(names.join(" and ")) : null;
}

function GaugeItem({
  row,
  newest,
  ...scale
}: {
  row: Reading;
  newest: string | null;
  gauge: Gauge;
  estimate: number | null;
  kb: Kb;
  prefs: Preferences;
}) {
  const { measure, value, health, at, meaning } = row;
  const setters = settersOf(scale.gauge, scale.kb);
  const old = at && at !== newest ? copy.olderReading(copy.when(daysSince(at))) : null;
  return (
    <li className="plan-gauge max-xl:pb-6 md:max-xl:grid md:max-xl:grid-cols-[13rem_minmax(0,1fr)_15rem] md:max-xl:items-center md:max-xl:gap-x-6 md:max-xl:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 xl:self-end xl:pr-3 xl:pb-4">
        <h3 className="text-lg leading-snug">{copy.measures[measure]}</h3>
        <span
          className={clsx(
            "title text-lg whitespace-nowrap xl:sr-only",
            health ? VALUE_TONE[health] : "text-silt",
          )}
        >
          {value === null ? copy.noReading : formatMeasure(measure, value, scale.prefs)}
        </span>
      </div>
      <Scale row={row} {...scale} />
      <div className="max-w-[44ch] text-sm xl:pt-4 xl:pr-4 max-md:pt-1">
        {health && health !== "good" && (
          <p className="mb-0.5 flex items-center gap-1.5 font-semibold">
            <HealthMark health={health} className="size-4" />
            <span aria-hidden>{planCopy.words[health]}</span>
          </p>
        )}
        <p className="text-silt">
          {copy.columns.target}: <span className="text-ink">{row.target}</span>
          {value === null && scale.estimate !== null && (
            <span className="xl:sr-only">
              , {copy.scale.estimate(formatMeasure(measure, scale.estimate, scale.prefs))}
            </span>
          )}
          {setters && <span className="sr-only">, {setters}</span>}
          {old && <span className="block">{old}</span>}
        </p>
        {health === "good" && meaning && <p className="mt-0.5 text-silt">{meaning}</p>}
      </div>
    </li>
  );
}

/** Every value on a scale of its own, with what suits these animals in the same place on each. */
export function Gauges({
  design,
  kb,
  prefs,
  rows,
  newest,
}: {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  rows: readonly Reading[];
  /** When the last test was made. */
  newest: string | null;
}) {
  const scales = useMemo(() => {
    const window = parameterWindow(design, kb);
    const target = nitrateTarget(design, kb);
    return rows.map((row) => ({ row, gauge: gaugeFor(row.measure, window, target) }));
  }, [design, kb, rows]);
  const lives = scales.some(({ gauge }) => gauge.lowFrom);
  const guessing = rows.some((r) => r.value === null && planned(r.measure, design) !== null);
  return (
    <>
      <ul className="plan-gauges mt-10">
        {scales.map(({ row, gauge }) => (
          <GaugeItem
            key={row.measure}
            row={row}
            gauge={gauge}
            estimate={planned(row.measure, design)}
            newest={newest}
            kb={kb}
            prefs={prefs}
          />
        ))}
      </ul>
      <p className="mt-6 max-w-[88ch] text-silt">
        {lives && (
          <>
            {copy.scale.band} <span className="max-xl:hidden">{copy.scale.limits}</span>{" "}
          </>
        )}
        {guessing && copy.scale.planned}
      </p>
    </>
  );
}

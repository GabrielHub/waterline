import { useDeferredValue, useMemo, useState } from "react";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import { plannedWaterChange, startMethod } from "../../domain/chemistry";
import { hasBed } from "../../domain/geometry";
import { DIRT_ID } from "../../domain/substrate";
import { nitrateTarget } from "../../domain/limits";
import type { ChemistryAdvice, ChemistryPoint } from "../../domain/chemistry";
import { CLEAR_PPM } from "../../domain/toxins";
import type { Preferences, TankDesign } from "../../domain/types";
import { Checkbox, ChoicePhrase, LineChart, Segmented, useIsPhone } from "../../ui";
import type { ChartLimit } from "../../ui";
import type { Health } from "./logic/water";
import { isTrying, NO_TRIAL, outlook } from "./logic/whatIf";
import type { Line, Start, Trial } from "./logic/whatIf";
import { fmtDay } from "./shared/dates";
import { Section, Status } from "./shared/Section";
import { TrialControls } from "./TrialControls";

const copy = planCopy.forecast;
type Shown = keyof typeof copy.measures;
type Span = keyof typeof copy.spans;
const MEASURES = (Object.keys(copy.measures) as Shown[]).map((value) => ({
  value,
  label: copy.measures[value],
}));
const SPANS = (Object.keys(copy.spans) as Span[]).map((value) => ({
  value,
  label: copy.spans[value],
}));
const METHODS = (Object.keys(copy.methods) as Start["method"][]).map((value) => ({
  value,
  label: copy.methods[value],
}));

const PLACES: Record<Shown, number> = { ammonia: 2, nitrite: 2, nitrate: 0, ph: 1, oxygen: 1 };
const UNIT: Record<Shown, string> = {
  ammonia: " ppm",
  nitrite: " ppm",
  nitrate: " ppm",
  ph: "",
  oxygen: " mg/L",
};

/** Keeps a flat line flat: without this, an axis would zoom in on differences nobody can measure. */
function rangeFor(shown: Shown, points: readonly ChemistryPoint[]): [number, number] {
  const values = points.map((p) => p[shown]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  switch (shown) {
    case "ph":
      return [Math.floor((low - 0.3) * 2) / 2, Math.ceil((high + 0.3) * 2) / 2];
    case "oxygen":
      return [0, Math.max(10, Math.ceil(high))];
    case "nitrate":
      return [0, Math.max(30, high * 1.1)];
    default:
      return [0, Math.max(0.5, high * 1.1)];
  }
}

function Lines({
  title,
  lines,
}: {
  title: string;
  lines: readonly (Line & { action?: string })[];
}) {
  return (
    <section>
      <h3 className="text-xl">{title}</h3>
      <ul className="mt-4 space-y-4">
        {lines.map((line) => (
          <li key={line.text}>
            <Status health={line.tone}>
              {line.text}
              {line.action && <span className="mt-0.5 block text-silt">{line.action}</span>}
            </Status>
          </li>
        ))}
      </ul>
    </section>
  );
}

const RANK: Record<Health, number> = { good: 0, note: 1, warn: 2, stop: 3 };

const worst = <T extends Line>(lines: readonly T[]): T | undefined =>
  [...lines].sort((a, b) => RANK[b.tone] - RANK[a.tone])[0];

/** What lies ahead, in one line. For a new tank, that is the day when animals can move in. */
function ahead(advice: readonly ChemistryAdvice[], running: boolean): Line | undefined {
  if (running) {
    // What is wrong today is already the answer of the water section above.
    const coming = advice.filter((a) => a.day > 0);
    return worst(coming.length ? coming : advice);
  }
  const ready = advice.find((a) => a.id === "cycled");
  return worst(advice)?.tone === "stop" || !ready ? worst(advice) : ready;
}

/** How a new tank gets its bacteria. */
function StartControls({
  start,
  onChange,
  dirted,
}: {
  start: Start;
  onChange: (start: Start) => void;
  dirted: boolean;
}) {
  const now = copy.methodsNow[start.method];
  return (
    <section className="mb-10">
      <h3 className="text-xl">{copy.method}</h3>
      <div className="title mt-3 text-lg leading-8">
        {copy.startSentence}{" "}
        <ChoicePhrase
          label={copy.changeLabel(copy.method, now)}
          options={METHODS}
          value={start.method}
          onChange={(method) => onChange({ ...start, method })}
        >
          {now}
        </ChoicePhrase>
        .
      </div>
      <p className="mt-1.5 max-w-[60ch] text-silt">
        {dirted && `${copy.soilStart} `}
        {dirted && start.method === "fishless" ? copy.soilTest : copy.methodHints[start.method]}
      </p>
      <Checkbox
        className="mt-3"
        label={copy.seeded}
        hint={copy.seededHint}
        checked={start.seeded}
        onChange={(seeded) => onChange({ ...start, seeded })}
      />
    </section>
  );
}

/** The water over the coming weeks, and what a change would do to it. */
export function ForecastSection({
  design,
  kb,
  prefs,
}: {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
}) {
  const running = design.status === "running";
  const narrow = useIsPhone();
  const [trial, setTrial] = useState<Trial>(NO_TRIAL);
  const [start, setStart] = useState<Start>(() => ({
    method: startMethod(design, kb),
    seeded: false,
  }));
  const [shown, setShown] = useState<Shown>(running ? "nitrate" : "ammonia");
  const [span, setSpan] = useState<Span>(running ? "42" : "84");
  // Sliders stay smooth while the model catches up.
  const settled = useDeferredValue(trial);
  const target = nitrateTarget(design, kb);
  const planned = useMemo(() => plannedWaterChange(design, kb), [design, kb]);
  const result = useMemo(
    () => outlook(design, kb, settled, { days: Number(span), start, nitrateTarget: target, prefs }),
    [design, kb, settled, span, start, target, prefs],
  );

  const trying = isTrying(settled) && result.changed !== null;
  const main = trying ? worst(result.lines) : ahead(result.advice, running);
  const both = [...result.planned, ...(result.changed ?? [])];
  const toxin: ChartLimit = { value: CLEAR_PPM, label: copy.limits.toxin(`${CLEAR_PPM} ppm`) };
  const limits: Partial<Record<Shown, ChartLimit>> = {
    ammonia: toxin,
    nitrite: toxin,
    nitrate: { value: target, label: copy.limits.nitrate(`${target} ppm`) },
    oxygen: { value: 5, label: copy.limits.oxygen },
  };
  const limit = limits[shown];
  const values = (points: readonly ChemistryPoint[]): number[] => points.map((p) => p[shown]);
  const number = (value: number): string => `${value.toFixed(PLACES[shown])}${UNIT[shown]}`;
  // The same words as in the heading, since no kit can tell 0 from 1.
  const say = (value: number): string =>
    shown === "nitrate" && value > 0 && value < 1 ? copy.under(number(1)) : number(value);
  const intro = trying
    ? copy.trialIntro
    : running
      ? copy.runningIntro
      : design.status === "cycling"
        ? copy.filledIntro(design.startedAt && fmtDay(design.startedAt))
        : copy.newIntro;

  return (
    <Section
      id="forecast"
      steady
      headline={main?.text.replace(/\.$/, "") ?? copy.whatHappens}
      health={main?.tone}
      detail={<p>{intro}.</p>}
      aside={
        <div className="flex flex-wrap gap-x-4 gap-y-3">
          <Segmented label={copy.measure} options={MEASURES} value={shown} onChange={setShown} />
          <Segmented label={copy.span} options={SPANS} value={span} onChange={setSpan} />
        </div>
      }
    >
      <LineChart
        className="plan-chart mt-8"
        title={copy.chart[shown]}
        x={result.planned.map((p) => p.day)}
        series={[
          { id: "planned", name: copy.planned, values: values(result.planned) },
          ...(result.changed
            ? [{ id: "changed", name: copy.changed, values: values(result.changed) }]
            : []),
        ]}
        limits={limit && [limit]}
        xLabel={copy.day}
        formatX={running ? copy.today : copy.dayN}
        formatY={say}
        formatTick={(value) => String(Math.round(value * 100) / 100)}
        yRange={rangeFor(shown, both)}
        height={narrow ? 280 : 400}
      />
      <div className="mt-10 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div>
          {!running && (
            <StartControls
              start={start}
              onChange={setStart}
              dirted={design.substrateId === DIRT_ID && hasBed(design)}
            />
          )}
          <TrialControls
            design={design}
            kb={kb}
            prefs={prefs}
            trial={trial}
            planned={planned}
            onChange={setTrial}
          />
        </div>
        <div className="space-y-10">
          {trying && <Lines title={copy.whatChanges} lines={result.lines} />}
          <Lines title={copy.whatHappens} lines={result.advice} />
          <p className="max-w-[62ch] text-silt">{copy.footnote}</p>
        </div>
      </div>
    </Section>
  );
}

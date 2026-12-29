import { Fragment, useMemo } from "react";
import { method } from "../../../copy/method";
import type { Kb } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import { LineChart } from "../../../ui";
import { forecastNumbers, freshStart } from "../lib/forecast";
import { figure, rangeOf, reading } from "../lib/numbers";
import { useTankName } from "../lib/tankName";
import { Chapter } from "./Chapter";
import { Table } from "./Table";

const copy = method.forecast;

export function ForecastChapter({ kb }: { kb: Kb }) {
  const design = useDesign();
  const prefs = usePrefs();
  const tankName = useTankName();
  const points = useMemo(() => freshStart(design, kb), [design, kb]);
  const numbers = forecastNumbers(kb, prefs);
  return (
    <Chapter id="forecast" limits={copy.limits}>
      <ol className="grid gap-x-16 gap-y-8 lg:grid-cols-2">
        {Object.entries(copy.steps).map(([key, step], i) => (
          <li key={key} className="flex gap-5">
            <span className="title w-6 shrink-0 text-2xl leading-none" aria-hidden>
              {i + 1}
            </span>
            <p className="max-w-[54ch]">{step}</p>
          </li>
        ))}
      </ol>
      <div>
        <LineChart
          title={copy.chartTitle}
          x={points.map((p) => p.day)}
          series={[
            { id: "ammonia", name: copy.ammonia, values: points.map((p) => p.ammonia) },
            { id: "nitrite", name: copy.nitrite, values: points.map((p) => p.nitrite) },
          ]}
          xLabel={copy.dayLabel}
          formatX={copy.day}
          formatY={(v) => copy.ppm(reading(v))}
          formatTick={figure}
          height={320}
        />
        <p className="mt-4 max-w-[72ch] text-silt">{copy.chartNote(tankName)}</p>
      </div>
      {numbers.length > 0 && (
        <Table
          caption={copy.numbersTitle}
          note={copy.numbersNote}
          columns={["", ""]}
          rows={numbers.map(({ id, label, unit, value, low, high }) => ({
            key: id,
            cells: [
              label,
              <Fragment key="value">
                <span className="title text-xl">{figure(value)}</span>
                {unit}
                <span className="block text-sm text-silt">{rangeOf(low, high)}</span>
              </Fragment>,
            ],
          }))}
        />
      )}
    </Chapter>
  );
}

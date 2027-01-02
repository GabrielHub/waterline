import clsx from "clsx";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import { common } from "../copy/common";
import { nearestIndex, niceTicks, placeLabels, spreadLabels } from "./chartMath";
import { Disclosure } from "./Disclosure";
import { useWidth } from "./hooks";

export interface ChartSeries {
  id: string;
  name: string;
  /** Same length and order as `x`. Null leaves a gap. */
  values: readonly (number | null)[];
}

export interface ChartLimit {
  value: number;
  /** For example "Unsafe above 0.5 ppm". */
  label: string;
}

interface LineChartProps {
  /** Says what the chart shows. Visible above it. */
  title: string;
  x: readonly number[];
  /** Up to five, all in the same unit. Put a quantity with another unit in its own chart. */
  series: readonly ChartSeries[];
  limits?: readonly ChartLimit[];
  /** Heading of the x column in the table: "Day". */
  xLabel: string;
  formatX: (x: number) => string;
  formatY: (value: number) => string;
  /** Number without its unit, for the axis. */
  formatTick?: (value: number) => string;
  /** Fixed vertical range. Defaults to zero and the highest value. */
  yRange?: readonly [number, number];
  height?: number;
  className?: string;
}

const STROKE = [
  "stroke-series-1",
  "stroke-series-2",
  "stroke-series-3",
  "stroke-series-4",
  "stroke-series-5",
];
const FILL = ["fill-series-1", "fill-series-2", "fill-series-3", "fill-series-4", "fill-series-5"];
const SWATCH = [
  "bg-series-1 forced-colors:bg-[CanvasText]",
  "bg-series-2 forced-colors:bg-[Highlight]",
  "bg-series-3 forced-colors:bg-[LinkText]",
  "bg-series-4 forced-colors:bg-[GrayText]",
  "bg-series-5",
];
const TOP = 14;
const BOTTOM = 26;
const LEFT = 40;

function linePath(
  x: readonly number[],
  values: readonly (number | null)[],
  px: (v: number) => number,
  py: (v: number) => number,
) {
  let d = "";
  let pen = false;
  values.forEach((value, i) => {
    if (value === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${px(x[i]).toFixed(1)} ${py(value).toFixed(1)}`;
    pen = true;
  });
  return d;
}

/** True from the first time that a good part of the element is in view. */
function useSeen(ref: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setSeen(true),
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, seen]);
  return seen;
}

/** Lines over time on one axis, with a readout that follows the pointer or the arrow keys. */
export function LineChart({
  title,
  x,
  series,
  limits = [],
  xLabel,
  formatX,
  formatY,
  formatTick = String,
  yRange,
  height = 240,
  className,
}: LineChartProps) {
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [picked, setPicked] = useState<number | null>(null);
  const figure = useRef<HTMLElement>(null);
  const seen = useSeen(figure);

  if (!x.length || !series.length)
    return <p className={clsx("text-silt", className)}>{common.chart.empty}</p>;

  const named = width >= 560 && series.length > 1;
  const right = named ? 112 : 12;
  const numbers = series.flatMap((s) => s.values.filter((v) => v !== null));
  const top = yRange?.[1] ?? Math.max(...numbers, ...limits.map((limit) => limit.value), 0.01);
  const ticks = niceTicks(yRange?.[0] ?? Math.min(0, ...numbers), top);
  const [low, high] = [ticks[0], ticks[ticks.length - 1]];
  const inView = limits.filter(({ value }) => value <= high && value >= low);
  const [first, last] = [x[0], x[x.length - 1]];
  const plotW = Math.max(1, width - LEFT - right);
  const plotH = height - TOP - BOTTOM;
  const px = (v: number) => LEFT + (last === first ? 0 : ((v - first) / (last - first)) * plotW);
  const py = (v: number) => TOP + plotH - ((v - low) / (high - low || 1)) * plotH;

  const at = picked ?? x.length - 1;
  const xTicks = niceTicks(first, last, width < 480 ? 4 : 7).filter((t) => t >= first && t <= last);
  const xLabels = placeLabels(
    xTicks.map((tick) => ({
      at: px(tick),
      text: formatX(tick),
      anchor: tick === first ? "start" : tick === last && !named ? "end" : "middle",
    })),
    width,
  );
  const ends = series.map((s) => s.values.findLast((v) => v !== null) ?? null);
  const labelY = spreadLabels(
    ends.map((v) => (v === null ? TOP + plotH : py(v))),
    16,
    TOP,
    TOP + plotH,
  );

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setPicked(nearestIndex(x.map(px), event.clientX - box.left));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: x.length - 1,
    };
    const next = steps[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setPicked(Math.min(x.length - 1, Math.max(0, next)));
  };

  const cell = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : formatY(value);

  return (
    <figure
      ref={figure}
      data-seen={seen ? "" : undefined}
      className={clsx("wl-chart min-w-0", className)}
      aria-labelledby={`${id}-title`}
    >
      <figcaption id={`${id}-title`} className="title text-lg">
        {title}
      </figcaption>
      {/* Legend and readout in one: it names the lines and shows their values at the marked point. */}
      <div aria-live="polite" className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-base">
        <span className="min-w-16 text-silt">{formatX(x[at])}</span>
        {series.map((s, i) => (
          <span key={s.id} className="flex items-center gap-2">
            <span className={clsx("h-1 w-4 rounded-full", SWATCH[i])} aria-hidden />
            <span className="text-silt">{s.name}</span>
            <span className="font-medium">{cell(s.values[at])}</span>
          </span>
        ))}
        {inView.map((limit) => (
          <span key={limit.label} className="flex items-center gap-2 text-silt">
            <span className="w-4 border-t-[2.5px] border-dotted border-silt" aria-hidden />
            {limit.label}
          </span>
        ))}
      </div>
      <div ref={ref} className="mt-3 [contain:inline-size]">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${title}. ${common.chart.keyboard}`}
            tabIndex={0}
            className="block touch-pan-y rounded-sm outline-offset-4 select-none"
            onPointerMove={onPointerMove}
            onPointerDown={onPointerMove}
            onPointerLeave={() => setPicked(null)}
            onKeyDown={onKeyDown}
            onBlur={() => setPicked(null)}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={LEFT}
                  x2={LEFT + plotW}
                  y1={py(tick)}
                  y2={py(tick)}
                  className="stroke-edge"
                />
                <text
                  x={LEFT - 8}
                  y={py(tick)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-silt text-xs"
                >
                  {formatTick(tick)}
                </text>
              </g>
            ))}
            {xLabels.map(({ at: x, text, anchor }) => (
              <text key={x} x={x} y={height - 6} textAnchor={anchor} className="fill-silt text-xs">
                {text}
              </text>
            ))}
            {inView.map((limit) => (
              <line
                key={limit.label}
                x1={LEFT}
                x2={LEFT + plotW}
                y1={py(limit.value)}
                y2={py(limit.value)}
                strokeWidth={2.5}
                strokeDasharray="1 6"
                strokeLinecap="round"
                className="stroke-silt"
              />
            ))}
            <g className="wl-chart-lines">
              {series.map((s, i) => (
                <path
                  key={s.id}
                  d={linePath(x, s.values, px, py)}
                  fill="none"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  className={STROKE[i]}
                />
              ))}
            </g>
            {named &&
              series.map((s, i) => {
                const end = ends[i];
                if (end === null) return null;
                const x0 = LEFT + plotW;
                return (
                  <g key={s.id} className="wl-chart-ends">
                    <path
                      d={`M${x0 + 3} ${py(end)}L${x0 + 12} ${labelY[i]}h4`}
                      fill="none"
                      className={STROKE[i]}
                      strokeWidth={1}
                      strokeLinecap="round"
                      opacity={0.7}
                    />
                    <text x={x0 + 20} y={labelY[i]} dy="0.32em" className="fill-ink text-xs">
                      {s.name}
                    </text>
                  </g>
                );
              })}
            {picked !== null && (
              <line
                x1={px(x[at])}
                x2={px(x[at])}
                y1={TOP}
                y2={TOP + plotH}
                className="stroke-silt"
              />
            )}
            {series.map((s, i) => {
              const value = s.values[at];
              return value === null || value === undefined ? null : (
                <circle
                  key={s.id}
                  cx={px(x[at])}
                  cy={py(value)}
                  r={5.5}
                  strokeWidth={2.5}
                  className={clsx("wl-chart-ends stroke-paper", FILL[i])}
                />
              );
            })}
          </svg>
        )}
      </div>
      <Disclosure summary={common.chart.table} lazy className="mt-2">
        {/* A window with its own edges, because what is in it scrolls. */}
        <div className="max-h-80 overflow-auto rounded-md bg-(--drop) px-5 pb-3 text-sm">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col" className="sticky top-0 bg-(--drop) pt-4 pb-2 pr-4 font-semibold">
                  {xLabel}
                </th>
                {series.map((s) => (
                  <th
                    key={s.id}
                    scope="col"
                    className="sticky top-0 bg-(--drop) pt-4 pb-2 pr-4 font-semibold"
                  >
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {x.map((v, row) => (
                <tr key={v}>
                  <th scope="row" className="py-1.5 pr-4 font-normal text-silt">
                    {formatX(v)}
                  </th>
                  {series.map((s) => (
                    <td key={s.id} className="py-1.5 pr-4">
                      {cell(s.values[row])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {limits.length > 0 && (
          <ul className="mt-3 text-sm text-silt">
            {limits.map((limit) => (
              <li key={limit.label}>{limit.label}</li>
            ))}
          </ul>
        )}
      </Disclosure>
    </figure>
  );
}

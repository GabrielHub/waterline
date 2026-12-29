import clsx from "clsx";
import type { ReactNode } from "react";
import { usePrefs } from "../../../domain/store";
import { CM_PER_IN } from "../../../domain/units";

/** A dimension line under a picture: as long as what stands above it, with the figure below. */
export function Extent({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={clsx("mt-3 flex min-w-0 flex-col items-center gap-1", className)} aria-hidden>
      <span className="h-1.5 w-full border-x border-b border-rim" />
      <span className="text-sm font-medium whitespace-nowrap">{children}</span>
    </div>
  );
}

interface Steps {
  /** Between two marks, and between two numbers. In the unit on screen. */
  tick: number;
  label: number;
}

const INCHES: readonly Steps[] = [
  { tick: 0.05, label: 0.1 },
  { tick: 0.1, label: 0.5 },
  { tick: 0.25, label: 1 },
  { tick: 0.5, label: 1 },
  { tick: 1, label: 2 },
  { tick: 1, label: 6 },
  { tick: 2, label: 12 },
  { tick: 6, label: 24 },
];
const CENTIMETRES: readonly Steps[] = [
  { tick: 0.05, label: 0.1 },
  { tick: 0.1, label: 0.5 },
  { tick: 0.5, label: 1 },
  { tick: 1, label: 2 },
  { tick: 1, label: 5 },
  { tick: 2, label: 10 },
  { tick: 5, label: 20 },
  { tick: 10, label: 50 },
];
/** From mark to mark and from number to number at least, in px. A handful of numbers is enough to read a size. */
const TICK_PX = 9;
const LABEL_PX = 90;

function stepsFor(pxPerUnit: number, px: number, options: readonly Steps[]): Steps {
  // A ruler with nothing but its 0 measures nothing, so a short one has its number closer.
  const useful = options.filter(
    ({ tick, label }) => tick * pxPerUnit >= TICK_PX && label * pxPerUnit <= px,
  );
  return (
    useful.find(({ label }) => label * pxPerUnit >= LABEL_PX) ??
    useful.at(-1) ??
    options[options.length - 1]
  );
}

interface RulerProps {
  /** What it measures, and how long that is on the screen. */
  lengthCm: number;
  px: number;
  /** Stands beside something, with 0 at the bottom. */
  upright?: boolean;
}

/** A ruler laid against a picture, in the reader's unit. Its marks tell small from large at a glance. */
export function Ruler({ lengthCm, px, upright = false }: RulerProps) {
  const inches = usePrefs().length === "in";
  const perUnit = (px / lengthCm) * (inches ? CM_PER_IN : 1);
  const steps = stepsFor(perUnit, px, inches ? INCHES : CENTIMETRES);
  const marks = Array.from(
    { length: Math.floor(px / perUnit / steps.tick + 1e-6) + 1 },
    (_, i) => ({
      at: i * steps.tick * perUnit,
      value: i * steps.tick,
    }),
  );
  const numbered = (value: number): boolean =>
    Math.abs(value / steps.label - Math.round(value / steps.label)) < 1e-6;
  const line = marks
    .map(({ at, value }) => {
      const long = numbered(value) ? 9 : 5;
      return upright ? `M0 ${-at}h${long}` : `M${at} 0v${long}`;
    })
    .join("");
  return (
    <svg
      width={upright ? 40 : px}
      height={upright ? px : 30}
      className="block overflow-visible fill-ink stroke-ink text-xs"
      aria-hidden
    >
      <g transform={upright ? `translate(0 ${px})` : undefined}>
        <path d={`${upright ? `M0 0V${-px}` : `M0 0H${px}`}${line}`} fill="none" />
        {marks
          .filter(({ value }) => numbered(value))
          .map(({ at, value }) => (
            <text
              key={value}
              x={upright ? 15 : at}
              y={upright ? -at : 25}
              dy={upright ? "0.32em" : undefined}
              textAnchor={upright || value === 0 ? "start" : px - at < 6 ? "end" : "middle"}
              stroke="none"
            >
              {Math.round(value * 10) / 10}
            </text>
          ))}
      </g>
    </svg>
  );
}

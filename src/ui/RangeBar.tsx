import clsx from "clsx";
import { CircleCheck, OctagonX } from "lucide-react";
import { common } from "../copy/common";
import { overlapOf } from "./ranges";

export interface RangeRow {
  id: string;
  name: string;
  range: readonly [number, number];
}

interface RangeBarProps {
  /** What is compared: "Temperature", "pH". */
  label: string;
  rows: readonly RangeRow[];
  /** Ends of the scale. Defaults to the rows with a little room on both sides. */
  min?: number;
  max?: number;
  /** The tank's own value, drawn as a line through every row. */
  value?: number;
  /** One number with its unit. */
  format: (value: number) => string;
  /** A range with its unit. */
  formatRange: (range: readonly [number, number]) => string;
  className?: string;
}

/** Several animals' or plants' tolerances on one scale, with the stretch that suits all of them. */
export function RangeBar({
  label,
  rows,
  min,
  max,
  value,
  format,
  formatRange,
  className,
}: RangeBarProps) {
  if (!rows.length) return null;
  const known = [...rows.flatMap((row) => row.range), ...(value === undefined ? [] : [value])];
  const spread = Math.max(...known) - Math.min(...known) || 1;
  const low = min ?? Math.min(...known) - spread * 0.08;
  const high = max ?? Math.max(...known) + spread * 0.08;
  const at = (v: number) => ((Math.min(high, Math.max(low, v)) - low) / (high - low)) * 100;
  const shared = overlapOf(rows.map((row) => row.range));
  const valueFits =
    value === undefined || (shared !== null && value >= shared[0] && value <= shared[1]);

  return (
    <div className={clsx("min-w-0", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-base">
        <span className="font-medium">{label}</span>
        <span className="flex items-center gap-2">
          {shared ? (
            <CircleCheck className="size-5 text-fern" aria-hidden />
          ) : (
            <OctagonX className="size-5 text-cardinal" aria-hidden />
          )}
          {shared ? common.rangeBar.shared(formatRange(shared)) : common.rangeBar.none}
        </span>
      </div>
      <div className="relative isolate mt-3 grid grid-cols-[minmax(6rem,34%)_1fr] gap-x-4">
        <ul className="contents">
          {rows.map((row, i) => (
            <li key={row.id} className="contents">
              <span
                className="truncate py-1.5 text-base"
                style={{ gridRow: i + 1, gridColumn: 1 }}
                title={row.name}
              >
                {row.name}
              </span>
              <span className="relative" style={{ gridRow: i + 1, gridColumn: 2 }}>
                <span className="sr-only">
                  {common.rangeBar.row(row.name, formatRange(row.range))}
                </span>
                <span
                  title={formatRange(row.range)}
                  className="absolute top-1/2 h-2.5 min-w-2.5 -translate-y-1/2 rounded-full bg-silt forced-colors:bg-[CanvasText]"
                  style={{
                    left: `${at(row.range[0])}%`,
                    width: `${at(row.range[1]) - at(row.range[0])}%`,
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
        <div
          className="pointer-events-none relative -z-10"
          style={{ gridRow: `1 / ${rows.length + 1}`, gridColumn: 2 }}
          aria-hidden
        >
          {shared && (
            <span
              className="absolute inset-y-0 min-w-1 rounded-sm bg-fern/24 forced-colors:border forced-colors:border-dashed"
              style={{ left: `${at(shared[0])}%`, width: `${at(shared[1]) - at(shared[0])}%` }}
            />
          )}
        </div>
        {value !== undefined && (
          <div
            className="pointer-events-none relative"
            style={{ gridRow: `1 / ${rows.length + 1}`, gridColumn: 2 }}
            aria-hidden
          >
            <span
              className={clsx(
                "absolute inset-y-0 w-1 -translate-x-1/2 rounded-full ring-2 ring-paper forced-colors:bg-[Highlight]",
                valueFits ? "bg-ink" : "bg-cardinal",
              )}
              style={{ left: `${at(value)}%` }}
            />
          </div>
        )}
        <div
          className="relative mt-1.5 h-5 text-sm text-silt"
          style={{ gridRow: rows.length + 1, gridColumn: 2 }}
        >
          {value === undefined ? (
            <span className="flex justify-between" aria-hidden>
              <span>{format(low)}</span>
              <span>{format(high)}</span>
            </span>
          ) : (
            <span
              className={clsx(
                "absolute font-medium whitespace-nowrap",
                valueFits ? "text-ink" : "text-cardinal",
              )}
              // Slides the label from left to right aligned along the scale, so it never leaves it.
              style={{ left: `${at(value)}%`, transform: `translateX(-${at(value)}%)` }}
            >
              {common.rangeBar.now(format(value))}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

import clsx from "clsx";
import type { CSSProperties } from "react";
import { common } from "../copy/common";
import { useWidth } from "./hooks";
import { Rolling } from "./Rolling";
import { TONE_FILL } from "./tones";
import type { Tone } from "./tones";

export interface MeterBand {
  /** Upper end of the band. The last band should end at `max`. */
  to: number;
  tone: Tone;
  /** Plain-language reading, for example "safe". */
  label: string;
}

interface MeterProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  /** In order, covering min to max. */
  bands: readonly MeterBand[];
  /** Turns a number into text with its unit. */
  format: (value: number) => string;
  /** A second value that is being considered, drawn as a hollow marker. */
  preview?: number;
  /** Shows the number at each boundary between bands. */
  scale?: boolean;
  hideLabel?: boolean;
  className?: string;
}

/** Room a boundary number needs, px. */
const SCALE_LABEL = 33;

/** One reading on a scale of named bands: ppm, percent, temperature. */
export function Meter({
  label,
  value,
  min = 0,
  max,
  bands,
  format,
  preview,
  scale = false,
  hideLabel = false,
  className,
}: MeterProps) {
  const at = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100;
  const [scaleRef, width] = useWidth<HTMLDivElement>();
  const current = bands.findIndex((band) => value <= band.to);
  const index = current === -1 ? bands.length - 1 : current;
  const band = bands[index];
  const reading = common.meter.reading(format(value), band.label);

  // On a narrow bar two boundaries can be closer than their numbers. The higher one is the limit that matters.
  const boundaries = bands
    .slice(0, -1)
    .filter(
      (b, i, all) =>
        !width || !all[i + 1] || ((at(all[i + 1].to) - at(b.to)) / 100) * width >= SCALE_LABEL,
    );

  return (
    <div className={clsx("min-w-0", className)}>
      <div
        className={clsx(
          "mb-2 flex flex-wrap items-baseline justify-between gap-x-3 text-base",
          hideLabel && "sr-only",
        )}
      >
        <span className="font-medium">{label}</span>
        <span>
          <Rolling prose>{reading}</Rolling>
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={reading}
        className="@container relative h-6"
      >
        <div className="absolute inset-x-0 top-1/2 flex h-2 -translate-y-1/2 gap-1">
          {bands.map((b, i) => (
            <span
              key={b.to}
              className={clsx(
                TONE_FILL[b.tone],
                "h-full rounded-full transition-opacity duration-300 forced-colors:border",
                i === index
                  ? "forced-colors:bg-[Highlight]"
                  : "opacity-35 forced-colors:opacity-100",
              )}
              style={{ width: `${at(b.to) - at(i ? bands[i - 1].to : min)}%` }}
            />
          ))}
        </div>
        {preview !== undefined && (
          <>
            <span
              className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-ink/55"
              style={{
                left: `${at(Math.min(value, preview))}%`,
                width: `${Math.abs(at(preview) - at(value))}%`,
              }}
            />
            <span
              className="wl-reading absolute inset-y-0.5 left-0 w-3 rounded-full border-2 border-ink bg-paper"
              style={{ "--at": at(preview) } as CSSProperties}
            />
          </>
        )}
        <span
          className="wl-reading absolute inset-y-0 left-0 w-1.5 rounded-full bg-ink ring-3 ring-paper forced-colors:bg-[CanvasText]"
          style={{ "--at": at(value) } as CSSProperties}
        />
      </div>
      {scale && (
        <div ref={scaleRef} className="@container relative mt-1.5 h-4.5 text-xs" aria-hidden>
          {boundaries.map((b) => (
            <span
              key={b.to}
              className="absolute whitespace-nowrap"
              style={{
                left: `${at(b.to)}%`,
                // Centred on its mark, but never past either end of the bar.
                transform: `translateX(min(max(-50%, ${-at(b.to)}cqw), ${100 - at(b.to)}cqw - 100%))`,
              }}
            >
              {format(b.to)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

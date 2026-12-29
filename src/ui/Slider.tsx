import clsx from "clsx";
import { useId, useState } from "react";
import type { CSSProperties } from "react";

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Turns the number into words, for the readout and for screen readers. */
  format?: (value: number) => string;
  /** Words under the two ends, for scales without a unit. */
  ends?: [string, string];
  hideLabel?: boolean;
  /** False when words beside it already say the number while it moves. */
  bubble?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Width of the thumb in src/index.css. */
const THUMB = 22;

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format = String,
  ends,
  hideLabel = false,
  bubble = true,
  disabled,
  className,
}: SliderProps) {
  const id = useId();
  const [held, setHeld] = useState(false);
  const fill = max > min ? ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100 : 0;
  // The thumb is inset by its own radius at both ends, so the fill has to be as well.
  const style = { "--fill": `calc(${fill}% + ${(0.5 - fill / 100) * THUMB}px)` } as CSSProperties;
  return (
    <div className={clsx("min-w-0", className)} style={style}>
      <div
        className={clsx(
          "flex flex-wrap items-baseline justify-between gap-x-3 text-sm",
          hideLabel && "sr-only",
        )}
      >
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <output htmlFor={id} className="text-silt">
          {format(value)}
        </output>
      </div>
      <div className="relative">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-valuetext={format(value)}
          onChange={(event) => onChange(event.target.valueAsNumber)}
          onPointerDown={() => setHeld(true)}
          onPointerUp={() => setHeld(false)}
          onPointerCancel={() => setHeld(false)}
          onBlur={() => setHeld(false)}
          className="wl-range block h-9 max-md:h-11 pointer-coarse:h-11"
        />
        {/* A finger covers the thumb, so what it says is above it as well while it is held. */}
        {bubble && (
          <span className="wl-bubble" data-held={held ? "" : undefined} aria-hidden>
            <span className="pane block rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap shadow-float">
              {format(value)}
            </span>
          </span>
        )}
      </div>
      {ends && (
        <div className="flex justify-between text-sm text-silt" aria-hidden>
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      )}
    </div>
  );
}

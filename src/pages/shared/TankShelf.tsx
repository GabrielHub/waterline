import clsx from "clsx";
import { useId } from "react";
import type { TankSpec } from "../../domain/types";
import { Marker } from "../../ui";
import { Name } from "../setup/parts/Options";

export interface ShelfTank {
  id: string;
  size: Pick<TankSpec, "lengthCm" | "heightCm">;
  /** What shops call it. */
  name: string;
  /** Its measurements, and what else helps to choose. */
  facts: readonly string[];
}

/** Share of the height that stays free of water. */
const GAP = 0.08;

/** A tank on the shelf. The one that is picked fills with water. */
function Glass({ size, scale, full }: Pick<ShelfTank, "size"> & { scale: number; full: boolean }) {
  const w = size.lengthCm * scale;
  const h = size.heightCm * scale;
  return (
    <svg
      width={w}
      height={h}
      className="block overflow-visible"
      aria-hidden
      data-chosen-tank={full ? "" : undefined}
    >
      <rect width={w} height={h} className="fill-ink" fillOpacity={0.07} />
      <g
        className="origin-bottom transition-transform duration-900 ease-float [transform-box:fill-box]"
        style={{ transform: `scaleY(${full ? 1 : 0})` }}
      >
        <rect
          y={h * GAP}
          width={w}
          height={h * (1 - GAP)}
          className="fill-ink"
          fillOpacity={0.36}
        />
        <path d={`M0 ${h * GAP}H${w}`} className="stroke-ink" strokeWidth={2} />
      </g>
      <path
        d={`M0 0V${h}H${w}V0`}
        className="fill-none stroke-ink"
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface TankShelfProps {
  legend: string;
  tanks: readonly ShelfTank[];
  /** The id of the one that is picked. */
  value: string | null;
  onChange: (id: string) => void;
  /** Px to the cm. */
  scale: number;
  className?: string;
}

/** Every size at one scale, side by side as in a shop, so that they compare at a glance. */
export function TankShelf({ legend, tanks, value, onChange, scale, className }: TankShelfProps) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{legend}</legend>
      <div
        className={clsx(
          "relative -ml-3.5 grid gap-y-1 pl-3.5 sm:flex sm:flex-wrap sm:items-end sm:gap-x-4 sm:gap-y-7",
          className,
        )}
      >
        <Marker shape="behind" />
        {tanks.map(({ id, size, name: called, facts }) => {
          const on = id === value;
          return (
            <label
              key={id}
              className="relative block min-w-22 cursor-pointer rounded-sm outline-offset-6 transition-[scale] duration-420 ease-press has-focus-visible:outline-2 has-focus-visible:outline-ink active:scale-[0.955] active:duration-60 max-sm:grid max-sm:min-h-14 max-sm:grid-cols-[min(8.5rem,38%)_minmax(0,1fr)] max-sm:items-end max-sm:gap-x-4 max-sm:py-1.5"
            >
              <input
                type="radio"
                name={name}
                value={id}
                checked={on}
                onChange={() => onChange(id)}
                className="absolute inset-0 cursor-[inherit] appearance-none outline-none"
              />
              <Glass size={size} scale={scale} full={on} />
              <span className="block sm:pt-2.5">
                <Name on={on} className="text-lg xl:text-base">
                  {called}
                </Name>
                <span className="flex flex-wrap gap-x-3 text-sm whitespace-nowrap sm:flex-col">
                  {facts.map((fact) => (
                    <span key={fact}>{fact}</span>
                  ))}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

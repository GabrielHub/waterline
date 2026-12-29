import type { ReactNode } from "react";

interface ThermometerProps {
  /** How high the column stands, 0 in the bulb and 1 at the top. */
  share: number;
  /** Lines of the scale from the bottom to the top, with a label or without one. */
  marks: readonly { at: number; label?: ReactNode }[];
}

/** A glass thermometer as it hangs in a tank. Takes the height of its container. Decorative: the words are beside it. */
export function Thermometer({ share, marks }: ThermometerProps) {
  return (
    <span className="relative block h-full w-9" aria-hidden>
      <span className="absolute inset-x-0 top-0 bottom-0 rounded-full border-2 border-ink/70 bg-ink/10" />
      <span className="absolute inset-x-0 top-3 bottom-9 mx-auto w-2 overflow-hidden rounded-full bg-ink/20">
        <span
          className="absolute inset-0 rounded-t-full bg-float transition-transform duration-900 ease-float"
          style={{ transform: `translateY(${((1 - share) * 100).toFixed(1)}%)` }}
        />
      </span>
      <span className="absolute bottom-2.5 left-1/2 size-5 -translate-x-1/2 rounded-full bg-float" />
      <span className="absolute inset-x-0 top-3 bottom-9">
        {marks.map(({ at, label }) => (
          <span
            key={at}
            className="absolute left-full flex h-0 items-center gap-2 text-sm whitespace-nowrap"
            style={{ bottom: `${at * 100}%` }}
          >
            <span className="-ml-3.5 h-[1.5px] w-2 bg-ink" />
            {label && <span className="ml-3">{label}</span>}
          </span>
        ))}
      </span>
    </span>
  );
}

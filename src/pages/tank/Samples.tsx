import { useId } from "react";
import type { ReactNode } from "react";
import { INK } from "./store";
import type { Food, InkColour } from "./store";
import { Marker } from "../../ui";

interface SamplesProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string; picture: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  /** The one that is chosen was pressed once more. */
  onAgain?: () => void;
}

/** A choice between real things: each one lies there with its name, and the marker stands under the chosen one. */
export function Samples<T extends string>({
  label,
  options,
  value,
  onChange,
  onAgain,
}: SamplesProps<T>) {
  const group = useId();
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <div className="relative flex">
        <Marker active="[data-here] > span" />
        {options.map((option) => (
          <label
            key={option.value}
            data-here={option.value === value ? "" : undefined}
            className="give relative flex min-w-0 flex-1 cursor-pointer flex-col items-center rounded-md px-1 has-focus-visible:outline-2 has-focus-visible:outline-ink"
          >
            <input
              type="radio"
              name={group}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              onClick={option.value === value ? onAgain : undefined}
              className="sr-only"
            />
            {option.picture}
            <span className="pb-2 text-sm font-medium max-md:pb-1.5 max-md:text-xs low:pb-1.5 low:text-xs">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const FLAKES = [
  ["M12 22l9-6 8 3-2 8-10 3z", "#c4532a"],
  ["M30 13l8-4 7 5-4 7-9-1z", "#d99a35"],
  ["M42 26l9-5 6 6-6 7-9-2z", "#a83a24"],
  ["M24 33l9-4 7 5-4 6-9 1z", "#7e8f3a"],
  ["M50 12l7-3 4 6-6 4z", "#c97a2b"],
  ["M9 34l6-3 5 4-4 5-6-1z", "#dfae55"],
] as const;
const PELLETS = [
  [16, 34, 5.5],
  [28, 36, 6],
  [40, 34, 5.5],
  [51, 36, 5],
  [22, 25, 5],
  [34, 25.5, 5.6],
  [45, 26, 5],
  [31, 16, 4.6],
] as const;
const WORMS = [
  "M12 34c6-9 11 5 17-3s8-10 14-4",
  "M22 40c7 1 8-8 15-7s8 7 16 2",
  "M16 23c5-6 9 3 15-2s8-8 13-3 6 5 10 0",
] as const;

/** The food as it comes out of the tin. */
const FOOD: Record<Food, ReactNode> = {
  flakes: FLAKES.map(([d, colour]) => (
    <g key={d}>
      <path d={d} fill="#000" opacity="0.16" transform="translate(0.8 1.8)" />
      <path d={d} fill={colour} stroke="#fff" strokeOpacity="0.28" strokeWidth="0.7" />
    </g>
  )),
  pellets: PELLETS.map(([x, y, r]) => (
    <g key={`${x} ${y}`}>
      <circle cx={x} cy={y} r={r} fill="#74401f" />
      <circle cx={x - r * 0.25} cy={y - r * 0.3} r={r * 0.62} fill="#97602f" />
      <circle cx={x - r * 0.35} cy={y - r * 0.4} r={r * 0.2} fill="#d0a06a" />
    </g>
  )),
  wafer: (
    <>
      <ellipse cx="34" cy="31" rx="20" ry="10" fill="#33431f" />
      <ellipse cx="34" cy="26" rx="20" ry="10" fill="#5d7434" />
      <ellipse cx="34" cy="25.4" rx="16.5" ry="7.6" fill="#728b43" />
      <path
        d="M25 23h2m5-2h2m6 2h2m-14 5h2m6 0h2m4-1h2m-20-1h1"
        stroke="#4a5e29"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </>
  ),
  bloodworms: WORMS.map((d) => (
    <g key={d} fill="none" strokeLinecap="round">
      <path d={d} stroke="#8c1420" strokeWidth="3.4" />
      <path d={d} stroke="#e2606a" strokeWidth="1" transform="translate(-0.3 -0.7)" />
    </g>
  )),
};

export const FoodPicture = ({ food }: { food: Food }) => (
  <svg viewBox="4 6 60 40" className="h-14 w-full max-md:h-9 low:h-9" aria-hidden>
    {FOOD[food]}
  </svg>
);

/** A drop of ink hanging in the light. */
export const InkPicture = ({ colour }: { colour: InkColour }) => (
  <svg
    viewBox="0 0 32 40"
    className="h-14 w-full py-1.5 max-md:h-9 max-md:py-1 low:h-9 low:py-1"
    aria-hidden
  >
    <path d="M16 2c1 6 11 13 11 22a11 11 0 0 1-22 0C5 15 15 8 16 2z" fill={INK[colour]} />
    <path
      d="M10 24a6.5 6.5 0 0 0 5 7"
      fill="none"
      stroke="#fff"
      strokeOpacity="0.55"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

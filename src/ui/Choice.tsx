import clsx from "clsx";
import { useId } from "react";
import type { ReactNode } from "react";
import { Marker } from "./Marker";

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** For picking any number of things from a list, or agreeing to something. The whole row reacts. */
export function Checkbox({ checked, onChange, label, hint, disabled, className }: ToggleProps) {
  const id = useId();
  return (
    <label
      className={clsx(
        "group/check flex gap-3 py-1 max-md:min-h-11 pointer-coarse:min-h-11",
        // One line of text sits in the middle of the row, two start at the box.
        !hint && "max-md:items-center pointer-coarse:items-center",
        disabled ? "opacity-45" : "cursor-pointer",
        className,
      )}
    >
      <span className="relative size-6 shrink-0">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-labelledby={`${id}-label`}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="wl-check peer absolute inset-0 cursor-[inherit] appearance-none rounded-[8px] border border-rim bg-glass not-disabled:group-hover/check:border-ink forced-colors:appearance-auto"
        />
        {/* The box fills from its middle, then the tick is drawn from left to right. */}
        <span
          className="wl-check-fill pointer-events-none absolute inset-0 rounded-[8px] bg-ink forced-colors:hidden"
          aria-hidden
        />
        <svg
          viewBox="0 0 24 24"
          className="wl-check-tick pointer-events-none absolute inset-0 fill-none stroke-paper stroke-3 [stroke-linecap:round] [stroke-linejoin:round] forced-colors:hidden"
          aria-hidden
        >
          <path d="m6.5 12.6 3.7 3.7 7.3-8.2" />
        </svg>
      </span>
      <span className="min-w-0">
        <span id={`${id}-label`} className="block text-base leading-6">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="block text-sm text-silt">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}

/** For a setting that takes effect at once. The whole row reacts. */
export function Switch({ checked, onChange, label, hint, disabled, className }: ToggleProps) {
  const id = useId();
  return (
    <label
      className={clsx(
        "group/switch flex min-h-11 items-center justify-between gap-4",
        disabled ? "opacity-45" : "cursor-pointer",
        className,
      )}
    >
      <span className="min-w-0">
        <span id={`${id}-label`} className="block text-base leading-6 font-medium">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="block text-sm text-silt">
            {hint}
          </span>
        )}
      </span>
      <span className="relative h-8 w-13 shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          aria-labelledby={`${id}-label`}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className="wl-switch peer absolute inset-0 cursor-[inherit] appearance-none rounded-full border border-rim bg-glass transition-colors duration-200 checked:border-ink checked:bg-ink"
        />
        <span className="wl-switch-drop pointer-events-none absolute top-1.5 left-1.5 size-5 rounded-full bg-silt peer-checked:bg-paper forced-colors:bg-[ButtonText] forced-colors:peer-checked:bg-[Highlight]" />
      </span>
    </label>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface SegmentedProps<T extends string> {
  /** Names the group. Hidden unless `showLabel` is set. */
  label: string;
  showLabel?: boolean;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  /** Stretches to the full width with equal parts. */
  fill?: boolean;
  /** Full ink for every option, where the ground is restless, as near the surface. */
  bright?: boolean;
  className?: string;
}

/** Two to five choices, all visible, exactly one chosen. */
export function Segmented<T extends string>({
  label,
  showLabel = false,
  options,
  value,
  onChange,
  size = "md",
  fill = false,
  bright = false,
  className,
}: SegmentedProps<T>) {
  const name = useId();
  return (
    // Beside a heading it keeps the width it needs, and the heading gives way.
    <fieldset className={clsx("max-w-full min-w-0 shrink-0", className)}>
      <legend className={showLabel ? "mb-2 text-sm font-medium" : "sr-only"}>{label}</legend>
      <div
        className={clsx(
          // Too many for one line, as with large text, take a second one.
          "relative max-w-full flex-wrap rounded-lg bg-water p-1",
          fill ? "flex" : "inline-flex",
        )}
      >
        <Marker shape="behind" />
        {options.map((option) => (
          <label
            key={option.value}
            data-here={option.value === value ? "" : undefined}
            className={clsx(
              // Positioned, so the hidden input stays with its label instead of widening the page.
              "give relative flex max-w-full min-w-fit cursor-pointer items-center justify-center gap-1.5 rounded-lg text-center font-semibold transition-colors duration-200",
              "outline-offset-0 has-focus-visible:outline-2 has-focus-visible:outline-ink",
              size === "sm"
                ? "min-h-8 text-sm max-md:min-h-11 pointer-coarse:min-h-11"
                : "min-h-10 text-base max-md:min-h-11 pointer-coarse:min-h-11",
              fill ? "flex-1 px-3" : size === "sm" ? "px-3.5" : "px-4.5",
              option.value === value
                ? "text-paper"
                : bright
                  ? "text-ink"
                  : "text-silt hover:text-ink",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.icon}
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

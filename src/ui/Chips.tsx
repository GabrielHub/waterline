import clsx from "clsx";
import { useId } from "react";

interface ChipsProps<T extends string> {
  label: string;
  hideLabel?: boolean;
  options: readonly { value: T; label: string }[];
  value: readonly T[];
  /** In the order of the options, whatever the order of the clicks. */
  onChange: (value: T[]) => void;
  /** Exactly one is on. Without it any number can be. */
  single?: boolean;
}

/** Choices that are all in view, each a drop that fills when it is on. For filters and ready-made values. */
export function Chips<T extends string>({
  label,
  hideLabel = false,
  options,
  value,
  onChange,
  single = false,
}: ChipsProps<T>) {
  const name = useId();
  const press = (pressed: T) =>
    onChange(
      single
        ? [pressed]
        : options
            .map((option) => option.value)
            .filter((v) => (v === pressed ? !value.includes(v) : value.includes(v))),
    );
  return (
    <fieldset className="min-w-0">
      <legend className={hideLabel ? "sr-only" : "mb-2 text-sm font-medium"}>{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const on = value.includes(option.value);
          return (
            <label
              key={option.value}
              className={clsx(
                "give relative flex min-h-9 cursor-pointer items-center rounded-full px-4 py-1.5 text-sm font-medium max-md:min-h-11 pointer-coarse:min-h-11",
                "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
                // Without colours of our own a thick line in the colour of selected things tells which are on.
                "forced-colors:border forced-colors:has-checked:border-3 forced-colors:has-checked:border-[Highlight]",
                on ? "bg-ink text-paper" : "drop",
              )}
            >
              <input
                type={single ? "radio" : "checkbox"}
                name={name}
                checked={on}
                onChange={() => press(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

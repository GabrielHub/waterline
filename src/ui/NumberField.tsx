import clsx from "clsx";
import { useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { common } from "../copy/common";
import { usePrefs } from "../domain/store";
import type { Preferences } from "../domain/types";
import { fromDisplay, toDisplay, unitLabel } from "../domain/units";
import type { Quantity } from "../domain/units";
import { Field, inputClass } from "./Field";
import { parseNumber } from "./numbers";

interface NumberFieldProps {
  label: string;
  /** Metric value. Null shows an empty field. */
  value: number | null;
  /** Called with a metric value while typing, and only when the number is valid and in range. */
  onChange: (value: number) => void;
  /** Called when the field is emptied. Without it, an empty field goes back to the value it had before typing. */
  onClear?: () => void;
  /** Converts between metric and the units the person reads. Leave out for plain numbers. */
  kind?: Quantity;
  /** Suffix for plain numbers, for example "ppm". Not needed with `kind`. */
  unit?: string;
  /** Metric limits. */
  min?: number;
  max?: number;
  /** Arrow key step, in the unit on screen. */
  step?: number;
  hint?: ReactNode;
  optional?: boolean;
  hideLabel?: boolean;
  placeholder?: string;
  className?: string;
}

function rangeError(
  value: number,
  min: number | undefined,
  max: number | undefined,
  show: (v: number) => string,
) {
  const low = min !== undefined && value < min - 1e-6;
  const high = max !== undefined && value > max + 1e-6;
  if (!low && !high) return undefined;
  if (min !== undefined && max !== undefined) return common.field.between(show(min), show(max));
  return low ? common.field.atLeast(show(min ?? 0)) : common.field.atMost(show(max ?? 0));
}

export function NumberField({
  label,
  value,
  onChange,
  onClear,
  kind,
  unit,
  min,
  max,
  step = 1,
  hint,
  optional,
  hideLabel,
  placeholder,
  className,
}: NumberFieldProps) {
  const prefs: Preferences = usePrefs();
  // What is being typed. While it is set it wins over `value`, so "7." is not rewritten to "7".
  const [draft, setDraft] = useState<string | null>(null);
  // Deleting "1500" passes through 150, 15 and 1. An emptied field must not keep the last of them.
  const before = useRef(value);

  const show = (metric: number) =>
    String(kind ? toDisplay(kind, metric, prefs) : Math.round(metric * 100) / 100);
  const toMetric = (shown: number) => (kind ? fromDisplay(kind, shown, prefs) : shown);
  const suffix = unit ?? (kind && kind !== "ph" ? unitLabel(kind, prefs) : undefined);

  const typed = draft === null ? null : parseNumber(draft);
  const error =
    typed === null || draft?.trim() === ""
      ? undefined
      : Number.isNaN(typed)
        ? common.field.notANumber
        : rangeError(toMetric(typed), min, max, show);

  const accept = (text: string) => {
    setDraft(text);
    if (text.trim() === "") {
      if (onClear) onClear();
      else if (before.current !== null) onChange(before.current);
      return;
    }
    const metric = toMetric(parseNumber(text));
    if (!Number.isNaN(metric) && !rangeError(metric, min, max, show)) onChange(metric);
  };

  const nudge = (event: KeyboardEvent<HTMLInputElement>, by: number) => {
    event.preventDefault();
    const from =
      typed !== null && !Number.isNaN(typed) ? typed : value === null ? 0 : Number(show(value));
    const metric = toMetric(from + by * (event.shiftKey ? 10 : 1));
    const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, metric));
    setDraft(show(clamped));
    onChange(clamped);
  };

  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      className={className}
    >
      {(control) => (
        // Three of them side by side on a phone have less room at both ends.
        <span className="@container relative block">
          <input
            {...control}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={placeholder}
            data-settled={draft === null ? "" : undefined}
            value={draft ?? (value === null ? "" : show(value))}
            onChange={(event) => accept(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowUp") nudge(event, step);
              else if (event.key === "ArrowDown") nudge(event, -step);
              else if (event.key === "Enter" && !error) {
                before.current = value;
                setDraft(null);
              }
            }}
            onFocus={() => {
              before.current = value;
            }}
            onBlur={() => {
              if (!error) setDraft(null);
            }}
            className={clsx(
              inputClass,
              "@max-[8rem]:pl-3.5",
              suffix && "pr-16",
              suffix && suffix.length < 4 && "@max-[8rem]:pr-10",
            )}
          />
          {suffix && (
            <span className="pointer-events-none absolute inset-y-0 right-5 flex @max-[8rem]:right-3.5 items-center text-base text-silt">
              {suffix}
            </span>
          )}
        </span>
      )}
    </Field>
  );
}

import clsx from "clsx";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { common } from "../../../copy/common";
import { usePrefs } from "../../../domain/store";
import type { Preferences } from "../../../domain/types";
import { fromDisplay, toDisplay, unitLabel } from "../../../domain/units";
import type { Quantity } from "../../../domain/units";
import { kgToShown, shownToKg, usesPounds } from "../format";
import { parseNumber } from "../../../ui";
import { useHelp } from "./help";

interface NumberPhraseProps {
  /** Names the figure for screen readers, and beside its hint in the line under the sentence. */
  label: string;
  /** Metric value. Null leaves a blank to fill in. */
  value: number | null;
  /** Called with a metric value while typing, and only when the number is valid and in range. */
  onChange: (value: number) => void;
  /** Called when the figure is deleted. Without it, a deleted figure comes back. */
  onClear?: () => void;
  /** Converts between metric and the units the person reads. `weight` is kilograms or pounds. */
  kind?: Quantity | "weight";
  /** Follows a plain number: "ppm", "%". Not needed with `kind`. */
  unit?: string;
  /** Metric limits. */
  min: number;
  max: number;
  /** Arrow key step, in the unit on screen. */
  step?: number;
  /** Said under the sentence while this figure is being changed. */
  hint?: string;
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a));
/**
 * One decimal of a size is enough to read in a sentence. While it is being changed the figure shows all it has.
 * `exact` is the size before any rounding: 3.1496 is 3.1, but 3.15 would be 3.2.
 */
const readable = (exact: number, shown: number): string =>
  String(Math.abs(shown) >= 1 ? Math.round(exact * 10) / 10 : shown);

function scaleOf(kind: NumberPhraseProps["kind"], prefs: Preferences) {
  if (kind === "weight")
    return {
      show: (kg: number) => Math.round(kgToShown(kg, prefs) * 10) / 10,
      exact: (kg: number) => kgToShown(kg, prefs),
      read: (shown: number) => shownToKg(shown, prefs),
      unit: usesPounds(prefs) ? "lb" : "kg",
    };
  if (kind)
    return {
      show: (value: number) => toDisplay(kind, value, prefs),
      exact: (value: number) =>
        kind === "length" || kind === "volume"
          ? value / fromDisplay(kind, 1, prefs)
          : toDisplay(kind, value, prefs),
      read: (shown: number) => fromDisplay(kind, shown, prefs),
      unit: kind === "ph" || kind === "money" ? undefined : unitLabel(kind, prefs),
    };
  return {
    show: (value: number) => Math.round(value * 100) / 100,
    exact: (value: number) => value,
    read: (shown: number) => shown,
    unit: undefined,
  };
}

/** A figure in a sentence that can be typed over. It is as wide as what it says and takes the type around it. */
export function NumberPhrase({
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
}: NumberPhraseProps) {
  const id = useId();
  const prefs = usePrefs();
  const help = useHelp();
  // What is being typed. While it is set it wins over `value`, so "7." is not rewritten to "7".
  const [draft, setDraft] = useState<string | null>(null);
  const [here, setHere] = useState(false);
  /** What was typed last, shown as it was written for as long as it is the value. */
  const [written, setWritten] = useState<string | null>(null);
  // Deleting "1500" passes through 150, 15 and 1. An emptied figure must not keep the last of them.
  const before = useRef(value);
  const entering = useRef(false);

  const scale = scaleOf(kind, prefs);
  const suffix = unit ?? scale.unit;
  const show = (metric: number) => String(scale.show(metric));
  const fits = (metric: number) => metric >= min - 1e-6 && metric <= max + 1e-6;

  const typed = draft === null || draft.trim() === "" ? null : parseNumber(draft);
  const error =
    typed === null
      ? undefined
      : Number.isNaN(typed)
        ? common.field.notANumber
        : fits(scale.read(typed))
          ? undefined
          : common.field.between(show(min), show(max));

  const rest = (): string => {
    if (value === null) return "";
    const asWritten = written === null ? Number.NaN : parseNumber(written);
    if (written !== null && !Number.isNaN(asWritten) && same(scale.read(asWritten), value))
      return written;
    const measured = kind === "length" || kind === "volume" || kind === "weight" || kind === "temp";
    return here || !measured ? show(value) : readable(scale.exact(value), scale.show(value));
  };
  const text = draft ?? rest();

  const accept = (next: string) => {
    setDraft(next);
    if (next.trim() === "") {
      if (onClear) onClear();
      else if (before.current !== null) onChange(before.current);
      return;
    }
    const metric = scale.read(parseNumber(next));
    if (Number.isNaN(metric) || !fits(metric)) return;
    setWritten(next.trim());
    onChange(metric);
  };

  const nudge = (event: KeyboardEvent<HTMLInputElement>, by: number) => {
    event.preventDefault();
    const from =
      typed !== null && !Number.isNaN(typed) ? typed : value === null ? 0 : scale.show(value);
    const metric = scale.read(Math.round((from + by * (event.shiftKey ? 10 : 1)) * 1e4) / 1e4);
    const clamped = Math.min(max, Math.max(min, metric));
    setDraft(show(clamped));
    setWritten(null);
    onChange(clamped);
  };

  // A press puts the cursor somewhere in the figure. The first one takes all of it, so that typing replaces it.
  const release = (event: PointerEvent<HTMLInputElement>) => {
    const { selectionStart, selectionEnd } = event.currentTarget;
    if (entering.current && selectionStart === selectionEnd) event.currentTarget.select();
    entering.current = false;
  };

  // Its name alone would stand right over the large figure and seem to belong to that.
  const helped = error !== undefined || (here && hint !== undefined);
  const { say } = help;
  useEffect(() => {
    say(id, helped ? { label, text: hint, error } : null);
  }, [say, id, label, hint, error, helped]);
  useEffect(() => () => say(id, null), [say, id]);

  return (
    <label
      className={clsx(
        "relative cursor-text rounded-sm outline-offset-3 has-focus-visible:outline-2",
        // As in a Phrase, a finger may land anywhere in the line.
        "pointer-coarse:py-[calc((2.75rem-1.3em)/2)] pointer-coarse:after:bottom-[calc((2.75rem-1.3em)/2)]",
        // A border, because the reader's own colours leave out a background.
        "after:absolute after:inset-x-0 after:bottom-[0.02em] after:border-b-[0.085em] after:opacity-45 hover:after:opacity-100 has-focus-visible:after:opacity-100",
        error && "text-cardinal",
      )}
    >
      <span className="sr-only">
        {label}
        {suffix && ` (${suffix})`}
      </span>
      {kind === "money" && "$"}
      {/* The blank grows with the text in it, which is why the text is there twice. */}
      <span
        data-text={text}
        className="relative inline-block min-w-[1ch] after:invisible after:pr-[0.06em] after:whitespace-pre after:content-[attr(data-text)] data-[text='']:min-w-[2.4em]"
      >
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          size={1}
          value={text}
          aria-describedby={helped ? help.id : undefined}
          aria-invalid={error ? true : undefined}
          onChange={(event) => accept(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp") nudge(event, step);
            else if (event.key === "ArrowDown") nudge(event, -step);
            else if (event.key === "Enter" && !error) {
              before.current = value;
              setDraft(null);
              event.currentTarget.blur();
            }
          }}
          onPointerDown={(event) => {
            entering.current = document.activeElement !== event.currentTarget;
          }}
          onPointerUp={release}
          onFocus={(event) => {
            before.current = value;
            setHere(true);
            if (!entering.current) event.currentTarget.select();
          }}
          onBlur={() => {
            setHere(false);
            if (!error) setDraft(null);
          }}
          className="absolute inset-0 w-full min-w-0 bg-transparent tracking-[inherit] outline-none"
        />
      </span>
      {suffix && `${suffix === "%" ? "" : "\u00a0"}${suffix}`}
    </label>
  );
}

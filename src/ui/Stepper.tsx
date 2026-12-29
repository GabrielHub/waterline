import clsx from "clsx";
import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { common } from "../copy/common";
import { useLatest } from "./hooks";
import { Rolling } from "./Rolling";

interface StepperProps {
  /** What is being counted, for screen readers: "cardinal tetra". */
  what: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  size?: "sm" | "md";
  className?: string;
}

const HOLD_MS = 420;
const FIRST_REPEAT_MS = 140;
const FASTEST_REPEAT_MS = 40;

/**
 * Minus, a count that can be typed, plus. Holding a button keeps counting and speeds up. The count rolls, also when it
 * is changed from somewhere else.
 */
export function Stepper({
  what,
  value,
  onChange,
  min = 0,
  max = 999,
  size = "md",
  className,
}: StepperProps) {
  const latest = useLatest({ value, onChange });
  const timer = useRef(0);
  const held = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);

  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);

  const bump = (by: number) => {
    const next = Math.min(max, Math.max(min, latest.current.value + by));
    if (next === latest.current.value) return false;
    latest.current.onChange(next);
    return true;
  };

  const hold = (by: number) => {
    let wait = FIRST_REPEAT_MS;
    const repeat = () => {
      held.current = true;
      if (!bump(by)) return;
      wait = Math.max(FASTEST_REPEAT_MS, wait * 0.9);
      timer.current = window.setTimeout(repeat, wait);
    };
    held.current = false;
    timer.current = window.setTimeout(repeat, HOLD_MS);
  };

  // The first step waits for the click, so a scroll that starts on a button changes nothing.
  const press = (by: number) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button === 0) hold(by);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (event: MouseEvent) => {
      // A long press on a touch screen would otherwise open the system menu.
      if (held.current) event.preventDefault();
    },
    onClick: ({ detail }: MouseEvent) => {
      // A key press has no `detail`. It counts also after a hold that ended beside the button, which gives no click.
      if (detail === 0 || !held.current) bump(by);
      held.current = false;
    },
  });

  const commit = () => {
    if (draft === null) return;
    const typed = Number.parseInt(draft, 10);
    setDraft(null);
    if (Number.isFinite(typed)) onChange(Math.min(max, Math.max(min, typed)));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") commit();
    else if (event.key === "Escape") setDraft(null);
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      setDraft(null);
      bump(event.key === "ArrowUp" ? 1 : -1);
    }
  };

  const small = size === "sm";
  const button = clsx(
    "pinch flex shrink-0 touch-manipulation items-center justify-center rounded-full text-ink select-none hover:bg-water disabled:pointer-events-none disabled:text-rim max-md:size-11 pointer-coarse:size-11",
    small ? "size-9" : "size-11",
  );
  const figure = clsx("title text-center", small ? "text-lg" : "text-xl");

  return (
    <div
      role="group"
      aria-label={common.stepper.count(what)}
      className={clsx("inline-flex shrink-0 items-center", className)}
    >
      <button
        type="button"
        aria-label={common.stepper.less(what)}
        disabled={value <= min}
        className={button}
        {...press(-1)}
      >
        <Minus className="size-5" strokeWidth={2.25} aria-hidden />
      </button>
      {/* The field is always there for the keyboard and for screen readers. It shows while it has the focus. */}
      <span className={clsx("group/count relative", small ? "w-11" : "w-13")}>
        <input
          inputMode="numeric"
          aria-label={common.stepper.count(what)}
          data-settled={draft === null ? "" : undefined}
          value={draft ?? String(value)}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 4))}
          onFocus={(event) => {
            setTyping(true);
            event.target.select();
          }}
          onBlur={() => {
            setTyping(false);
            commit();
          }}
          onKeyDown={onKeyDown}
          className={clsx(
            figure,
            "block h-9 w-full rounded-full bg-transparent outline-offset-0 max-md:h-11 pointer-coarse:h-11",
            !typing && "opacity-0",
          )}
        />
        {!typing && (
          <span
            className={clsx(
              figure,
              "pointer-events-none absolute inset-0 flex items-center justify-center rounded-full group-hover/count:bg-water",
            )}
            aria-hidden
          >
            <span>
              <Rolling>{value}</Rolling>
            </span>
          </span>
        )}
      </span>
      <button
        type="button"
        aria-label={common.stepper.more(what)}
        disabled={value >= max}
        className={button}
        {...press(1)}
      >
        <Plus className="size-5" strokeWidth={2.25} aria-hidden />
      </button>
    </div>
  );
}

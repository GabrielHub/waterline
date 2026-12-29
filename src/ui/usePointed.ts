import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, PointerEvent } from "react";
import { useLatest } from "./hooks";

const SHOW_MS = 90;
const HIDE_MS = 140;

/** Spread them onto the row. */
export interface PointedHandlers {
  onPointerMove: (event: PointerEvent) => void;
  onPointerLeave: () => void;
  onFocus: () => void;
  onBlur: (event: FocusEvent<HTMLElement>) => void;
}

/**
 * The row of a list that the reader points at or has the focus on, for lists that show it somewhere else: an animal
 * in the drawing of the tank, the level with it.
 *
 * A row counts once the pointer has moved on it, never because the list has moved under a resting pointer. It ends
 * at once when `until` changes, for example the animals of the tank after adding, removing or undoing, or with
 * `clear`. A row that was used that way counts again after the pointer has left it.
 */
export function usePointed<T>(until?: unknown) {
  const [held, setHeld] = useState<{ until: unknown; value: T | null }>({ until, value: null });
  // While rendering, so that the preview goes in the same frame in which the real thing comes.
  if (held.until !== until) setHeld({ until, value: null });
  const newest = useLatest(until);
  const timer = useRef(0);
  const over = useRef<string | null>(null);
  const used = useRef<string | null>(null);

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    used.current = over.current;
  }, []);
  useEffect(() => stop, [until, stop]);

  const clear = useCallback(() => {
    stop();
    setHeld((now) => (now.value === null ? now : { ...now, value: null }));
  }, [stop]);

  const row = useCallback(
    (key: string, value: T): PointedHandlers => {
      const later = (next: T | null) => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(
          () =>
            setHeld((now) => (now.value === next ? now : { until: newest.current, value: next })),
          next === null ? HIDE_MS : SHOW_MS,
        );
      };
      const enter = () => {
        if (over.current === key) return;
        over.current = key;
        if (used.current === key) return;
        used.current = null;
        later(value);
      };
      const leave = () => {
        over.current = null;
        used.current = null;
        later(null);
      };
      return {
        // A finger that scrolls the list points at nothing. Tapping a name focuses it, which counts.
        onPointerMove: (event) => {
          if (event.pointerType !== "touch" && (event.movementX || event.movementY)) enter();
        },
        onPointerLeave: leave,
        onFocus: enter,
        onBlur: (event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) leave();
        },
      };
    },
    [newest],
  );

  return useMemo(() => ({ pointed: held.value, row, clear }), [held.value, row, clear]);
}

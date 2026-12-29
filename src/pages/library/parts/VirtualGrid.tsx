import clsx from "clsx";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Key, ReactNode } from "react";
import { useWidth } from "../../../ui";
import { packRows } from "./packRows";
import type { Box, PackedRow, PackSpec } from "./packRows";

interface VirtualGridProps<T> {
  items: readonly T[];
  /** Px of the picture of an item in this much room. Keep the function until it would answer differently. */
  sizeOf: (item: T, room: number) => Box;
  /** `below` is in rem here, to grow with the text. Keep the function as well. */
  layout: (room: number) => Omit<PackSpec, "room">;
  keyOf: (item: T) => Key;
  /** The picture first, at the size given, and the text under it. */
  render: (item: T, size: Box) => ReactNode;
  /** Called with the items on screen whenever they change. */
  onVisible?: (items: readonly T[]) => void;
  label: string;
}

/** Drawn ahead of the edges of the window, in px. */
const AHEAD = 500;
/** As long as the items take to find their new places. */
const MOVE_MS = 640;

/**
 * The width that the last grid had. Whoever comes back finds the page as long as it was from the first moment, and
 * the browser can put it where it was left.
 */
let known = 0;

const same = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a === b || (a.length === b.length && a.every((item, i) => item === b[i]));

/** Tells other items from the same ones in a new list, and says so for as long as they are on the way. */
function useArrivals<T>(items: readonly T[]): { kept: readonly T[]; moving: boolean } {
  const [kept, setKept] = useState(items);
  const [moving, setMoving] = useState(false);
  if (kept !== items && !same(kept, items)) {
    setKept(items);
    setMoving(true);
  }
  useEffect(() => {
    if (!moving) return;
    const timer = window.setTimeout(() => setMoving(false), MOVE_MS);
    return () => window.clearTimeout(timer);
  }, [moving, kept]);
  return { kept, moving };
}

const rowsNear = (rows: readonly PackedRow[], from: number, to: number): [number, number] => {
  const first = rows.findIndex((row) => row.top + row.height > from);
  const beyond = rows.findIndex((row) => row.top > to);
  return [first < 0 ? rows.length : first, beyond < 0 ? rows.length : beyond];
};

/**
 * A long run of pictures that scrolls with the page and only holds those near the window. Rows are filled like lines
 * of type. When the list changes, whoever stays moves to the new place.
 */
export function VirtualGrid<T>({
  items: given,
  sizeOf,
  layout,
  keyOf,
  render,
  onVisible,
  label,
}: VirtualGridProps<T>) {
  const [box, measured] = useWidth<HTMLDivElement>();
  const room = measured || known;
  useEffect(() => {
    known = measured;
  }, [measured]);
  const { kept: items, moving } = useArrivals(given);
  const [[from, to], setView] = useState<readonly [number, number]>([0, 1200]);
  const { rows, sizes } = useMemo(() => {
    if (room <= 0) return { rows: [], sizes: [] };
    const { below, ...rest } = layout(room);
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const boxes = items.map((item) => sizeOf(item, room));
    return { rows: packRows(boxes, { room, below: below * rem, ...rest }), sizes: boxes };
  }, [items, sizeOf, layout, room]);
  const end = rows.at(-1);
  // Until there is something to show, the foot of the page stays out of sight instead of jumping up and down.
  const height = end ? end.top + end.height : "100dvh";

  const range = useRef<readonly [number, number]>([-1, -1]);
  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current) return;
      const { top } = box.current.getBoundingClientRect();
      const view = [-top - AHEAD, window.innerHeight - top + AHEAD] as const;
      // Scrolling within the same rows changes nothing.
      const near = rowsNear(rows, ...view);
      if (near[0] === range.current[0] && near[1] === range.current[1]) return;
      range.current = near;
      setView(view);
    };
    range.current = [-1, -1];
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [box, rows]);

  const [first, beyond] = rowsNear(rows, from, to);
  const shown = rows.slice(first, beyond);
  const start = shown[0]?.first ?? 0;
  const stop = shown.at(-1)?.end ?? 0;
  useEffect(() => {
    onVisible?.(items.slice(start, stop));
  }, [onVisible, items, start, stop]);

  return (
    <div ref={box} className="relative" style={{ height }}>
      <ul aria-label={label}>
        {shown.flatMap((row) =>
          items.slice(row.first, row.end).map((item, i) => (
            <li
              key={keyOf(item)}
              aria-setsize={items.length}
              aria-posinset={row.first + i + 1}
              className={clsx(
                "absolute top-0 left-0",
                moving &&
                  "transition-[transform,opacity] duration-600 ease-settle starting:opacity-0",
              )}
              style={{
                width: row.widths[i],
                transform: `translate(${row.lefts[i]}px, ${row.top + row.ground - sizes[row.first + i].height}px)`,
              }}
            >
              {render(item, sizes[row.first + i])}
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

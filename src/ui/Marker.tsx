import clsx from "clsx";
import { useLayoutEffect, useRef } from "react";
import { dropAt, pullDrop } from "./drop";
import type { Drop, Edges } from "./drop";
import { everyFrame, isCalm } from "./motion";

type Shape = "under" | "over" | "behind";

interface MarkerProps {
  /** Finds the item it belongs to among those of the list. `[aria-current=page]` suits a row of `NavLink`s. */
  active?: string;
  /**
   * A thin red bar along the bottom or the top edge of the item says where you are. A filled drop `behind` it says what
   * is chosen, and the words on it are `text-paper`.
   */
  shape?: Shape;
}

const BAR = 5;
/** How thin the drop gets when it is pulled long. */
const THIN = 0.5;

function paint(layers: readonly HTMLElement[], drop: Drop, to: Edges, shape: Shape, whole: Edges) {
  const width = drop.right.value - drop.left.value;
  const body = drop.bottom.value - drop.top.value;
  const pulled = THIN + (1 - THIN) * Math.min(1, (to.right - to.left) / Math.max(1, width));
  // A bar gets thinner around its own middle. Behind a word there is less to take away.
  const lost = shape === "behind" ? body * (1 - pulled) * 0.3 : body * (1 - pulled) * 0.5;
  // On its way to another line a bar falls as a narrow drop. Pulled both ways at once it would be a block.
  const slim =
    shape === "behind" || body <= BAR ? 0 : (width - Math.max(BAR * 1.6, (width * BAR) / body)) / 2;
  layers.forEach((layer, rim) => {
    const top = drop.top.value + lost + rim;
    const right = whole.right - drop.right.value + slim + rim;
    const bottom = whole.bottom - drop.bottom.value + lost + rim;
    const left = drop.left.value + slim + rim;
    const sides = [top, right, bottom, left].map((side) => `${side.toFixed(2)}px`).join(" ");
    layer.style.clipPath = `inset(${sides} round 99px)`;
  });
}

/** Keeps the layers on the active item of the list, and lets them run when another one becomes active. */
function follow(root: HTMLElement, list: Element, active: string, shape: Shape): () => void {
  const layers = [...root.children] as HTMLElement[];
  let item: Element | null = null;
  let drop: Drop | null = null;
  let to: Edges | null = null;
  let running = false;
  let halt = () => {};

  const measure = (el: Element): Edges | null => {
    const own = root.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (!own.width || !box.width) return null;
    // A menu that is still opening is smaller on screen than in the layout.
    const zoom = own.width / root.offsetWidth;
    const left = (box.left - own.left) / zoom;
    const top = (box.top - own.top) / zoom;
    const right = left + box.width / zoom;
    const bottom = top + box.height / zoom;
    if (shape === "under") return { left, right, top: bottom - BAR, bottom };
    if (shape === "over") return { left, right, top, bottom: top + BAR };
    return { left, right, top, bottom };
  };
  const draw = () => {
    if (!drop || !to) return;
    const whole = { left: 0, top: 0, right: root.offsetWidth, bottom: root.offsetHeight };
    paint(layers, drop, to, shape, whole);
  };
  const stop = () => {
    halt();
    running = false;
  };
  const update = () => {
    const found = list.querySelector(active);
    const moved = found !== item;
    item = found;
    to = found && measure(found);
    root.style.visibility = to ? "visible" : "hidden";
    if (!to) {
      stop();
      drop = null;
      return;
    }
    if (!drop || isCalm() || (!moved && !running)) {
      stop();
      drop = dropAt(to);
      draw();
    } else if (!running) {
      running = true;
      halt = everyFrame((seconds) => {
        if (!drop || !to) return false;
        running = pullDrop(drop, to, seconds);
        if (!running) drop = dropAt(to);
        draw();
        return running;
      });
    }
  };

  const sizes = new ResizeObserver(update);
  const watch = () => {
    sizes.disconnect();
    for (const el of [list, ...list.children]) sizes.observe(el);
  };
  const changes = new MutationObserver((records) => {
    if (records.some((record) => record.target === list && record.type === "childList")) watch();
    update();
  });
  changes.observe(list, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["data-here", "aria-current", "aria-selected"],
  });
  watch();
  update();
  void document.fonts.ready.then(() => root.isConnected && update());
  return () => {
    stop();
    sizes.disconnect();
    changes.disconnect();
  };
}

/**
 * Shows which item of a list is the one you are at, or the one that is chosen. When another becomes active it runs there and stretches on the
 * way, like a drop pulled along glass.
 *
 * Put it first in a `relative` list, next to `relative` items, and give the active one `data-here`. It watches the
 * list by itself: resizing, wrapping and late fonts need nothing. A row that scrolls sideways needs the list inside it
 * to be as wide as its items (`w-max`).
 */
export function Marker({ active = "[data-here]", shape = "under" }: MarkerProps) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    return root?.parentElement ? follow(root, root.parentElement, active, shape) : undefined;
  }, [active, shape]);
  const layer = "absolute inset-0 forced-color-adjust-none";
  return (
    <span ref={ref} className="pointer-events-none invisible absolute inset-0" aria-hidden>
      {shape === "behind" ? (
        <>
          <span className={clsx(layer, "bg-ink forced-colors:bg-[Highlight]")} />
          <span className={clsx(layer, "bg-ink forced-colors:bg-[Canvas]")} />
        </>
      ) : (
        <span className={clsx(layer, "bg-float forced-colors:bg-[Highlight]")} />
      )}
    </span>
  );
}

import { useLayoutEffect } from "react";
import type { RefObject } from "react";

export type Placement = "top" | "bottom" | "top-start" | "top-end" | "bottom-start" | "bottom-end";

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Placed {
  left: number;
  top: number;
  maxHeight: number;
}

/**
 * Where a floating panel goes beside its anchor. It flips to the other side when that side has more
 * room, and slides sideways to stay on screen.
 */
export function placePanel(
  anchor: Box,
  panel: { width: number; height: number },
  view: { width: number; height: number },
  placement: Placement,
  gap = 6,
  margin = 8,
): Placed {
  const above = anchor.top - gap - margin;
  const below = view.height - (anchor.top + anchor.height) - gap - margin;
  const wantsTop = placement.startsWith("top");
  const room = wantsTop ? above : below;
  const otherRoom = wantsTop ? below : above;
  const onTop = panel.height > room && otherRoom > room ? !wantsTop : wantsTop;

  const maxHeight = Math.max(120, onTop ? above : below);
  const height = Math.min(panel.height, maxHeight);
  const top = onTop ? anchor.top - gap - height : anchor.top + anchor.height + gap;

  const wanted = placement.endsWith("start")
    ? anchor.left
    : placement.endsWith("end")
      ? anchor.left + anchor.width - panel.width
      : anchor.left + anchor.width / 2 - panel.width / 2;
  const left = Math.max(margin, Math.min(wanted, view.width - margin - panel.width));
  return { left, top, maxHeight };
}

/** The largest title hangs this far into the water, px. */
const TITLE_FOOT = 68;

/** The anchor, longer by the way to the foot of the page title when there is room for a panel under that. */
function throughTitle({ left, top, width, height: own }: Box): Box {
  const water = document.querySelector("#main [data-band].deep")?.getBoundingClientRect().top;
  const height = (water ?? -Infinity) + TITLE_FOOT - top;
  const fits = height > own && window.innerHeight - top - height > 240;
  return { left, top, width, height: fits ? height : own };
}

/**
 * Keeps a fixed-position panel beside its anchor while it is open. Give the panel the class `wl-pop`. With `clear` it
 * leaves the title of the page in view, which shows what a choice does.
 */
export function useAnchored(
  anchorRef: RefObject<Element | null>,
  panelRef: RefObject<HTMLElement | null>,
  open: boolean,
  placement: Placement,
  matchWidth = false,
  clear = false,
): void {
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!open || !el) return;
    const update = () => {
      const target = anchorRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const box = clear ? throughTitle(rect) : rect;
      if (matchWidth) el.style.width = `${box.width}px`;
      // Its full height, however little of it shows. Lifting the limit to measure would scroll it back to the top.
      const height = el.scrollHeight + el.offsetHeight - el.clientHeight;
      const at = placePanel(
        box,
        { width: el.offsetWidth, height },
        { width: document.documentElement.clientWidth, height: window.innerHeight },
        placement,
      );
      el.style.left = `${at.left}px`;
      el.style.top = `${at.top}px`;
      el.style.maxHeight = `${at.maxHeight}px`;
      // It grows out of what opened it.
      const from = Math.min(el.offsetWidth, Math.max(0, box.left + box.width / 2 - at.left));
      el.dataset.side = at.top < box.top ? "top" : "bottom";
      el.style.transformOrigin = `${from}px ${at.top < box.top ? "100%" : "0"}`;
      el.style.visibility = "visible";
    };
    update();
    const observer = new ResizeObserver(update);
    if (anchorRef.current) observer.observe(anchorRef.current);
    for (const child of el.children) observer.observe(child);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchorRef, panelRef, open, placement, matchWidth, clear]);
}

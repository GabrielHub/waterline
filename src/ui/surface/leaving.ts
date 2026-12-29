import { useLayoutEffect } from "react";
import type { RefObject } from "react";
import { isCalm } from "../motion";
import { onLevel, levelNow } from "./level";

const GONE_MS = 110;

/** Parts of the page that are out of sight, with their heights. They keep their room and cost nothing. */
type Unseen = [part: HTMLElement, height: number][];

function unseenIn(part: Element, unseen: Unseen): Unseen {
  const window_ = window.innerHeight;
  for (const child of part.children) {
    if (!(child instanceof HTMLElement)) continue;
    const { top, bottom, height } = child.getBoundingClientRect();
    if (height === 0) continue;
    if (bottom < 0 || top > window_) unseen.push([child, height]);
    else if (height > window_ * 0.5) unseenIn(child, unseen);
  }
  return unseen;
}

/** Shows a page that React has taken out for a moment longer, just as it was, over the next one. */
function letGo(page: HTMLElement, height: number, unseen: Unseen, scrolled: number): void {
  for (const [part, tall] of unseen) {
    part.style.contentVisibility = "hidden";
    // With its padding. Any more would press the band over the water together.
    part.style.height = `${tall}px`;
  }
  const [air, water] = page.querySelectorAll<HTMLElement>("[data-band]");
  page.style.height = `${height}px`;
  const layer = document.createElement("div");
  layer.className = "wl-leaving";
  layer.inert = true;
  layer.ariaHidden = "true";
  layer.append(page);
  document.body.append(layer);
  layer.scrollTop = scrolled;
  // The water that is on its way covers and uncovers it, so that its words never lie on the wrong ground.
  const clip = () => {
    const level = levelNow();
    if (level === null) return;
    const { top, bottom } = air.getBoundingClientRect();
    air.style.clipPath = `inset(-5rem 0 ${bottom - level}px)`;
    if (water) water.style.clipPath = `inset(${level - Math.max(top, bottom)}px 0 0)`;
  };
  const quiet = onLevel(clip);
  layer.animate({ opacity: [1, 0] }, { duration: GONE_MS, fill: "forwards" }).onfinish = () => {
    quiet();
    layer.remove();
  };
}

/**
 * The words of a page do not vanish with it: they fade quickly while those of the next page come and the water runs.
 * Not with reduced motion.
 */
export function useLeaving(root: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const page = root.current;
    return () => {
      // React cleans up before it takes the page out, so it can still be measured. Whether it goes is known after.
      if (!page?.isConnected || isCalm()) return;
      const { height } = page.getBoundingClientRect();
      const unseen = unseenIn(page, []);
      const scrolled = window.scrollY;
      queueMicrotask(() => {
        if (!page.isConnected) letGo(page, height, unseen, scrolled);
      });
    };
  }, [root]);
}

const SINK_MS = 400;

/**
 * For a part that goes while its page stays, such as the drawings of an answer: it rises with the water it hangs in
 * and sinks out of sight, instead of being gone in one frame. Not with reduced motion.
 */
export function useSinking(root: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const part = root.current;
    const band = part?.closest<HTMLElement>("[data-band]");
    return () => {
      if (!part?.isConnected || !band || isCalm()) return;
      const { left, top, width } = part.getBoundingClientRect();
      const water = band.getBoundingClientRect();
      queueMicrotask(() => {
        // Taken out with the whole page, it leaves as that does.
        if (part.parentNode || !band.isConnected) return;
        part.inert = true;
        part.ariaHidden = "true";
        part.dataset.leaving = "";
        part.style.cssText += `position: absolute; margin: 0; pointer-events: none; width: ${width}px; left: ${left - water.left}px; top: ${top - water.top}px`;
        band.append(part);
        part.animate(
          { opacity: [1, 0], translate: ["0 0", "0 7rem"] },
          { duration: SINK_MS, easing: "cubic-bezier(0.4, 0, 0.8, 0.7)", fill: "forwards" },
        ).onfinish = () => part.remove();
        // Its words are gone first, because others come up in their place.
        for (const words of part.querySelectorAll("p, button"))
          words.animate({ opacity: [1, 0] }, { duration: GONE_MS, fill: "forwards" });
      });
    };
  }, [root]);
}

import { useLayoutEffect, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import { atOnce } from "../atOnce";
import { useEvening } from "../hooks";
import { levelNow, onLevel } from "../surface/level";
import { waterAt } from "../surface/light";

/**
 * Which layer of the page lies under the header. The header and the bars that dock to it show that layer: they take
 * its colours, and change them in the moment the water passes, whether the page scrolls or the water runs.
 */

export type Stratum = "air" | "deep" | "bed";

interface Under {
  /** The layer behind the middle of the header: its text takes the colours of this one. */
  tone: Stratum;
  /** Its colour there. All of the header takes it, so that no edge ever runs through the text. */
  ground: string;
}

const COLOUR = { air: "var(--c-air)", bed: "var(--c-bed)" } as const;
/** The water gets darker in steps too small to see. */
const STEP_PX = 24;
const AIR: Under = { tone: "air", ground: COLOUR.air };

let under = AIR;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const kindOf = (band: Element): Stratum =>
  band.classList.contains("bed") ? "bed" : band.classList.contains("deep") ? "deep" : "air";

function look(middle: number, evening: boolean): Under {
  const level = levelNow();
  if (level !== null && level > middle) return AIR;
  let found: { tone: Stratum; top: number } | null = null;
  // Water on its way lies over the air it is leaving, so the last one counts.
  for (const band of document.querySelectorAll("#main [data-band], footer[data-band]")) {
    const { top, bottom } = band.getBoundingClientRect();
    if (top <= middle && bottom > middle) found = { tone: kindOf(band), top };
  }
  if (!found) return AIR;
  const { tone, top } = found;
  if (tone !== "deep") return { tone, ground: COLOUR[tone] };
  return { tone, ground: waterAt(Math.round((middle - top) / STEP_PX) * STEP_PX, evening) };
}

/** Keeps watch for the header. Called once, by the header itself. */
export function useStrataWatch(bar: RefObject<HTMLElement | null>, floating: boolean): void {
  const evening = useEvening();
  useLayoutEffect(() => {
    if (floating) return;
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (!bar.current) return;
      // offsetTop, not the rectangle: a bar that is sliding away still belongs to its place.
      const next = look(bar.current.offsetTop + bar.current.offsetHeight / 2, evening);
      if (next.tone === under.tone && next.ground === under.ground) return;
      if (next.tone !== under.tone) atOnce("bars");
      under = next;
      for (const listener of listeners) listener();
    };
    const soon = () => {
      frame ||= requestAnimationFrame(check);
    };
    const main = document.querySelector("#main");
    const sizes = new ResizeObserver(check);
    const changes = new MutationObserver(soon);
    if (main) {
      sizes.observe(main);
      changes.observe(main, { childList: true, subtree: true });
    }
    const quiet = onLevel(check);
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    check();
    return () => {
      quiet();
      sizes.disconnect();
      changes.disconnect();
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      cancelAnimationFrame(frame);
    };
  }, [bar, evening, floating]);
}

export const useTone = (): Stratum =>
  useSyncExternalStore(
    subscribe,
    () => under.tone,
    () => "air",
  );

/** The colour of the header's ground. For whatever continues it. */
export const useGround = (): string =>
  useSyncExternalStore(
    subscribe,
    () => under.ground,
    () => COLOUR.air,
  );

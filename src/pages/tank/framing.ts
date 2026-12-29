import { useLayoutEffect, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import type { View, Words } from "../../sim/api";
import { useIsPhone, useMedia, useUi } from "../../ui";
import { useIntro, useTank } from "./store";
import type { Section } from "./address";

/** Sections of Decorate about something that is not in the tank, which the picture steps back for. */
const AROUND: Partial<Record<Section, View["show"]>> = {
  light: "room",
  room: "room",
  stand: "stand",
};

/**
 * What covers the picture carries `data-covers` with its side. Movements do not count: this is where things come to
 * rest.
 */
function coveredIn(root: HTMLElement): Required<View>["covered"] {
  const covered = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const el of root.querySelectorAll<HTMLElement>("[data-covers]")) {
    if (!el.checkVisibility() || el.closest("[inert]")) continue;
    const px = {
      top: el.offsetTop + el.offsetHeight,
      bottom: root.clientHeight - el.offsetTop,
      left: el.offsetLeft + el.offsetWidth,
      right: root.clientWidth - el.offsetLeft,
    };
    const side = el.dataset.covers as keyof typeof px;
    covered[side] = Math.max(covered[side], px[side]);
  }
  return covered;
}

/** A small screen has no room for a strip over the question box, so the strip takes its place. */
export const useSmall = () => useMedia("(width < 48rem) or (height < 30rem)");

/** A page enlarged to 400%, or a phone held sideways: there is room for one row, and what does not fit scrolls. */
export const useTiny = () => useMedia("(width < 48rem) and (height < 30rem)");

/** In a window this low the title makes room for what stands below it, px. */
export const SHORT = 620;

/** While the sample tank introduces itself, its water line is where the surface of the other pages is. */
export function useLine(): number | null {
  const intro = useIntro();
  const relaxing = useUi((s) => s.chromeHidden);
  const height = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("resize", onChange);
      return () => window.removeEventListener("resize", onChange);
    },
    () => window.innerHeight,
  );
  const decorating = useTank((s) => s.decorating);
  const phone = useIsPhone();
  if (!intro || relaxing || decorating) return null;
  // On a phone so high that the lamp and the picture on the wall go behind the header, and only the title stands over it.
  return Math.round(height * (height < SHORT ? 0.38 : phone ? 0.33 : 0.42));
}

/** Keeps the tank in the part of the window that is free, and shows what is being changed. */
export function useFraming(
  root: RefObject<HTMLElement | null>,
  line: number | null,
  words: Words | null,
): void {
  const sim = useTank((s) => s.sim);
  const decorating = useTank((s) => s.decorating);
  const show = useTank((s) => (s.decorating ? AROUND[s.section] : undefined)) ?? "tank";
  const panel = useTank((s) => s.panel);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !sim?.setView) return;
    const frame = () =>
      sim.setView?.(
        line === null
          ? { show, covered: coveredIn(el) }
          : { show: "surface", covered: coveredIn(el), line, words },
      );
    const sizes = new ResizeObserver(frame);
    sizes.observe(el);
    for (const cover of el.querySelectorAll("[data-covers]")) sizes.observe(cover);
    frame();
    return () => sizes.disconnect();
  }, [root, sim, line, words, show, decorating, panel]);
}

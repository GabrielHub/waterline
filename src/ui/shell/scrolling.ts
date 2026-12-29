import { useEffect } from "react";
import type { ComponentProps } from "react";
import type { ScrollRestoration } from "react-router";

/** Where the router keeps the scroll positions of this tab. */
export const PLACES_KEY = "waterline-places";
/** A page that has not got its height by then has changed meanwhile. */
const PATIENCE_MS = 8000;

type KeyOf = NonNullable<ComponentProps<typeof ScrollRestoration>["getKey"]>;

/** The first page of a visit has no key of its own, so it goes by its path. */
export const placeKey: KeyOf = ({ key, pathname }) => (key === "default" ? pathname : key);

function readPlaces(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(PLACES_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

const [arrival] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
const again = arrival !== undefined && arrival.type !== "navigate";
/** Where this page was when it was last left. Read before the router does, which writes over it. */
const place = ((): number | undefined => {
  const places = readPlaces();
  const key = (window.history.state as { key?: string } | null)?.key ?? window.location.pathname;
  if (again) return places[key];
  // Somebody typed the address or followed a link to it: that starts at the top.
  delete places[key];
  try {
    sessionStorage.setItem(PLACES_KEY, JSON.stringify(places));
  } catch {
    // Without storage there are no places to go back to either.
  }
  return undefined;
})();

/**
 * A page that is loaded again gets back to its place as soon as it is high enough, which is only after its data has
 * arrived. The router tries once, before that. Whoever scrolls in the meantime goes first.
 */
export function useSamePlace(): void {
  useEffect(() => {
    const main = document.querySelector("#main");
    if (!main || !place || window.location.hash) return;
    let on = true;
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const stop = () => {
      on = false;
      sizes.disconnect();
      window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, stop);
    };
    const sizes = new ResizeObserver(() => {
      const { scrollHeight, clientHeight } = document.documentElement;
      if (!on || scrollHeight - clientHeight < place) return;
      window.scrollTo({ top: place, behavior: "instant" });
      stop();
    });
    const timer = window.setTimeout(stop, PATIENCE_MS);
    for (const name of events) window.addEventListener(name, stop, { passive: true });
    sizes.observe(main);
    return stop;
  }, []);
}

import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";
import { settled } from "../../../data/settled";
import { isCalm } from "../../../ui";

/** How long the parts above a target may still find their height after the page was opened, ms. */
const SETTLING = 2500;
const TOUCHED = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
/** Heights of the window that a dive passes through. Whatever lies further away is skipped. */
const DEPTH = 0.8;

/**
 * Keeps the target in its place while the title, the charts and the drawings above it are measured, and while the water
 * comes to rest. Ends as soon as the reader does anything.
 */
function hold(target: HTMLElement): () => void {
  const until = performance.now() + SETTLING;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of TOUCHED) window.removeEventListener(type, stop);
  };
  const align = () => {
    target.scrollIntoView({ behavior: "instant" });
    if (performance.now() < until) frame = requestAnimationFrame(align);
    else stop();
  };
  for (const type of TOUCHED) window.addEventListener(type, stop, { passive: true });
  align();
  return stop;
}

/** The way starts near its end, so that no screen full of half-drawn parts rushes by. */
function dive(target: HTMLElement | null): void {
  const way = target ? target.getBoundingClientRect().top : -window.scrollY;
  const near = window.innerHeight * DEPTH;
  if (!isCalm() && Math.abs(way) > near * 2)
    window.scrollBy({ top: way - Math.sign(way) * near, behavior: "instant" });
  if (!target) {
    window.scrollTo({ top: 0 });
    return;
  }
  target.scrollIntoView();
  target.focus({ preventScroll: true });
}

/**
 * Moves the page to the part that the address names: at once when the page is opened there, else in one dive. The router
 * scrolls to a hash too, whatever a link asks for, and does it the way the document says. So that is set as well.
 */
export function useDive(): void {
  const { hash, key } = useLocation();
  const back = useNavigationType() === "POP";
  const opened = useRef(key);
  // Not before the page has been opened, and not one moment longer than it is shown: other pages open at their top.
  useEffect(() => {
    if (!isCalm()) document.documentElement.style.scrollBehavior = "smooth";
  }, []);
  useLayoutEffect(
    () => () => {
      document.documentElement.style.scrollBehavior = "";
    },
    [],
  );
  // Pictures further down wait until this screen is complete, but not until somebody dives to them.
  useEffect(() => {
    let live = true;
    void settled().then(() => {
      if (!live) return;
      for (const image of document.querySelectorAll<HTMLImageElement>("#main img[loading=lazy]"))
        image.loading = "eager";
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    const first = opened.current === key;
    const target = document.getElementById(hash.slice(1));
    if (first) return target ? hold(target) : undefined;
    if (target || (!hash && !back)) dive(target);
  }, [hash, key, back]);
}

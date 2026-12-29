import { useEffect, useLayoutEffect, useRef } from "react";
import { useEvening } from "../hooks";
import { everyFrame, isCalm } from "../motion";
import { useUi } from "../settings";
import { Pace } from "./pace";
import { lastLevel, reportLevel } from "./level";
import { runWater, stopWater, takeUp } from "./run";
import { getSea, REACH } from "./sea";
import { isStirred, onSurface, resizeSurface, stirring, surfacePath, sway } from "./surface";

/** Light under a still surface changes slowly, so half the frames are enough for it. */
const AMBIENT_S = 1 / 30;
/** Changes of the level that follow each other this fast are one thing opening or closing, ms. */
const GRADUAL_MS = 70;
/** The time of day of the first frame. Any moment will do, but not the start: there all noise lines up. */
const EPOCH = 40;

/** A computer that cannot keep up gets a coarser picture, which water forgives. Not when the reader chose one. */
const pace = new Pace();
const DETAIL = { low: 0.5, medium: 0.8, high: 1, ultra: 1.25, auto: 1 } as const;

/**
 * Fills a `deep` band with water and lets its surface be the top edge of the band. Goes first in the band, whose
 * content needs `relative`. One per page: Page puts it there.
 */
export function WaterSurface() {
  const host = useRef<HTMLDivElement>(null);
  const hold = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);
  const body = useRef<SVGPathElement>(null);
  const evening = useEvening();
  const quality = useUi((s) => s.quality);

  // Where the water stands, and how it gets there from the page before.
  useLayoutEffect(() => {
    const band = host.current?.parentElement;
    const air = band?.previousElementSibling;
    if (!band) return;
    let width = 0;
    let height = 0;
    let changed = -Infinity;
    const draw = () => {
      const d = surfacePath();
      line.current?.setAttribute("d", d);
      body.current?.setAttribute("d", `${d}L${width} ${REACH}L0 ${REACH}Z`);
    };
    const measure = () => {
      width = document.documentElement.clientWidth;
      height = air?.clientHeight ?? 0;
      resizeSurface(width);
    };
    const level = () => reportLevel(band.getBoundingClientRect().top);
    const quiet = onSurface(draw);
    const sizes = new ResizeObserver(() => {
      const before = { width, height };
      measure();
      if (width !== before.width) {
        stopWater();
        level();
      } else if (height !== before.height) {
        const now = performance.now();
        takeUp(band, now - changed < GRADUAL_MS);
        changed = now;
      }
    });

    // The router sets the scroll position in an effect after this one, and the level depends on it.
    let gone = false;
    queueMicrotask(() => {
      if (gone) return;
      const from = lastLevel();
      measure();
      if (from === null) level();
      else runWater(band, from);
      draw();
      sizes.observe(document.documentElement);
      if (air) sizes.observe(air);
    });

    let before = window.scrollY;
    const onScroll = () => {
      const y = band.getBoundingClientRect().top;
      reportLevel(y);
      const moved = window.scrollY - before;
      before = window.scrollY;
      // Moving the page nudges the water, while its surface can be seen.
      if (y > 0 && y < window.innerHeight && Math.abs(moved) > 6)
        sway(Math.max(-24, Math.min(24, moved * 0.5)));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      gone = true;
      quiet();
      stopWater();
      sizes.disconnect();
      window.removeEventListener("scroll", onScroll);
      reportLevel(null);
    };
  }, []);

  // The picture of the water: one canvas that stays in view while its band scrolls by.
  useEffect(() => {
    const box = host.current;
    const place = hold.current;
    const band = box?.parentElement;
    const sea = getSea();
    if (!box || !place || !band || !sea) return;
    sea.canvas.className = "absolute inset-0 block size-full";
    place.append(sea.canvas);
    let visible = true;
    let waited = 0;
    const paint = (time: number) => {
      const top = place.getBoundingClientRect().top - band.getBoundingClientRect().top;
      const drawn = sea.draw(
        { top, windowWidth: document.documentElement.clientWidth, time, evening },
        quality === "auto" ? pace.detail : DETAIL[quality],
      );
      box.dataset.lit = String(drawn);
    };
    const still = () => paint(EPOCH);
    if (isCalm()) {
      still();
      const events = ["scroll", "resize"] as const;
      for (const name of events) window.addEventListener(name, still, { passive: true });
      return () => {
        for (const name of events) window.removeEventListener(name, still);
      };
    }
    let stop: (() => void) | null = null;
    const run = () => {
      stop ??= everyFrame((seconds, now) => {
        waited += seconds;
        if (isStirred() || waited >= AMBIENT_S) {
          waited = 0;
          paint(EPOCH + now / 1000);
        }
        pace.frame(seconds);
        return true;
      });
    };
    const rest = () => {
      stop?.();
      stop = null;
    };
    const update = () => (visible && !document.hidden ? run() : rest());
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    seen.observe(box);
    document.addEventListener("visibilitychange", update);
    paint(EPOCH + performance.now() / 1000);
    update();
    return () => {
      rest();
      seen.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [evening, quality]);

  useEffect(
    () => stirring(() => host.current?.parentElement?.getBoundingClientRect().top ?? -999),
    [],
  );

  return (
    <div
      ref={host}
      aria-hidden
      // Longer than its band, under whatever comes next: water that rises over its mark lifts nothing off the ground.
      className="wl-sea pointer-events-none absolute inset-x-0 -bottom-32 z-0 overflow-clip print:hidden"
      style={{ top: -REACH }}
    >
      <div ref={hold} className="sticky top-0 h-lvh" />
      <svg className="absolute inset-x-0 top-0 block w-full" style={{ height: REACH * 2 }}>
        <g transform={`translate(0 ${REACH})`}>
          {/* Only seen where the browser cannot draw the water. */}
          <path ref={body} className="wl-sea-plain" fill="var(--shallow)" />
          <path ref={line} fill="none" stroke="var(--ink)" strokeOpacity={0.45} />
        </g>
      </svg>
    </div>
  );
}

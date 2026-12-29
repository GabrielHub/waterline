import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import type { Species } from "../../../data";
import { SpeciesFigure, useReducedMotion } from "../../../ui";
import { everyFrame, isCalm, pull, SPRING } from "../../../ui/motion";
import type { Moving } from "../../../ui/motion";
import { makePortrait } from "../../../ui/shoal/paint";
import type { Portrait } from "../../../ui/shoal/paint";

interface SwimmingProps {
  species: Species;
  /** Its picture, or null when there is only a drawing. */
  photo: string | null;
  /** Size on the page in px. */
  width: number;
  height: number;
  /** `hovers` in open water, `rests` on the bottom with a flick of the tail now and then, or stays `still`. */
  manner: "hovers" | "rests" | "still";
  /** Changes whenever something startles it. */
  startled: number;
}

/** Room around the animal for its movements, px. */
const BLEED = 40;
/** How far the wave of the body is along at the tail, in radians. */
const WAVE = 3.4;
/** Px per second a startled animal shoots forward with. */
const DART = -620;

/**
 * Draws the animal with a wave running along its body, towards and away from us: seen from the side its slices get
 * narrower and wider. Whole pixels of the canvas side by side, so that no seam shows in a thin fin.
 */
function paintLarge(
  c: CanvasRenderingContext2D,
  { picture }: Portrait,
  beat: number,
  bend: number,
  x: number,
  y: number,
  step: number,
): void {
  const { width, height } = picture;
  let from = 0;
  let to = Math.round(x);
  while (from < width) {
    const along = from / width;
    const angle = Math.sin(beat - along * WAVE) * (0.08 + 0.92 * along * along) * bend;
    const wide = Math.min(step / Math.cos(angle), width - from);
    const tall = height * (1 + Math.sin(angle) * 0.06);
    c.drawImage(picture, from, 0, wide, height, to, y + (height - tall) / 2, step, tall);
    from += wide;
    to += step;
  }
}

/** One animal, large and alive. It keeps its place, and darts forward when it is touched. */
export function Swimming({ species, photo, width, height, manner, startled }: SwimmingProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dart = useRef<Moving>({ value: 0, speed: 0 });
  const calm = useReducedMotion();
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  const alive = manner !== "still" && !calm;
  const detail = Math.min(2, window.devicePixelRatio || 1);

  useEffect(() => {
    if (!alive || width < 2) return;
    let here = true;
    void makePortrait({ photo, species }, width, height, detail).then(
      (made) => here && setPortrait(made),
    );
    return () => {
      here = false;
    };
  }, [alive, photo, species, width, height, detail]);

  useEffect(() => {
    const paper = canvas.current;
    const c = paper?.getContext("2d");
    if (!alive || !portrait || !paper || !c) return;
    paper.width = Math.round((width + BLEED * 2) * detail);
    paper.height = Math.round((height + BLEED * 2) * detail);
    let time = 3;
    let beat = 0;
    const paint = () => {
      const away = dart.current;
      const effort = Math.min(1, Math.abs(away.speed) / 260);
      // Bottom animals sit still most of the time.
      const awake = manner === "hovers" ? 1 : Math.max(0, Math.sin(time * 0.4) * 2.4 - 1.4);
      const bend = Math.max(effort * 0.8, awake * (manner === "hovers" ? 0.34 : 0.26));
      const bob = manner === "hovers" ? Math.sin(time * 0.62) * 4 + Math.sin(time * 1.07) * 2 : 0;
      const edge = BLEED * detail;
      c.clearRect(0, 0, paper.width, paper.height);
      paintLarge(c, portrait, beat, bend, edge, edge + bob * detail, Math.round(2 * detail));
      paper.style.transform = `translateX(${away.value.toFixed(2)}px)`;
    };
    paint();
    let stop: (() => void) | null = null;
    const run = () => {
      stop ??= everyFrame((seconds) => {
        time += seconds;
        beat += seconds * (1.9 + Math.min(17, Math.abs(dart.current.speed) / 22));
        pull(dart.current, 0, SPRING.float, seconds);
        paint();
        return true;
      });
    };
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) return run();
      stop?.();
      stop = null;
    });
    seen.observe(paper);
    return () => {
      stop?.();
      seen.disconnect();
    };
  }, [alive, portrait, width, height, detail, manner]);

  const startle = () => {
    if (alive && !isCalm()) dart.current.speed = DART;
  };
  const first = useRef(startled);
  useEffect(() => {
    if (first.current === startled) return;
    first.current = startled;
    dart.current.speed = DART * 0.5;
  }, [startled]);

  const live = alive && portrait !== null;
  return (
    <div className="relative" style={{ width, height }} onPointerDown={startle}>
      <SpeciesFigure
        species={species}
        decorative
        className={clsx("size-full", live && "opacity-0 print:opacity-100")}
      />
      {live && (
        <canvas
          ref={canvas}
          aria-hidden
          className="pointer-events-none absolute max-w-none print:hidden"
          style={{
            left: -BLEED,
            top: -BLEED,
            width: width + BLEED * 2,
            height: height + BLEED * 2,
          }}
        />
      )}
    </div>
  );
}

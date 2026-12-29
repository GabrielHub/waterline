import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { useReducedMotion } from "../hooks";

/** Everything in cm; y grows downwards from the tank floor at 0, as in the drawing. */
interface WaterlineOptions {
  line: RefObject<SVGPathElement | null>;
  body: RefObject<SVGPathElement | null>;
  lengthCm: number;
  levelCm: number;
  /** The surface moves when this changes. Bigger differences in `load` make bigger waves. */
  load: number;
}

const GRAVITY = 981;
const DECAY_S = 0.75;
/** Water climbs the glass by about 2 mm over its capillary length of 2.7 mm. */
const MENISCUS_CM = 0.22;
const CAPILLARY_CM = 0.27;

/** Period of a standing wave in a tank, from linear wave theory. Long tanks slosh slowly, small ones quickly. */
export function sloshRate(mode: number, lengthCm: number, depthCm: number): number {
  const k = (mode * Math.PI) / lengthCm;
  return Math.sqrt(GRAVITY * k * Math.tanh(k * depthCm));
}

export function surfacePath(
  lengthCm: number,
  levelCm: number,
  heightAt: (x: number) => number,
): string {
  const steps = 72;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    // Denser near the glass, where the meniscus bends.
    const x = (lengthCm * (1 - Math.cos((Math.PI * i) / steps))) / 2;
    const climb =
      MENISCUS_CM * (Math.exp(-x / CAPILLARY_CM) + Math.exp(-(lengthCm - x) / CAPILLARY_CM));
    d += `${i ? "L" : "M"}${x.toFixed(2)} ${(-levelCm - heightAt(x) - climb).toFixed(3)}`;
  }
  return d;
}

/** Draws the surface, and lets it slosh and settle whenever the stock or the water level changes. */
export function useWaterline({ line, body, lengthCm, levelCm, load }: WaterlineOptions): void {
  const still = useReducedMotion();
  const last = useRef({ load, levelCm, lengthCm });

  useEffect(() => {
    const before = last.current;
    last.current = { load, levelCm, lengthCm };

    const draw = (level: number, heightAt: (x: number) => number) => {
      const d = surfacePath(lengthCm, level, heightAt);
      line.current?.setAttribute("d", d);
      body.current?.setAttribute("d", `${d}L${lengthCm} 0L0 0Z`);
    };
    const rest = () => draw(levelCm, () => 0);

    const changed = Math.abs(load - before.load) + Math.abs(levelCm - before.levelCm) * 0.4;
    if (still || changed === 0 || lengthCm !== before.lengthCm) {
      rest();
      return;
    }

    const height = Math.min(0.9, 0.28 + changed * 0.05);
    const modes = [
      { n: 1, share: 0.55 },
      { n: 2, share: 0.3 },
      { n: 5, share: 0.15 },
    ].map((m) => ({
      ...m,
      k: (m.n * Math.PI) / lengthCm,
      rate: sloshRate(m.n, lengthCm, Math.max(1, levelCm)),
    }));
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.max(0, (now - start) / 1000);
      const fade = Math.exp(-t / DECAY_S);
      if (fade < 0.015) {
        rest();
        return;
      }
      const level = levelCm + (before.levelCm - levelCm) * Math.exp(-t / 0.18);
      const swing = modes.map((m) => height * m.share * fade * Math.sin(m.rate * t));
      draw(level, (x) => modes.reduce((sum, m, i) => sum + swing[i] * Math.cos(m.k * x), 0));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [line, body, lengthCm, levelCm, load, still]);
}

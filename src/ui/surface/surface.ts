import { everyFrame, isCalm } from "../motion";
import { Wave } from "./wave";

/**
 * The one water surface of the window. Whatever touches the water calls `disturb`, whatever draws it listens.
 * It runs only while it moves.
 */
const wave = new Wave();
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

const announce = () => {
  for (const listener of listeners) listener();
};

function wake(): void {
  if (stop || listeners.size === 0) return;
  stop = everyFrame((seconds) => {
    const moving = wave.advance(seconds);
    announce();
    if (!moving) stop = null;
    return moving;
  });
}

/**
 * Something touches the water at `x`, in px from the left of the window. `strength` is how fast the water is pushed
 * down in px per second: 40 is a fingertip, 200 a fish dropping in. Negative values lift it.
 */
export function disturb(x: number, strength: number, radius = 28): void {
  if (isCalm()) return;
  wave.push(x, strength, radius);
  wake();
}

/** Something wide lands: the water goes down under all of it and is thrown up at its two ends. */
export function slap(left: number, width: number, strength: number): void {
  disturb(left + width / 2, strength, width * 0.42);
  for (const end of [left, left + width]) disturb(end, strength * -0.7, 18);
}

/** How near a pointer has to pass to stir the water, in px. */
const TOUCH = 22;

/**
 * Lets a pointer stir the water where it crosses the surface, and a press push it down. `level` says where the surface
 * is in the window. Returns a way to stop.
 */
export function stirring(level: () => number): () => void {
  let last: { x: number; y: number } | null = null;
  const onMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    if (last && Math.abs(event.clientY - level()) < TOUCH) {
      const down = event.clientY - last.y;
      const along = Math.abs(event.clientX - last.x);
      disturb(event.clientX, Math.max(-70, Math.min(70, down * 5 + along * 0.7)), 16);
    }
    last = { x: event.clientX, y: event.clientY };
  };
  const onDown = (event: PointerEvent) => {
    if (Math.abs(event.clientY - level()) < TOUCH * 1.6) disturb(event.clientX, 150, 22);
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });
  return () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
  };
}

/** The whole surface sways once. */
export function sway(strength: number): void {
  if (isCalm()) return;
  wave.tilt(strength);
  wake();
}

/** Height of the surface at x, in px below its resting level. */
export const surfaceAt = (x: number): number => wave.at(x);
export const surfaceSlope = (x: number): number => wave.slope(x);
/** All columns from left to right, for drawing. Not a copy. */
export const surfaceHeights = (): Float32Array => wave.heights;
export const surfacePath = (): string => wave.path();
/** Whether something is still moving the water. */
export const isStirred = (): boolean => stop !== null;

/** Tells `listener` about every change of shape. */
export function onSurface(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || !stop) return;
    stop();
    stop = null;
    wave.still();
  };
}

export function resizeSurface(width: number): void {
  wave.resize(width);
  announce();
}

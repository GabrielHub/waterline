/** Movement of the interface. docs/design.md says when each is used; the CSS counterparts are in src/index.css. */

export interface SpringSpec {
  /** Pull towards the target, 1/s². */
  stiffness: number;
  /** Resistance, 1/s. */
  damping: number;
}

export const SPRING = {
  /** Answers a finger: quick, with one visible bounce. */
  press: { stiffness: 520, damping: 26 },
  /** Moves things to their place and hardly overshoots. */
  settle: { stiffness: 170, damping: 23 },
  /** Things in water: slow, heavy, over the mark once and back. */
  float: { stiffness: 62, damping: 8.5 },
} as const satisfies Record<string, SpringSpec>;

export interface Moving {
  value: number;
  speed: number;
}

const STEP_S = 1 / 240;

/** Moves `state` towards `target` for `seconds`, in small steps so that a slow frame does not blow it up. */
export function pull(state: Moving, target: number, spec: SpringSpec, seconds: number): void {
  for (let left = Math.min(seconds, 0.1); left > 1e-6; left -= STEP_S) {
    const dt = Math.min(left, STEP_S);
    state.speed += ((target - state.value) * spec.stiffness - state.speed * spec.damping) * dt;
    state.value += state.speed * dt;
  }
}

/** Fast screens show 60 to 90 of their frames: more is not seen, but heats a phone. */
const LEAST_MS = 9.6;

/** Calls back on every frame with the seconds since the last one, until it returns false. Returns a way to stop. */
export function everyFrame(step: (seconds: number, now: number) => boolean): () => void {
  let last = performance.now();
  let frame = requestAnimationFrame(function tick(now) {
    if (now - last < LEAST_MS && now >= last) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const seconds = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (step(seconds, now)) frame = requestAnimationFrame(tick);
  });
  return () => cancelAnimationFrame(frame);
}

/** Whether the reader asked for less movement. Read it when something is about to move. */
export const isCalm = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

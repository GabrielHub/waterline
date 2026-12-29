import { useEffect, useRef } from "react";
import type { Species } from "../../../data/schema";
import { SpeciesFigure, useWidth } from "../../../ui";

/**
 * How a fish of each level moves. `cruise` is body lengths per second, `turn` how many seconds it keeps a
 * course on average, `burst` how much faster a dash is than cruising, `bob` its drift up and down in px.
 */
const GAIT = {
  1: { cruise: 0.12, turn: 7, burst: 1.5, bob: 3, count: 1 },
  2: { cruise: 0.35, turn: 5, burst: 1.6, bob: 3, count: 2 },
  3: { cruise: 0.9, turn: 4.5, burst: 1.5, bob: 2.5, count: 4 },
  4: { cruise: 1.7, turn: 2.2, burst: 2, bob: 3, count: 4 },
  5: { cruise: 3, turn: 1.5, burst: 1.9, bob: 4, count: 5 },
} as const;
export type Level = keyof typeof GAIT;

/** Drawn at one size in every lane, so only the movement differs. */
const LENGTH = 62;
const TURN_S = 0.22;
/** A finger in the water makes them dash off, in body lengths per second. */
const STARTLED = 8;

interface Swimmer {
  x: number;
  y: number;
  /** Signed speed in px per second, and the one it is heading for. */
  speed: number;
  goal: number;
  /** 1 faces left like the picture, -1 right; between them while turning. */
  facing: number;
  /** Seconds until it changes its mind. */
  wait: number;
  phase: number;
}

const randomise = (level: Level, width: number, i: number): Swimmer => {
  const { count, cruise, turn } = GAIT[level];
  const way = i % 2 && level < 3 ? 1 : -1;
  const speed = way * cruise * LENGTH * (0.85 + Math.random() * 0.3);
  return {
    x: ((i + 0.6) / (count + 0.2)) * width,
    y: count === 1 ? 0 : ((i % 3) - 1) * 6,
    speed,
    goal: speed,
    facing: speed > 0 ? -1 : 1,
    wait: turn * (0.4 + Math.random()),
    phase: Math.random() * 6.28,
  };
};

function advance(s: Swimmer, level: Level, width: number, dt: number): void {
  const { cruise, turn, burst } = GAIT[level];
  const half = LENGTH / 2 + 4;
  s.wait -= dt;
  const leaving = (s.x < half && s.goal < 0) || (s.x > width - half && s.goal > 0);
  if (s.wait <= 0 || leaving) {
    const back = leaving || Math.random() < 0.45;
    const pace = cruise * LENGTH * (Math.random() < 0.3 ? burst : 0.7 + Math.random() * 0.5);
    s.goal = (back ? -Math.sign(s.goal) : Math.sign(s.goal)) * pace;
    s.wait = turn * (0.5 + Math.random());
  }
  // Quick fish also change speed quickly.
  s.speed += (s.goal - s.speed) * Math.min(1, dt * (1.2 + level));
  s.x = Math.min(width - half + 2, Math.max(half - 2, s.x + s.speed * dt));
  const side = s.goal > 0 ? -1 : 1;
  s.facing += Math.sign(side - s.facing) * Math.min(Math.abs(side - s.facing), (dt / TURN_S) * 2);
  s.phase += dt * (1.1 + level * 0.5);
}

interface LaneProps {
  /** Undefined while the library loads: the water is there, the fish follow. */
  species: Species | undefined;
  level: Level;
  selected: boolean;
  moving: boolean;
}

/** A stretch of open water in which fish swim the way one activity level means. Takes the height of its row. */
export function Lane({ species, level, selected, moving }: LaneProps) {
  const [box, width] = useWidth<HTMLDivElement>();
  const nodes = useRef<(HTMLSpanElement | null)[]>([]);
  const swimmers = useRef<Swimmer[]>([]);
  const { count, bob } = GAIT[level];
  /** Whether the answer was picked just now. */
  const touched = useRef(false);
  const was = useRef(selected);
  useEffect(() => {
    touched.current = selected && !was.current;
    was.current = selected;
  }, [selected]);

  useEffect(() => {
    if (!width || !species) return;
    if (swimmers.current.length !== count)
      swimmers.current = Array.from({ length: count }, (_, i) => randomise(level, width, i));
    const draw = () => {
      swimmers.current.forEach((s, i) => {
        const node = nodes.current[i];
        if (!node) return;
        // A turning fish is seen end on for a moment, but never as thin as a line.
        const flat = Math.sign(s.facing || 1) * Math.max(0.18, Math.abs(s.facing));
        const y = s.y + Math.sin(s.phase) * bob;
        node.style.transform = `translate(${s.x - LENGTH / 2}px, ${y}px) scaleX(${flat})`;
      });
    };
    draw();
    if (!moving) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // After a pause in another tab the fish carry on instead of jumping.
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const s of swimmers.current) {
        if (touched.current) s.speed = -Math.sign(s.facing || 1) * STARTLED * LENGTH;
        advance(s, level, width, dt);
      }
      touched.current = false;
      draw();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [width, species, count, level, bob, moving]);

  return (
    <div ref={box} aria-hidden className="relative h-full [contain:inline-size]">
      {species &&
        Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            ref={(node) => {
              nodes.current[i] = node;
            }}
            style={{ width: LENGTH }}
            className="absolute inset-y-0 left-0 flex items-center justify-center"
          >
            <SpeciesFigure species={species} decorative className="max-h-11 w-full" />
          </span>
        ))}
    </div>
  );
}

import { useEffect, useRef } from "react";
import { disturb, useReducedMotion } from "../../../ui";
import { hash, random } from "../../../ui/figures/shapes";
import { everyFrame, pull, SPRING } from "../../../ui/motion";
import type { Moving } from "../../../ui/motion";
import { surfaceAt } from "../../../ui/surface/surface";
import { groundAt } from "../lib/ground";
import { grainAt, moveGrain, sink, thrownUp, tonesOf } from "../lib/sinking";
import type { Grain, Sinking } from "../lib/sinking";
import { hasInk } from "../lib/raster";

/** Something with its picture and its place on the tank bottom or at the surface. All lengths in px. */
export interface Standing {
  key: string;
  picture: HTMLCanvasElement;
  /** Its middle, from the left of the stage. */
  x: number;
  width: number;
  height: number;
  /** How far its foot is over the ground, or its top over the surface. */
  lift: number;
  /** What is nearer to the glass is drawn over what is not. */
  near: number;
  /** How much of it stands on the ground, across. */
  foot: number;
  /** Share of its height that does not give way: the stone under a fern. */
  stiff?: number;
  /** `plant` gives way to the water, `stone` does not, `raft` hangs from the surface. */
  kind: "plant" | "stone" | "raft";
}

interface BottomProps {
  things: readonly Standing[];
  /** Size of the stage. Its upper edge is the surface, its lower edge that of the tank bottom. */
  width: number;
  height: number;
  /** Room for what reaches over the sides of the stage, left and right. */
  bleed?: readonly [number, number];
  /** Colour of the substrate, `#rrggbb`. */
  colour: string | null;
  /** Grows by one whenever new substrate is poured in. */
  poured?: number;
  /** Told once the picture of the first of the things can be seen here. Until then the page has to show it. */
  onDrawn?: (picture: HTMLCanvasElement) => void;
}

/** What comes in from above needs this much room over the surface. */
const AIR = 420;
const BELOW = 6;
/** The substrate begins this far under its outline, where the first grains lie on it. */
const COVERS = 3;
const TERMINAL = { plant: 250, stone: 640, raft: 200 } as const;
const MOST_GRAINS = 900;
const POUR_S = 1.5;
/** Poured grains are part of the ground once they have lain there for a while. */
const BLENDS_S = 5;
const NO_BLEED = [0, 0] as const;
const STAYS = Number.NEGATIVE_INFINITY;

interface Life {
  thing: Standing;
  fall: Sinking;
  /** Seconds until it is let go. */
  wait: number;
  /** Leaning over, as a share of its height. */
  lean: Moving;
  leaving: boolean;
}

interface Dust {
  x: number;
  y: number;
  drift: number;
  size: number;
  age: number;
}
const DUST_S = 1.7;

/** A fern on its stone comes down like the stone. */
const isHeavy = ({ kind, stiff = 0 }: Standing): boolean => kind === "stone" || stiff > 0;

/** Draws a plant row by row, each a little further along than the one nearer to its foot. */
function paintBending(
  c: CanvasRenderingContext2D,
  { picture, height, kind, x, stiff = 0 }: Standing,
  scale: number,
  left: number,
  top: number,
  time: number,
  lean: number,
): void {
  const rows = Math.min(90, Math.max(8, Math.round(height / 6)));
  const reach = Math.min(12, height * 0.022) * (time === 0 ? 0 : 1);
  let from = 0;
  for (let i = 0; i < rows; i++) {
    const to = Math.round(((i + 1) * picture.height) / rows);
    const share = (from + to) / 2 / picture.height;
    const free = kind === "raft" ? share : Math.max(0, 1 - share - stiff) / (1 - stiff);
    const wave =
      Math.sin(time * 0.72 + x * 0.013 - free * 1.3) +
      Math.sin(time * 1.31 + x * 0.031 - free * 2.2) * 0.4;
    const shift = (wave * reach * free ** 1.5 + lean * height * free ** 1.3) * scale;
    c.drawImage(
      picture,
      0,
      from,
      picture.width,
      to - from,
      left + shift,
      top + from,
      picture.width,
      to - from,
    );
    from = to;
  }
}

/**
 * The tank bottom under a page. What is added while the reader looks on comes in from above: it breaks the surface,
 * sinks, throws up the substrate where it lands and lets its neighbours sway.
 */
export function Bottom({
  things,
  width,
  height,
  bleed: [before, after] = NO_BLEED,
  colour,
  poured = 0,
  onDrawn,
}: BottomProps) {
  const own = useRef<HTMLCanvasElement>(null);
  const calm = useReducedMotion();
  const world = useRef<{
    lives: Map<string, Life>;
    grains: Grain[];
    dust: Dust[];
    pouring: number;
    poured: number;
    size: string;
  } | null>(null);

  useEffect(() => {
    const paper = own.current;
    const c = paper?.getContext("2d");
    if (!paper || !c || !things.length || width < 2) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    paper.width = Math.round((before + width + after) * scale);
    paper.height = Math.round((height + AIR + BELOW) * scale);
    const chance = random(hash(things[0].key));
    const tones = colour ? tonesOf(colour) : [];
    const offset = paper.getBoundingClientRect().left + before;
    const page = document.documentElement.clientWidth;
    const floorAt = (x: number): number => height - groundAt((offset + x) / page);
    const floorOf = (t: Standing): number =>
      t.kind === "raft" ? -t.lift : floorAt(t.x) + Math.min(14, 4 + t.foot * 0.04) - t.lift;

    /** The substrate pushed up around a foot, which is what makes it look planted and not placed. */
    const bank = (t: Standing): Grain[] => {
      if (t.kind === "raft" || !tones.length) return [];
      const spread = t.foot / 2;
      const count = Math.round(Math.min(220, 14 + spread * 0.9));
      return Array.from({ length: count }, () => {
        // Most of it in the middle around a stem, evenly along everything wide.
        const off = (spread < 60 ? chance() + chance() - 1 : chance() * 2 - 1) * spread;
        const grain = grainAt(t.x + off, 0, chance);
        const heap = spread < 60 ? 8 * (1 - Math.abs(off) / spread) : 5;
        grain.y = floorAt(grain.x) + 4 - t.lift - chance() * heap;
        grain.resting = true;
        grain.age = STAYS;
        return grain;
      });
    };

    // Another width is another layout. Everything stands in its new place at once.
    const size = `${width}x${height}`;
    const old = world.current?.size === size ? world.current : null;
    const now = old ?? {
      lives: new Map<string, Life>(),
      grains: [],
      dust: [],
      pouring: 0,
      poured,
      size,
    };
    world.current = now;
    let next = 0;
    for (const thing of things) {
      const life = now.lives.get(thing.key);
      if (life) {
        life.thing = thing;
        life.leaving = false;
        if (life.fall.stage === "down") life.fall.y = floorOf(thing);
        continue;
      }
      const falls = old !== null && !calm;
      now.lives.set(thing.key, {
        thing,
        fall: falls
          ? { y: -AIR, speed: 0, stage: "air" }
          : { y: floorOf(thing), speed: 0, stage: "down" },
        wait: falls ? next : 0,
        lean: { value: 0, speed: 0 },
        leaving: false,
      });
      next += 0.13;
      if (!falls) now.grains.push(...bank(thing));
    }
    const wanted = new Set(things.map((t) => t.key));
    for (const [key, life] of now.lives) {
      if (wanted.has(key)) continue;
      if (calm) now.lives.delete(key);
      else life.leaving = true;
    }
    if (poured !== now.poured) {
      if (!calm && poured > now.poured) now.pouring = POUR_S;
      now.poured = poured;
    }

    /** The push of water that goes out from something moving, felt by what stands near. */
    const push = (x: number, force: number) => {
      for (const other of now.lives.values()) {
        const away = other.thing.x - x;
        if (Math.abs(away) < 1 || other.fall.stage !== "down") continue;
        other.lean.speed += (Math.sign(away) * force) / (1 + Math.abs(away) / 90);
      }
    };

    const paint = (time: number) => {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, paper.width, paper.height);
      const order = [...now.lives.values()].sort((a, b) => a.thing.near - b.thing.near);
      for (const { thing, fall, lean, wait } of order) {
        if (wait > 0) continue;
        const { picture } = thing;
        const x = Math.round((before + thing.x - thing.width / 2) * scale);
        const hangs = thing.kind === "raft";
        const y = hangs ? fall.y + surfaceAt(offset + thing.x) : fall.y - thing.height;
        const top = Math.round((y + AIR) * scale);
        if (thing.kind === "stone") {
          c.setTransform(1, lean.value * 0.4, 0, 1, x, top);
          c.drawImage(picture, 0, 0);
          c.setTransform(1, 0, 0, 1, 0, 0);
        } else paintBending(c, thing, scale, x, top, time, lean.value);
      }
      c.setTransform(scale, 0, 0, scale, before * scale, AIR * scale);
      // What stands in the substrate is hidden by it.
      c.globalCompositeOperation = "destination-out";
      c.beginPath();
      c.moveTo(-before, height + BELOW);
      for (let x = -before; x <= width + after + 12; x += 12) c.lineTo(x, floorAt(x) + COVERS);
      c.lineTo(width + after + 12, height + BELOW);
      c.fill();
      c.globalCompositeOperation = "source-over";
      for (const cloud of now.dust) {
        const t = cloud.age / DUST_S;
        const r = cloud.size * (0.5 + t * 1.5);
        const glow = c.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, r);
        glow.addColorStop(0, `${colour ?? "#806040"}5c`);
        glow.addColorStop(1, `${colour ?? "#806040"}00`);
        c.globalAlpha = (1 - t) ** 1.4;
        c.fillStyle = glow;
        c.fillRect(cloud.x - r, cloud.y - r, r * 2, r * 2);
      }
      for (const grain of now.grains) {
        c.globalAlpha = Math.min(1, Math.max(0, BLENDS_S + 1 - grain.age));
        c.fillStyle = tones[grain.tone];
        c.beginPath();
        c.arc(grain.x, grain.y, grain.size, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    };

    const land = ({ thing, fall, lean }: Life) => {
      if (thing.kind === "raft") return;
      const stone = isHeavy(thing);
      const y = fall.y + thing.lift;
      const force = stone ? 430 : 340;
      if (tones.length) {
        // Wide things throw it up along their whole foot, in handfuls that differ.
        const count = Math.round((stone ? 90 : 60) + Math.min(120, thing.foot * 0.35));
        for (let thrown = 0; thrown < count;) {
          const handful = 1 + Math.floor(chance() * 7);
          const from = thing.x + (chance() - 0.5) * thing.foot * 0.9;
          const hard = force * (0.6 + chance() * 0.6);
          now.grains.push(...thrownUp(from, floorAt(from) - 8, handful, hard, chance));
          thrown += handful;
        }
        now.grains.push(...bank(thing));
        for (let i = 0; i < 9; i++)
          now.dust.push({
            x: thing.x + (chance() - 0.5) * (thing.foot + 30),
            y: y - 6 - chance() * 14,
            drift: (chance() - 0.5) * 60,
            size: 34 + chance() * 46,
            age: 0,
          });
      }
      lean.speed += (chance() < 0.5 ? -1 : 1) * 0.5;
      push(thing.x, stone ? 1.3 : 0.9);
    };

    let time = calm ? 0 : 3;
    paint(time);
    const [{ picture: first }] = things;
    if (onDrawn && hasInk(first)) onDrawn(first);
    if (calm) return;
    const step = (seconds: number): boolean => {
      time += seconds;
      for (const [key, life] of now.lives) {
        const { thing, fall, lean } = life;
        if (life.leaving) {
          // Taken out again, straight up.
          fall.speed = Math.min(1500, Math.max(0, fall.speed) + 2600 * seconds);
          const wet = fall.y - thing.height > 0;
          fall.y -= fall.speed * seconds;
          if (wet && fall.y - thing.height <= 0) disturb(offset + thing.x, -140, 30);
          if (fall.y < -AIR) now.lives.delete(key);
          continue;
        }
        if (life.wait > 0) {
          life.wait -= seconds;
          continue;
        }
        if (thing.kind === "raft" && fall.stage !== "air") {
          const float: Moving = { value: fall.y, speed: fall.speed };
          pull(float, -thing.lift, SPRING.float, seconds);
          fall.y = float.value;
          fall.speed = float.speed;
          pull(lean, 0, SPRING.float, seconds);
          continue;
        }
        const event = sink(
          fall,
          seconds,
          floorOf(thing),
          TERMINAL[isHeavy(thing) ? "stone" : thing.kind],
        );
        if (event === "splash") {
          disturb(
            offset + thing.x,
            170 + Math.min(260, thing.width * 0.7),
            12 + thing.width * 0.12,
          );
          lean.speed += (chance() - 0.5) * 1.6;
        }
        if (event === "land") land(life);
        pull(lean, 0, SPRING.float, seconds);
      }
      if (now.pouring > 0) {
        now.pouring -= seconds;
        for (let i = 0; i < 9 && now.grains.length < MOST_GRAINS * 2; i++) {
          const x = chance() * width;
          now.grains.push(grainAt(x, -AIR * chance(), chance));
          if (i === 0) disturb(offset + x, 26 + chance() * 30, 14);
        }
      }
      for (const grain of now.grains) moveGrain(grain, seconds, floorAt);
      if (now.grains.length > MOST_GRAINS)
        now.grains = now.grains.filter((grain) => grain.age < BLENDS_S + 1);
      for (const cloud of now.dust) {
        cloud.age += seconds;
        cloud.x += cloud.drift * seconds;
        cloud.y -= 9 * seconds;
      }
      now.dust = now.dust.filter((cloud) => cloud.age < DUST_S);
      paint(time);
      return true;
    };
    let stop: (() => void) | null = null;
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) stop ??= everyFrame(step);
      else {
        stop?.();
        stop = null;
      }
    });
    seen.observe(paper);
    return () => {
      stop?.();
      seen.disconnect();
    };
  }, [things, width, height, before, after, colour, poured, calm, onDrawn]);

  return (
    <canvas
      ref={own}
      aria-hidden
      // Not there yet while the picture before it is still on its way over from the list. On paper its empty part is
      // white, so it goes behind the answer over it.
      className="print:z-[-1] pointer-events-none absolute max-w-none transition-opacity duration-300 peer-has-[[style*=hidden]]:opacity-0 peer-has-[[style*=hidden]]:duration-0"
      style={{
        left: -before,
        top: -AIR,
        width: before + width + after,
        height: height + AIR + BELOW,
      }}
    />
  );
}

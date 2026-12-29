import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from "react";
import type { Ref } from "react";
import type { Spot, TankBox } from "../cutaway/layout";
import { clamp } from "../figures/shapes";
import { useEvening, useLatest, useReducedMotion } from "../hooks";
import { everyFrame } from "../motion";
import type { Thing } from "../cutaway/things";
import { inFrontOfTitle, repaintTitle, titleBox } from "../surface/front";
import { isStirred } from "../surface/surface";
import { makeOutline, makePortrait, makeProp, paintAnimal, paintBehind, paintProp } from "./paint";
import type { Look, Portrait, Prop } from "./paint";
import { Shoals } from "./swim";
import type { School, Splash, Swimmer } from "./swim";

/** Red where the tank is too small, pale around animals that are only considered. */
type Outline = "stop" | "new";

export interface ShoalGroup extends School, Look {
  /** The tank is too small for it. */
  tooBig: boolean;
  /** Steps back while another one is looked at. */
  faded: boolean;
}

export interface ShoalHandle {
  /** The animal at a point of the canvas in px. */
  pick: (x: number, y: number) => Swimmer | null;
  /** The first animal of a school, for a label when it is reached with the keyboard. */
  first: (key: string) => Swimmer | null;
}

interface ShoalCanvasProps {
  ref?: Ref<ShoalHandle>;
  groups: readonly ShoalGroup[];
  spots: readonly Spot[];
  /** What stands in the tank, back row first. Animals swim in front of and behind it. */
  things: readonly Thing[];
  box: TankBox;
  /** Which tank this is. The animals of another one are simply there. */
  tank?: string;
  /** Size of the drawing in px, and where the inside corner of the tank floor lies in it. */
  width: number;
  height: number;
  left: number;
  floor: number;
  pxPerCm: number;
  /** Height above the drawing in px from which new animals fall. */
  air: number;
  /** Its water line is the surface of the page. Only animals and what hangs on the rim show above it. */
  afloat?: boolean;
  /** False until the first animals are in place: the ones that come later drop in. */
  lively: boolean;
  /** The school that has the keyboard focus gets a ring. */
  ring: string | null;
  onSplash: (splash: Splash) => void;
  /** Called on every frame, for a label that follows an animal. */
  onMove: () => void;
}

const FADE_PER_S = 5;
const FINGER_PX = 20;
/** A line is this share of the length of the animal, and never wider than this many px. */
const LINE_SHARE = 0.04;
const LINE_PX = 2;
/** Devices at the left or right glass may hang outside of it. */
const SIDE_CM = 14;
/** Where a title floats, this far above the surface nothing of them is left. */
const TRACE_PX = 60;
/** Pictures kept for animals that were only looked at. */
const MOST_PICTURES = 48;

interface Picture {
  /** What it was made for. */
  made: string;
  portrait: Portrait | null;
  lines: Partial<Record<Outline, Portrait>>;
}

/** The same animal has one picture, whether it lives here or is only considered. */
const faceOf = (group: ShoalGroup): string => group.photo ?? group.kind ?? group.key;

/** The animals of the drawn tank, alive. The accessible names and the keyboard belong to the drawing around it. */
export function ShoalCanvas(props: ShoalCanvasProps) {
  const { ref, groups, spots, things, box, tank, width, height, pxPerCm, air, lively } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const stopColour = useRef<HTMLSpanElement>(null);
  const shoals = useRef<Shoals | null>(null);
  shoals.current ??= new Shoals();
  const pictures = useRef(new Map<string, Picture>());
  const scenery = useRef(new Map<string, { made: string; prop: Prop | null }>());
  const time = useRef(0);
  const opacity = useRef(new Map<string, number>());
  /** How far what hangs on the rim has faded for a title, 0 to 1. Without movement it follows at once. */
  const rim = useRef<{ titled: boolean; faded: number | null }>({ titled: false, faded: null });
  const paint = useRef<() => void>(() => {});
  // Even the largest animal starts its fall in full view.
  const over =
    air + Math.max(0, ...groups.map((g) => Math.hypot(g.lengthCm, g.heightCm) * pxPerCm * 0.5));
  const latest = useLatest({ ...props, over });
  const calm = useReducedMotion();
  const evening = useEvening();
  const detail = Math.min(2, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);

  useImperativeHandle(
    ref,
    () => ({
      pick: (x, y) => {
        const { left: l, floor: f, pxPerCm: scale } = latest.current;
        return shoals.current?.at((x - l) / scale, (f - y) / scale, FINGER_PX / scale) ?? null;
      },
      first: (key) => shoals.current?.swimmers.find((s) => s.school.key === key) ?? null,
    }),
    [latest],
  );

  // The pictures, at the size they are shown. Whenever one arrives the drawing is painted: without movement nobody
  // else would do it.
  useEffect(() => {
    const kept = pictures.current;
    const shown = new Set(groups.map(faceOf));
    for (const face of kept.keys()) {
      if (kept.size <= MOST_PICTURES) break;
      if (!shown.has(face)) kept.delete(face);
    }
    for (const group of groups) {
      const face = faceOf(group);
      const long = group.lengthCm * pxPerCm;
      const tall = group.heightCm * pxPerCm;
      const made = [long, tall, detail].join();
      const old = kept.get(face);
      if (old?.made === made) continue;
      // The old picture stays until the new one is ready.
      kept.set(face, { made, portrait: old?.portrait ?? null, lines: old?.lines ?? {} });
      void makePortrait(group, long, tall, detail, Math.ceil(LINE_PX * detail) + 1).then(
        (portrait) => {
          if (kept.get(face)?.made !== made) return;
          kept.set(face, { made, portrait, lines: {} });
          paint.current();
        },
      );
    }
  }, [groups, pxPerCm, detail]);

  // The lines take their colour from the theme.
  useEffect(() => {
    for (const picture of pictures.current.values()) picture.lines = {};
    paint.current();
  }, [evening]);

  useEffect(() => {
    const kept = scenery.current;
    const wanted = new Set(things.map((thing) => thing.id));
    for (const id of kept.keys()) if (!wanted.has(id)) kept.delete(id);
    for (const thing of things) {
      const { url, cut, width: w, height: h, wet, veil } = thing;
      const made = [url, cut, w, h, wet, veil, pxPerCm, detail].join();
      const old = kept.get(thing.id);
      if (old?.made === made) continue;
      kept.set(thing.id, { made, prop: old?.prop ?? null });
      void makeProp(thing, pxPerCm, detail).then((prop) => {
        if (kept.get(thing.id)?.made !== made) return;
        kept.set(thing.id, { made, prop });
        paint.current();
      });
    }
  }, [things, pxPerCm, detail]);

  const before = useRef({ lively: false, tank });
  useLayoutEffect(() => {
    const moves = before.current.lively && before.current.tank === tank && !calm;
    shoals.current?.sync(groups, spots, box, moves);
    before.current = { lively, tank };
    paint.current();
  }, [groups, spots, box, tank, lively, calm]);

  useEffect(() => {
    const paper = canvas.current;
    const c = paper?.getContext("2d");
    if (!paper || !c) return;

    const lineOf = (group: ShoalGroup | undefined, s: Swimmer): [Outline, number] | null =>
      group?.tooBig ? ["stop", 1] : s.halo > 0 ? ["new", s.halo] : null;

    const paintOne = (to: CanvasRenderingContext2D, s: Swimmer, group: ShoalGroup | undefined) => {
      const now = latest.current;
      const picture = group && pictures.current.get(faceOf(group));
      if (!picture?.portrait || s.shown <= 0 || !Number.isFinite(s.y)) return;
      const { school } = s;
      const pose = {
        x: s.x * now.pxPerCm,
        y: -s.y * now.pxPerCm,
        // Farther ones look a little smaller. Not by much: the drawing is true to scale.
        length: school.lengthCm * now.pxPerCm * (0.95 + s.near * 0.08),
        face: s.face,
        roll: s.roll,
        beat: s.beat,
        bend: school.walks ? 0 : school.heightCm / school.lengthCm > 0.6 ? 0.6 : 1,
      };
      const alpha = s.shown * (opacity.current.get(school.key) ?? 1);
      to.globalAlpha = alpha;
      paintAnimal(to, picture.portrait, pose);
      const line = lineOf(group, s);
      if (!line) return;
      const [kind, strength] = line;
      const from = kind === "stop" ? stopColour.current : paper;
      picture.lines[kind] ??= makeOutline(
        picture.portrait,
        from ? getComputedStyle(from).color : "#fff",
        Math.min(LINE_PX, school.lengthCm * now.pxPerCm * LINE_SHARE) * detail,
      );
      to.globalAlpha = alpha * strength;
      paintAnimal(to, picture.lines[kind], pose);
    };

    /** Whose group is gone keeps its looks until it has left. */
    const known = new Map<string, ShoalGroup>();
    const groupsNow = () => {
      for (const group of latest.current.groups) known.set(group.key, group);
      return known;
    };

    /** The animals that pass in front of a title, over the part of it that they touch. */
    let passing: Swimmer[] = [];
    const leaveTitle = inFrontOfTitle({
      paint: (to) => {
        if (passing.length === 0) return;
        const now = latest.current;
        const corner = paper.getBoundingClientRect();
        // The whole drawing may be growing into its place.
        const zoom = corner.width / now.width;
        to.translate(corner.left + now.left * zoom, corner.top + (now.floor + now.over) * zoom);
        to.scale(zoom, zoom);
        const all = groupsNow();
        for (const s of passing) paintOne(to, s, all.get(s.school.key));
      },
      onTitle: () => paint.current(),
    });

    paint.current = () => {
      const now = latest.current;
      const w = Math.round(now.width * detail);
      const h = Math.round((now.height + now.over) * detail);
      if (paper.width !== w || paper.height !== h) {
        paper.width = w;
        paper.height = h;
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      c.setTransform(detail, 0, 0, detail, now.left * detail, (now.floor + now.over) * detail);
      const title = titleBox();
      const corner = title && paper.getBoundingClientRect();
      const titled =
        title !== null &&
        corner !== null &&
        title.bottom > corner.top &&
        title.top < corner.bottom &&
        title.right > corner.left &&
        title.left < corner.right;
      const { pxPerCm: px, things: standingOnes } = now;
      const water = now.box.waterCm * px;
      const top = now.floor + now.over;
      /** The part of a thing between two heights. Only what hangs on the rim may reach past the glass at the sides. */
      const paintThing = (thing: Thing, from: number, to: number) => {
        const prop = scenery.current.get(thing.id)?.prop;
        if (!prop) return;
        const side = thing.wet < 1 ? SIDE_CM * px : 0;
        c.save();
        c.beginPath();
        c.rect(-side, -to, now.box.lengthCm * px + side * 2, to - from);
        c.clip();
        paintBehind(c, thing, px);
        paintProp(c, prop, thing, px, time.current);
        c.restore();
      };
      for (const thing of standingOnes)
        if (!now.afloat || thing.wet < 1 || thing.cord) paintThing(thing, water, top);
      // The canvas reaches far up into the air, a title there is out of their way.
      rim.current.titled = titled && title.bottom > corner.top + now.over - TRACE_PX;
      const faded = rim.current.faded ?? Number(rim.current.titled);
      if (faded > 0) {
        // Words stand over the surface, so what hangs on the rim fades out into the air there.
        const air = c.createLinearGradient(0, -water, 0, -water - TRACE_PX);
        air.addColorStop(0, `rgb(0 0 0 / ${0.62 * faded})`);
        air.addColorStop(1, `rgb(0 0 0 / ${faded})`);
        c.globalCompositeOperation = "destination-out";
        c.fillStyle = air;
        c.fillRect(-now.left, -top, now.width, top - water);
        c.globalCompositeOperation = "source-over";
      }
      let next = 0;
      /** Everything that stands behind a depth. The things are sorted, so each is drawn once. */
      const standing = (depth: number) => {
        for (; next < standingOnes.length && standingOnes[next].near < depth; next++)
          paintThing(standingOnes[next], 0, water);
      };

      const all = groupsNow();
      const { swimmers = [], front = 0 } = shoals.current ?? {};
      const free: Swimmer[] = [];
      for (const s of swimmers) {
        // With a title in the tank the order is: what stands there, the title, the animals. The outlined ones are
        // what the drawing is about, so nothing may hide them either.
        if ((titled && s.near >= front) || lineOf(all.get(s.school.key), s)) {
          free.push(s);
          continue;
        }
        // Only the front third of the tank can hide an animal, so that all can still be counted.
        standing(0.62 + s.near * 0.38);
        paintOne(c, s, all.get(s.school.key));
      }
      standing(Infinity);
      for (const s of free) paintOne(c, s, all.get(s.school.key));

      const did = passing.length > 0;
      passing = titled
        ? free.filter((s) => {
            if (s.near < front || !Number.isFinite(s.y)) return false;
            const zoom = corner.width / now.width;
            const reach = Math.hypot(s.school.lengthCm, s.school.heightCm) * now.pxPerCm * 0.55;
            const x = corner.left + (now.left + s.x * now.pxPerCm) * zoom;
            const y = corner.top + (now.floor + now.over - s.y * now.pxPerCm) * zoom;
            return (
              x + reach > title.left &&
              x - reach < title.right &&
              y + reach > title.top &&
              y - reach < title.bottom
            );
          })
        : [];
      // While the surface moves the title paints itself on every frame anyway.
      if ((did || passing.length > 0) && !isStirred()) repaintTitle();

      const around = now.ring ? shoals.current?.bounds(now.ring) : null;
      if (around) {
        const pad = 6;
        c.globalAlpha = 1;
        c.strokeStyle = getComputedStyle(paper).color;
        c.lineWidth = 2;
        c.beginPath();
        c.roundRect(
          around.left * now.pxPerCm - pad,
          -around.high * now.pxPerCm - pad,
          (around.right - around.left) * now.pxPerCm + pad * 2,
          (around.high - around.low) * now.pxPerCm + pad * 2,
          10,
        );
        c.stroke();
      }
      now.onMove();
    };
    paint.current();
    return () => {
      paint.current = () => {};
      passing = [];
      leaveTitle();
    };
  }, [latest, detail]);

  // One loop while it can be seen. Without movement the picture is drawn when something changes, and only then.
  useEffect(() => {
    const paper = canvas.current;
    if (!paper) return;
    if (calm) {
      for (const group of latest.current.groups)
        opacity.current.set(group.key, group.faded ? 0.25 : 1);
      paint.current();
      return;
    }
    let stop: (() => void) | null = null;
    const run = () => {
      stop ??= everyFrame((seconds) => {
        const now = latest.current;
        for (const { key, faded } of now.groups) {
          const from = opacity.current.get(key) ?? 1;
          const to = faded ? 0.25 : 1;
          const step = Math.min(Math.abs(to - from), FADE_PER_S * seconds);
          opacity.current.set(key, from + Math.sign(to - from) * step);
        }
        const { titled, faded } = rim.current;
        const step = (titled ? FADE_PER_S : -FADE_PER_S) * seconds;
        rim.current.faded = clamp((faded ?? Number(titled)) + step, 0, 1);
        time.current += seconds;
        shoals.current?.step(seconds, now.pxPerCm, now.air / now.pxPerCm, now.onSplash);
        paint.current();
        return true;
      });
    };
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) run();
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
  }, [calm, latest]);

  // With reduced motion a change of emphasis still has to show.
  useEffect(() => {
    if (!calm) return;
    for (const group of groups) opacity.current.set(group.key, group.faded ? 0.25 : 1);
    paint.current();
  }, [calm, groups, props.ring]);

  return (
    <>
      <canvas
        ref={canvas}
        aria-hidden
        className="pointer-events-none absolute left-0 max-w-none text-ink"
        style={{ top: -over, width, height: height + over }}
      />
      <span ref={stopColour} className="text-cardinal" hidden />
    </>
  );
}

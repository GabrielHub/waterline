import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEvening, useMedia, useWidth } from "../hooks";
import { lastLevel } from "./level";
import { Raft } from "./raft";
import { BLEED, MOST_LINES, setTitle, titleFont } from "./titleArt";
import type { TitleMark } from "./titleArt";

interface FloatingTitleProps {
  children: string;
  /** What screen readers and print get when the visible title is only a figure. */
  spoken?: string;
  /** Share of its height under water. 1 is just covered. */
  sink?: number;
  /** Painted on its side, read against the surface. */
  marks?: readonly TitleMark[];
  /** Largest and smallest type in px. Between them the title takes the width it gets, on more lines when it must. */
  max?: number;
  min?: number;
  /** The most lines it may take. With fewer it gets smaller than `min` when it must. */
  lines?: number;
  /** The longest text it may get, so that its size stays the same while a figure changes. */
  like?: string;
  /** Ms until it falls in, so that a page change can bring the water first. */
  delay?: number;
  /**
   * An element at the surface of the water, over which the picture of the title is drawn. It then rides on the water
   * when the level moves. Null while that is not there yet. Without it the title floats at the foot of its own box.
   */
  water?: HTMLElement | null;
}

const NO_MARKS: readonly TitleMark[] = [];
const RESTING_SINK = 0.24;
/** In a low window a title that fills the width would hang down into the text under it. */
const LOW_MAX = 96;
const CONTROLS = "a, button, input, select, textarea, label, summary, dialog, [popover]";

/** A title with the focus has just gone. */
let orphaned = false;

/**
 * The heading of a page, afloat. Its bottom edge is the surface. The text itself is a normal h1; the picture of it is
 * drawn on a canvas, because only there can the part under water bend with every wave.
 */
export function FloatingTitle({
  children: text,
  spoken,
  sink = RESTING_SINK,
  marks = NO_MARKS,
  max = 168,
  min,
  lines = MOST_LINES,
  like = "",
  delay = 0,
  water,
}: FloatingTitleProps) {
  const [box, room] = useWidth<HTMLDivElement>();
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const air = useRef<HTMLSpanElement>(null);
  const deep = useRef<HTMLSpanElement>(null);
  const raft = useRef<Raft>(null);
  const landed = useRef(false);
  const evening = useEvening();
  const [ready, setReady] = useState(
    () => typeof document !== "undefined" && document.fonts.check(titleFont(40)),
  );

  useEffect(() => {
    if (ready) return;
    let here = true;
    document.fonts.load(titleFont(40)).then(
      () => here && setReady(true),
      // Without the typeface the title is set in the next best one.
      () => here && setReady(true),
    );
    return () => {
      here = false;
    };
  }, [ready]);

  const markRoom = marks.length ? 96 : 0;
  const least = min ?? (room < 560 ? 38 : 56);
  const most = useMedia("(height < 30rem)") ? Math.min(max, LOW_MAX) : max;
  const face = useMemo(
    () => (ready && room > 0 ? setTitle(text, room - markRoom, least, most, like, lines) : null),
    [ready, room, markRoom, text, least, most, like, lines],
  );
  const shown = face !== null && water !== null;

  useLayoutEffect(() => {
    const paper = canvas.current;
    const host = box.current;
    if (!shown || !paper || !host || !air.current || !deep.current) return;
    raft.current ??= new Raft(paper, sink);
    const now = raft.current;
    const look = {
      face,
      marks,
      dry: getComputedStyle(air.current).color,
      wet: getComputedStyle(deep.current).color,
      ground: getComputedStyle(deep.current).backgroundColor,
    };
    const dress = () => {
      const { left } = host.getBoundingClientRect();
      paper.style.left = `${(water ? left - water.getBoundingClientRect().left : 0) - BLEED}px`;
      now.dress(look, left);
    };
    dress();
    // Beyond the widest content only its place in the window changes, not its size.
    window.addEventListener("resize", dress);
    return () => window.removeEventListener("resize", dress);
    // The colours come from the theme. A new depth has an effect of its own.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, face, marks, box, evening, water]);

  useLayoutEffect(() => (shown ? raft.current?.attend() : undefined), [shown]);

  // It falls in once.
  useLayoutEffect(() => {
    if (!shown || landed.current) return;
    return raft.current?.drop(delay, () => {
      landed.current = true;
    });
  }, [shown, delay]);

  useEffect(() => raft.current?.sinkTo(sink), [sink]);

  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(CONTROLS)) return;
      raft.current?.press(event.clientX, event.clientY);
    };
    window.addEventListener("pointerdown", onPress, { passive: true });
    return () => window.removeEventListener("pointerdown", onPress);
  }, []);

  // The title of a page that was waiting for its data gives the focus on to the one that takes its place.
  useLayoutEffect(() => {
    const text = heading.current;
    if (orphaned && document.activeElement === document.body) text?.focus({ preventScroll: true });
    orphaned = false;
    return () => {
      orphaned = document.activeElement === text;
    };
  }, []);

  useLayoutEffect(() => {
    const paper = canvas.current;
    return () => {
      const level = lastLevel();
      // Only after this commit is it known whether the page has really gone.
      queueMicrotask(() => {
        if (level !== null && !paper?.closest("#main")) raft.current?.leave(level);
      });
    };
  }, [shown]);

  const picture = (
    <canvas
      ref={canvas}
      aria-hidden
      className="wl-floating-art pointer-events-none absolute max-w-none"
    />
  );
  return (
    <div
      ref={box}
      className="relative z-[3] w-full [contain:inline-size]"
      style={{
        // Room for the lines that stand clear of the water, so that nothing above runs into them.
        height: face
          ? (face.lines.length - 1) * face.leadingPx +
            face.capPx * (marks.length ? 1 : 1 - Raft.within(sink))
          : least * 0.6,
      }}
    >
      <h1 ref={heading} className="wl-floating-text" tabIndex={-1}>
        {spoken ?? text}
      </h1>
      {water === undefined ? (
        <div className="absolute bottom-0 left-0">{picture}</div>
      ) : (
        water && createPortal(picture, water)
      )}
      <span ref={air} className="air text-(--afloat)!" hidden />
      <span ref={deep} className="deep" hidden />
    </div>
  );
}

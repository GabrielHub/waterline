import clsx from "clsx";
import { useLayoutEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { common } from "../../../copy/common";
import { focusTitle, Page, useIsPhone, useMedia } from "../../../ui";
import { isCalm } from "../../../ui/motion";
import { runWater, waterNow } from "../../../ui/surface/run";
import { disturb } from "../../../ui/surface/surface";

/** Where the water stands: at one of the questions, 0 before the first, on its way to the top, or over everything. */
export type Fill = { at: number; total: number } | "rising" | "full";

interface BasinProps {
  /** Floats in the surface: the question, or what came out of the answers. */
  title: string;
  fill: Fill;
  /** In the air, over the title. */
  above?: ReactNode;
  /** Move focus to the title when it changes, so keyboard and screen reader users start at the new question. */
  focus: boolean;
  children: ReactNode;
}

/** The strip of water that falls in when an answer is given. */
function pour(stream: HTMLElement | null, drop: number): void {
  if (!stream) return;
  // From beyond the top of the window, wherever the page has put it.
  stream.style.marginTop = "0px";
  const { left, top } = stream.getBoundingClientRect();
  const x = left + stream.offsetWidth / 2;
  stream.style.marginTop = `${-top}px`;
  stream.style.height = `${drop}px`;
  stream.animate(
    [
      { clipPath: "inset(0 0 100% 0)" },
      { clipPath: "inset(0 0 0 0)", offset: 0.24 },
      { clipPath: "inset(0 0 0 0)", offset: 0.68 },
      { clipPath: "inset(100% 0 0 0)" },
    ],
    640,
  );
  for (let ms = 150; ms < 560; ms += 45)
    window.setTimeout(() => disturb(x + (Math.random() - 0.5) * 18, 46, 12), ms);
}

/**
 * Lets the water run from its old level to the new one when the question changes. The page stays, so that the tank in
 * it goes on living: a page that is new brings its own water, which does the same.
 */
function useRise(fill: Fill, title: string, focus: boolean) {
  const here = useRef<HTMLDivElement>(null);
  const stream = useRef<HTMLSpanElement>(null);
  const begun = useRef(false);
  const key = typeof fill === "string" ? fill : `${fill.at} of ${fill.total}`;

  useLayoutEffect(() => {
    const band = here.current?.closest<HTMLElement>(".deep");
    if (!band) return;
    if (!begun.current) {
      begun.current = true;
      return;
    }
    const from = waterNow();
    // The title sets its size, and the router the scroll position, in effects after this one.
    queueMicrotask(() => {
      if (!band.isConnected) return;
      window.scrollTo({ top: 0, behavior: "instant" });
      if (focus) focusTitle();
      if (from === null) return;
      runWater(band, from);
      const to = band.previousElementSibling?.getBoundingClientRect().bottom ?? 0;
      // At the end there is hardly any air left for it to fall through.
      if (from - to > 2 && typeof fill !== "string" && !isCalm())
        pour(stream.current, Math.min(window.innerHeight, from));
    });
    // The level and the title change together. `focus` only says how.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key, title]);

  return { here, stream };
}

const NUMBERED = 5;

interface MarkProps {
  n: number;
  total: number;
  /** Without its number, which the bright water would wash out. */
  bare: boolean;
  style: CSSProperties;
}

/** One line of the scale on the glass. */
function Mark({ n, total, bare, style }: MarkProps) {
  const long = n === 1 || n === total || n % NUMBERED === 0;
  return (
    // In a small window they would stand too close to tell apart.
    <span
      className="absolute right-0 flex h-0 items-center gap-1.5 max-md:hidden [@media(height<850px)]:hidden"
      style={style}
    >
      {long && !bare && <span className="text-xs">{n}</span>}
      <span className={clsx("h-[1.5px] bg-current", long ? "w-4" : "w-2")} />
    </span>
  );
}

/**
 * How far up a question stands, from 0 to 1. The first screen lets in the most: it has the page to itself, and the
 * questions after it need the room.
 */
const FIRST_RISE = 0.6;
const heightOf = (at: number, total: number): number =>
  at === 0 ? 0 : FIRST_RISE + ((1 - FIRST_RISE) * (at - 1)) / Math.max(1, total - 1);

const numbers = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * The set-up as one tank: every answer lets the water in the window rise, until the result is wholly under water. The
 * scale at the side of the window has a line for each question, and the red mark is where the water stands.
 */
export function Basin({ title, fill, above, focus, children }: BasinProps) {
  const { here, stream } = useRise(fill, title, focus);
  const phone = useIsPhone();
  // Where it takes two lines, large type would push the answers out of sight.
  const narrow = useMedia("(width < 80rem)");
  const short = useMedia("(height < 850px)");
  const asked = typeof fill === "string" ? null : fill;
  const share = asked ? heightOf(asked.at, asked.total) : 1;
  const { at: now, total } = asked ?? { at: 0, total: 0 };
  const off = (n: number) =>
    `calc((var(--low) - var(--high)) * ${Math.abs(heightOf(n, total) - share).toFixed(4)})`;
  const air = {
    "--air": asked
      ? `calc(var(--low) + (var(--high) - var(--low)) * ${share.toFixed(4)})`
      : fill === "rising"
        ? "6rem"
        : "0rem",
  } as CSSProperties;
  return (
    <div
      style={air}
      className={clsx(
        // Heights of the air over the first and over the last question.
        "relative flex grow flex-col [--high:12.75rem] [--low:max(calc(57svh-var(--bar-top)),calc(var(--high)+5rem))]",
        "[@media(48rem<=width<80rem)_and_(height>=850px)]:[--high:16.5rem] max-md:[--high:9.5rem] max-md:[--low:calc(var(--high)+1.75rem)]",
        "[&_section.air]:min-h-(--air) max-md:[&_section.air>div:first-child]:pb-4",
        !asked &&
          "[&_section.air]:pt-0 [&_section.air>div:first-child]:pb-3 max-md:[&_section.air>div:first-child]:pb-6!",
      )}
    >
      <Page
        title={title}
        name={common.pages.setup.title}
        titleMax={phone ? 46 : narrow ? 76 : asked ? 132 : 112}
        // So that the first answers are in sight. A finding may be long, and is what the page is about.
        titleLines={phone ? (asked ? 2 : 4) : short ? 1 : 2}
        sink={fill === "full" ? 1.24 : undefined}
        flush
        className="flex grow flex-col"
        above={
          <>
            {/* Before the water in the page, which covers the end of it. */}
            <span
              ref={stream}
              aria-hidden
              className="pointer-events-none absolute top-0 right-[5.5%] w-3 max-md:right-2 [clip-path:inset(0_0_100%_0)] print:hidden"
            >
              <span className="deep absolute inset-0 bg-linear-to-r from-paper via-shallow via-35% to-paper [clip-path:polygon(0_0,100%_0,72%_45%,66%_100%,30%_100%,24%_45%)]" />
            </span>
            {above}
            {now > 0 && (
              <span className="absolute right-0 bottom-0 print:hidden" aria-hidden>
                {numbers(now + 1, total).map((n) => (
                  <Mark
                    key={n}
                    bare={n === now + 1}
                    n={n}
                    total={total}
                    style={{ bottom: off(n) }}
                  />
                ))}
              </span>
            )}
          </>
        }
      >
        <div ref={here} className="contents" />
        {now > 0 && (
          <span className="absolute top-0 right-0 z-[1] print:hidden" aria-hidden>
            <span data-glass className="absolute top-0 right-0">
              {numbers(1, now - 1).map((n) => (
                <Mark key={n} bare n={n} total={total} style={{ top: off(n) }} />
              ))}
            </span>
            <span className="absolute -top-[2.5px] right-0 h-[5px] w-7 rounded-l-full bg-float max-md:w-3.5" />
          </span>
        )}
        {children}
      </Page>
    </div>
  );
}

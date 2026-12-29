import clsx from "clsx";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { usePageTitle } from "./hooks";
import { BedGround } from "./Strata";
import { AtSurface } from "./surface/atSurface";
import { FloatingTitle } from "./surface/FloatingTitle";
import { useLeaving } from "./surface/leaving";
import type { TitleMark } from "./surface/titleArt";
import { WaterSurface } from "./surface/WaterSurface";

interface PageProps {
  /** Floats in the surface. Short is good: it is set as large as it fits. */
  title: string;
  /** What is read aloud and printed when the visible title is only a figure. */
  spokenTitle?: string;
  /** Names the browser tab, where the title of the page is not a good name for it: a question, or a figure. */
  name?: string;
  /** Share of the title under water, and marks painted on its side. Only where the depth says something. */
  sink?: number;
  marks?: readonly TitleMark[];
  /** Largest type of the title in px, and the smallest it may get before it goes over more lines. */
  titleMax?: number;
  titleMin?: number;
  /** The most lines the title may take, 4 if not said. */
  titleLines?: number;
  /** The longest text the title may get, where it is a figure that changes. */
  titleLike?: string;
  /** The title is a figure the reader is changing: it stays afloat and only its text changes, without a new drop. */
  steady?: boolean;
  /**
   * Stands beside the title, above the water. On phones it goes over it. When it is so tall that the title would sink
   * to the foot of the window, it goes into the water instead, before the content.
   */
  beside?: ReactNode;
  /** The content begins at the surface instead of a little below it. For a tank that is afloat. */
  flush?: boolean;
  /** One or two sentences above the title. */
  intro?: ReactNode;
  /** Buttons that belong to the whole page, at the right of the air band. */
  actions?: ReactNode;
  /** One small button that stays beside the title on every screen. */
  menu?: ReactNode;
  /** Anything else that belongs above the surface: a search field, the inputs of a tool, a way back. */
  above?: ReactNode;
  /** Bands of their own below the water, each with `air`, `deep` or `bed`. See Band. */
  after?: ReactNode;
  /** The content, in the water. */
  children?: ReactNode;
  className?: string;
}

/** The lowest the surface may lie in the window, as a share of its height. */
const LOWEST = 0.7;

/**
 * Whether what stands beside the title is too tall for that. Decided once for each width, so that nothing goes back
 * and forth while the reader works with it.
 */
function useTooTall(beside: boolean) {
  const air = useRef<HTMLElement>(null);
  const aside = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  useLayoutEffect(() => {
    const room = air.current;
    if (!room || !beside) return;
    let width = window.innerWidth;
    const check = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        setTall(false);
        return;
      }
      const thing = aside.current;
      // Without it the air would be this much lower, or the title alone needs the room.
      if (!thing || thing.contains(document.activeElement)) return;
      if (room.offsetTop + room.offsetHeight > window.innerHeight * LOWEST) setTall(true);
    };
    check();
    const sizes = new ResizeObserver(check);
    sizes.observe(room);
    window.addEventListener("resize", check);
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", check);
    };
  }, [beside, tall]);
  return { air, aside, tall: tall && beside };
}

/**
 * Frame of every page except the tank: the room, the surface with the title afloat, and the water with the content.
 * docs/design.md says what belongs where. Another path is another page, with its own way in and out.
 */
export function Page(props: PageProps) {
  const { pathname } = useLocation();
  return <Section key={pathname} {...props} />;
}

function Section({
  title,
  spokenTitle,
  name = spokenTitle ?? title,
  sink,
  marks,
  titleMax = 168,
  titleMin,
  titleLines,
  titleLike,
  steady = false,
  beside,
  flush = false,
  intro,
  actions,
  menu,
  above,
  after,
  children,
  className,
}: PageProps) {
  const root = useRef<HTMLDivElement>(null);
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  const { air, aside, tall } = useTooTall(Boolean(beside));
  useLeaving(root);
  usePageTitle(name);
  return (
    <div ref={root} className="flex grow flex-col">
      <section
        ref={air}
        data-band
        className="air gutter relative flex min-h-72 flex-col justify-end pt-6 max-md:min-h-48 max-md:pt-3 low:min-h-32"
      >
        {(above || intro || actions || menu) && (
          // Under the water, which covers it when it comes over from the page before.
          <div
            className={clsx(
              "wl-arrive relative z-0 flex items-start justify-between gap-x-12 gap-y-4 pb-7 max-md:gap-x-4 low:pb-3",
              // A single small button stays in the first line beside whatever is there.
              actions && "flex-wrap",
            )}
          >
            <div className="min-w-0 grow">
              {above}
              {intro && <p className="max-w-[62ch] text-lg text-silt">{intro}</p>}
            </div>
            {(actions || menu) && (
              <div className="flex flex-wrap items-center gap-2">
                {actions}
                {menu}
              </div>
            )}
          </div>
        )}
        <div
          className={clsx(
            beside &&
              !tall &&
              "lg:grid lg:grid-cols-2 lg:items-end lg:gap-x-10 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:gap-x-16",
          )}
        >
          {beside && !tall && (
            <div ref={aside} className="wl-arrive relative z-0 pb-6 lg:order-1 lg:pb-10">
              {beside}
            </div>
          )}
          {/* A new title drops in anew. */}
          <FloatingTitle
            key={marks || steady ? "level" : title.replace(/\d+/g, "#")}
            spoken={spokenTitle}
            sink={sink}
            marks={marks}
            max={titleMax}
            min={titleMin}
            lines={titleLines}
            like={titleLike}
            delay={90}
            water={surface}
          >
            {title}
          </FloatingTitle>
        </div>
      </section>
      <section data-band className="deep relative grow">
        <WaterSurface />
        {/* The title is drawn here, so that it rides on the water and what swims in it can pass before it. */}
        <div ref={setSurface} aria-hidden className="absolute inset-x-0 top-0 z-[3]" />
        <div
          className={clsx(
            "wl-arrive gutter relative pb-24 max-md:pb-16",
            !flush && "pt-20 max-md:pt-22",
            className,
          )}
        >
          {beside && tall && (
            // So close to the surface the water is too bright for quiet words.
            <div
              className={clsx(
                "mb-16 [--silt:var(--ink)] max-md:mb-12",
                flush && "pt-20 max-md:pt-22",
              )}
            >
              {beside}
            </div>
          )}
          <AtSurface value={!tall}>{children}</AtSurface>
        </div>
      </section>
      {after}
    </div>
  );
}

interface BandProps {
  /** Which layer of the section this is. */
  kind: "air" | "deep" | "bed";
  children: ReactNode;
  id?: string;
  className?: string;
}

/** A full-width part of a page below the water: the tank bottom, or the room under the tank. */
export function Band({ kind, children, id, className }: BandProps) {
  return (
    <section
      id={id}
      data-band
      className={clsx(kind, "gutter relative py-20 max-md:py-14", className)}
    >
      {kind === "bed" && <BedGround />}
      <div className="relative">{children}</div>
    </section>
  );
}

interface SplitProps {
  /** The tank, afloat, and its verdict. Stays in view while the other side scrolls. Nothing leaves one column. */
  aside: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Two columns for planning: the tank on the left, the controls on the right. Stacks on narrow screens. */
export function Split({ aside, children, className }: SplitProps) {
  return (
    <div
      className={clsx(
        "grid gap-x-10 gap-y-3 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:gap-x-16",
        className,
      )}
    >
      {aside && (
        // Low enough that the rim of the tank, which stands out of the water, comes to rest below the header. When
        // something comes or goes above the window, the browser keeps the other side in its place, not this one.
        <div className="min-w-0 [overflow-anchor:none] lg:sticky lg:top-[calc(var(--bar-top)+4.5rem)] lg:self-start">
          {aside}
        </div>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

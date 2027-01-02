import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { useDesign } from "../../../domain/store";
import { Marker } from "../../../ui";
import { isCalm } from "../../../ui/motion";
import { materialPicture } from "./materials";

/**
 * The end of a row that goes on. It is painted over the row in the colour of the tray, because a mask has the browser
 * draw everything in the row apart, and the 3D view waits for that.
 */
export const Fade = ({ side, className }: { side: "left" | "right"; className: string }) => (
  <span
    aria-hidden
    className={clsx(
      "pointer-events-none absolute inset-y-0 from-paper/0 to-paper",
      side === "left" ? "left-0 bg-linear-to-l" : "right-0 bg-linear-to-r",
      className,
    )}
  />
);

interface ShelfProps {
  children: ReactNode;
  className?: string;
}

/**
 * A board of the stand's own material with things on it, as long as it has to be. It runs sideways: with a finger,
 * the wheel or the two drops at its ends. `--shelf` is the height that a thing has on it.
 */
export function Shelf({ children, className }: ShelfProps) {
  const { material } = useDesign().scene.stand;
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = scroller.current;
    const row = el?.firstElementChild;
    if (!el || !row) return;
    const look = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
      setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (el.scrollWidth <= el.clientWidth) return;
      event.preventDefault();
      el.scrollLeft += event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY;
    };
    // What is in use now is in view from the start.
    const here = el.querySelector("[data-here]")?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (here && here.right > box.right - 32)
      el.scrollLeft += here.left + here.width / 2 - box.left - box.width / 2;
    el.addEventListener("scroll", look, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    const sizes = new ResizeObserver(look);
    sizes.observe(el);
    sizes.observe(row);
    return () => {
      el.removeEventListener("scroll", look);
      el.removeEventListener("wheel", onWheel);
      sizes.disconnect();
    };
  }, []);

  const step = (direction: 1 | -1) => () => {
    const el = scroller.current;
    el?.scrollBy({
      left: direction * el.clientWidth * 0.75,
      behavior: isCalm() ? "auto" : "smooth",
    });
  };

  return (
    <div className={clsx("relative min-w-0", className)}>
      <div
        ref={scroller}
        className="hide-scrollbar overflow-x-auto overflow-y-clip overscroll-x-contain"
      >
        <div className="relative flex w-max min-w-full items-start gap-11 px-6 @max-3xl:gap-8 @max-3xl:px-5">
          {/* In the evening a lamp shines up the wall, so that black things show against it. */}
          <span
            aria-hidden
            className="absolute inset-x-0 top-7 hidden h-(--shelf) mask-r-from-[calc(100%-5rem)] bg-[radial-gradient(120%_100%_at_50%_100%,rgb(190_222_205/0.34),rgb(190_222_205/0.14)_55%,transparent)] dark:block"
          />
          <span
            aria-hidden
            className="absolute inset-x-0 top-[calc(1.75rem+var(--shelf))] h-2.5 bg-repeat-x shadow-[inset_0_1px_0_rgb(255_255_255/0.4),inset_0_-3px_3px_rgb(0_0_0/0.35),0_5px_8px_-2px_rgb(4_30_27/0.35)]"
            style={{
              backgroundImage: `url(${materialPicture(material)})`,
              backgroundSize: "256px auto",
            }}
          />
          {children}
        </div>
      </div>
      {/* It ends softly where the bench stands beside it. */}
      {more.right && <Fade side="right" className="w-10" />}
      {/* The keyboard moves along the shelf by itself, and a finger has no use for them. */}
      {(["left", "right"] as const).map((side) => {
        const Icon = side === "left" ? ChevronLeft : ChevronRight;
        return (
          <button
            key={side}
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={step(side === "left" ? -1 : 1)}
            className={clsx(
              "pane pinch absolute top-[calc(1.75rem+var(--shelf)/2)] flex size-11 -translate-y-1/2 items-center justify-center rounded-full shadow-float pointer-coarse:hidden",
              side === "left" ? "left-3" : "right-3",
              !more[side] && "pointer-events-none scale-60 opacity-0",
            )}
          >
            <Icon className="size-5" strokeWidth={2.25} />
          </button>
        );
      })}
    </div>
  );
}

interface GroupProps {
  label: string;
  /** The section above already says it. */
  hideLabel?: boolean;
  /** One of its things is always in use, and choosing another takes its place. */
  choice?: boolean;
  children: ReactNode;
}

/** Things that belong together, with their name over them. It stays in view while they pass. */
export function ShelfGroup({ label, hideLabel = false, choice = false, children }: GroupProps) {
  const id = useId();
  return (
    <div role={choice ? "radiogroup" : "group"} aria-labelledby={id} className="shrink-0">
      <h3
        id={id}
        className={clsx(
          "h-7 font-sans text-sm leading-5 font-semibold tracking-normal text-silt",
          !hideLabel && "sticky left-6 w-max @max-3xl:left-5",
        )}
      >
        <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      </h3>
      <div className="relative flex gap-7 @max-3xl:gap-5">
        <Marker active="[data-here] [data-name]" shape="behind" />
        {children}
      </div>
    </div>
  );
}

interface FaceProps {
  picture: ReactNode;
  name: string;
  /** Size, or whatever else tells it from its neighbours. */
  detail?: string;
  /** The detail is a size and a price, which stay on one line and give the thing its width. */
  shop?: boolean;
  /** How it suits this tank. A caution stands out. */
  note?: { text: string; caution: boolean } | null;
  /** Hangs from above instead of standing on the board. */
  hangs?: boolean;
}

const HOLDER =
  "group/thing relative flex w-min flex-col items-center rounded-md text-center outline-offset-4";
/** Wide enough for the longest word of a name, or for the words about how a piece suits the tank. */
const widthOf = (shop: boolean | undefined) => (shop ? "min-w-36" : "min-w-26 @max-3xl:min-w-22");

function Face({ picture, name, detail, shop = false, note, hangs = false }: FaceProps) {
  return (
    <>
      <span
        className={clsx(
          "relative flex h-(--shelf) justify-center",
          hangs ? "items-start pb-3" : "items-end",
        )}
      >
        {!hangs && (
          <span
            aria-hidden
            className="absolute inset-x-[8%] -bottom-0.5 h-2 rounded-[50%] bg-[#04181a]/45 blur-[3px] transition-[scale,opacity] duration-400 ease-press group-hover/thing:scale-x-85 group-hover/thing:opacity-60 group-aria-pressed/thing:scale-x-75 group-aria-pressed/thing:opacity-50"
          />
        )}
        {/* It comes up towards the hand, and stays up while it is in it. */}
        <span className="relative block transition-[translate] duration-400 ease-press group-hover/thing:-translate-y-1.5 group-active/thing:translate-y-0 group-aria-pressed/thing:-translate-y-1.5">
          {picture}
        </span>
      </span>
      <span className="mt-3.5 block">
        {/* Wider than its words by the sides of the drop, so that no name wraps earlier for them. */}
        <span className="-mx-2.5 block pb-0.5">
          <span
            data-name
            className="relative inline-block px-2.5 py-1 text-sm leading-4.5 font-semibold transition-colors duration-200 group-aria-pressed/thing:text-paper group-has-checked/thing:text-paper"
          >
            {name}
          </span>
        </span>
        {detail && (
          <span
            className={clsx("block text-sm leading-4.5 text-silt", shop && "whitespace-nowrap")}
          >
            {detail}
          </span>
        )}
        {note && (
          <span
            className={clsx(
              "mt-0.5 block text-sm leading-4.5",
              note.caution ? "text-amber" : "text-ink",
            )}
          >
            {note.text}
          </span>
        )}
      </span>
    </>
  );
}

interface ThingProps extends FaceProps, Omit<ComponentProps<"button">, "name" | "children"> {
  chosen?: boolean;
}

/** Something on the shelf that a press takes in the hand or puts to use. */
export function Thing({
  picture,
  name,
  detail,
  shop,
  note,
  hangs,
  chosen,
  className,
  ...rest
}: ThingProps) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      data-here={chosen ? "" : undefined}
      className={clsx(HOLDER, widthOf(shop), className)}
      {...rest}
    >
      <Face picture={picture} name={name} detail={detail} shop={shop} note={note} hangs={hangs} />
    </button>
  );
}

interface ChoiceProps extends FaceProps {
  /** Radio buttons with the same group belong together. */
  group: string;
  chosen: boolean;
  onChoose: () => void;
}

/** One of several things of which exactly one is in use. */
export function Choice({ group, chosen, onChoose, ...face }: ChoiceProps) {
  return (
    <label
      data-here={chosen ? "" : undefined}
      className={clsx(
        HOLDER,
        widthOf(face.shop),
        "cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-ink",
      )}
    >
      <input
        type="radio"
        name={group}
        checked={chosen}
        onChange={onChoose}
        className="absolute size-px opacity-0"
      />
      <Face {...face} />
    </label>
  );
}

/** Sliders and switches beside the shelf. On phones they stand under it. */
export function Bench({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={clsx(
        "shrink-0 overflow-y-auto px-6 pt-1 pb-5 @max-3xl:overflow-visible @max-3xl:px-5 @max-3xl:pt-3",
        wide
          ? "space-y-4 @3xl:w-80 @7xl:w-152 @7xl:columns-2 @7xl:gap-10 @7xl:*:break-inside-avoid"
          : "space-y-4 @3xl:w-84",
      )}
    >
      {children}
    </div>
  );
}

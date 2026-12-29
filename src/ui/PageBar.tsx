import clsx from "clsx";
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { useStickyBar } from "./hooks";
import { useTone } from "./shell/strata";
import { dock, onLevel, titleIsOver } from "./surface/level";

const never = () => () => {};
const findSlot = () => document.getElementById("page-bars");

/** Listens to whatever moves things in the window: scrolling, the water, another size. */
function onMove(listener: () => void): () => void {
  const quiet = onLevel(listener);
  const events = ["scroll", "resize"] as const;
  for (const name of events) window.addEventListener(name, listener, { passive: true });
  return () => {
    quiet();
    for (const name of events) window.removeEventListener(name, listener);
  };
}

/** The ground of the header reaches down behind the bar while it is there. */
function useGroundBehind(shown: boolean): void {
  useLayoutEffect(() => {
    if (!shown) return;
    const { dataset } = document.documentElement;
    dataset.pageBar = "";
    return () => {
      delete dataset.pageBar;
    };
  }, [shown]);
}

interface PageBarProps {
  /**
   * What the bar says or does again. It is there while that is out of sight above the header. Without it, that is the
   * title of the page.
   */
  repeats?: RefObject<Element | null>;
  /** One line that fits 320 px, or that scrolls sideways by itself. */
  children: ReactNode;
  className?: string;
}

/**
 * The one bar a page may have that stays in view: a line that continues the header, in the same layer and on the same
 * ground. Goes anywhere in the page, once. Not there in low windows, where it would cover the text.
 */
export function PageBar(props: PageBarProps) {
  // Beside the header, so that the keyboard finds it there, and so that no moving water carries it along.
  const slot = useSyncExternalStore(never, findSlot, () => null);
  return slot && createPortal(<Line {...props} />, slot);
}

function Line({ repeats, children, className }: PageBarProps) {
  const gone = useSyncExternalStore(
    onMove,
    () => {
      if (!repeats) return titleIsOver(dock());
      const box = repeats.current?.getBoundingClientRect();
      return box !== undefined && box.bottom < dock();
    },
    () => false,
  );
  // It does not leave while the keyboard is in it.
  const [held, setHeld] = useState(false);
  const shown = gone || held;
  const tone = useTone();
  const bar = useStickyBar<HTMLDivElement>("top");
  useGroundBehind(shown);
  return (
    <div
      className={clsx(
        tone,
        "fixed inset-x-0 top-(--bar-top) z-30 overflow-y-clip bg-transparent bg-none low:hidden print:hidden",
        !shown && "pointer-events-none",
      )}
    >
      <div
        ref={bar}
        inert={!shown}
        onFocus={(event) => setHeld(event.target.matches(":focus-visible"))}
        onBlur={() => setHeld(false)}
        className={clsx(
          "gutter flex h-(--page-bar) items-center gap-x-4 transition-[translate] duration-420 ease-settle",
          !shown && "-translate-y-full",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

interface DockingBarProps {
  children: ReactNode;
  className?: string;
}

/**
 * The same for something that stands in the page itself, such as a search field: it scrolls with the page until it
 * reaches the header, and stays there on the header's ground while the element around it lasts.
 */
export function DockingBar({ children, className }: DockingBarProps) {
  const bar = useStickyBar<HTMLDivElement>("top");
  const docked = useSyncExternalStore(
    onMove,
    useCallback(() => {
      const top = bar.current?.getBoundingClientRect().top;
      return top !== undefined && window.scrollY > 0 && Math.abs(top - dock()) < 1;
    }, [bar]),
    () => false,
  );
  const tone = useTone();
  useGroundBehind(docked);
  return (
    <div
      ref={bar}
      data-docked={docked || undefined}
      className={clsx(
        docked && [tone, "bg-transparent bg-none"],
        "sticky top-(--bar-top) z-30 flex min-h-(--page-bar) items-center gap-x-4 low:static print:static",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The dark ground of the places bar, risen behind a bar of the page that floats above it on phones, so that no text
 * shows between the two. Goes into the `sticky` element around that bar, before it. The bar itself has the ref of
 * `useStickyBar("bottom")`.
 */
export function FootGround({ className = "md:hidden" }: { className?: string }) {
  const ground = useRef<HTMLDivElement>(null);
  const floats = useSyncExternalStore(
    onMove,
    useCallback(() => {
      const holder = ground.current?.parentElement;
      if (!holder) return true;
      const room = Number.parseFloat(getComputedStyle(holder).bottom) || 0;
      return window.innerHeight - holder.getBoundingClientRect().bottom < room + 1.5;
    }, []),
    () => true,
  );
  return (
    <div
      ref={ground}
      aria-hidden
      className={clsx(
        "wl-foot-ground deep starting:opacity-0 print:hidden",
        className,
        !floats && "opacity-0",
      )}
    />
  );
}

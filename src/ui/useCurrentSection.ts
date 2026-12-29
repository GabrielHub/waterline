import { useCallback, useEffect, useRef, useState } from "react";

/** A section is being read once its top has passed this share of the window. */
const READING_LINE = 0.4;
/** So far under the room that a jump leaves over a section, px, it counts as read as well. */
const ARRIVED = 120;
/** Without a scroll event for this long, a jump has ended. */
const STILL_MS = 180;

/**
 * Which part of a page is being read, by the ids of its parts in the order of the page. Null over the first one. The
 * second value takes the marker to a part at once, for a press on its link: there it waits until the page is scrolled
 * again by hand, also when the page ends before the part can come up to the line.
 */
export function useCurrentSection(
  ids: readonly string[],
): [here: string | null, aim: (id: string | null) => void] {
  const [here, setHere] = useState<string | null>(null);
  /** On the way to a part, there, or not asked to go anywhere. */
  const aimed = useRef<"going" | "there" | null>(null);
  const timer = useRef(0);
  const list = ids.join(" ");

  const wait = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      aimed.current = "there";
    }, STILL_MS);
  }, []);

  useEffect(() => {
    const parts = list.split(" ");
    let frame = 0;
    const find = () => {
      frame = 0;
      if (aimed.current) return;
      const line = window.innerHeight * READING_LINE;
      const passed = parts.filter((id) => {
        const part = document.getElementById(id);
        if (!part) return false;
        const room = Number.parseFloat(getComputedStyle(part).scrollMarginTop) || 0;
        return part.getBoundingClientRect().top < Math.max(line, room + ARRIVED);
      });
      const atEnd =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setHere((atEnd ? parts.at(-1) : passed.at(-1)) ?? null);
    };
    const later = () => {
      frame ||= requestAnimationFrame(find);
    };
    const onScroll = () => {
      if (aimed.current === "going") wait();
      else aimed.current = null;
      later();
    };
    find();
    // Parts get higher when their data arrives.
    const sizes = new ResizeObserver(later);
    const main = document.querySelector("#main");
    if (main) sizes.observe(main);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer.current);
      sizes.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", later);
    };
  }, [list, wait]);

  const aim = useCallback(
    (id: string | null) => {
      aimed.current = "going";
      setHere(id);
      wait();
    },
    [wait],
  );
  return [here, aim];
}

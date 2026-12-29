import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { RefObject, SyntheticEvent } from "react";
import { common } from "../copy/common";
import { useUi } from "./settings";

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useReducedMotion = () => useMedia("(prefers-reduced-motion: reduce)");
/** Whether the evening colours are on, by choice or because the device is dark. */
export function useEvening(): boolean {
  const theme = useUi((s) => s.theme);
  const dark = useMedia("(prefers-color-scheme: dark)");
  return theme === "dark" || (theme === "system" && dark);
}
/** Matches Tailwind's md breakpoint, where the shell swaps its bottom bar for the top one. */
export const useIsPhone = () => useMedia("(width < 48rem)");

/**
 * Content width of an element in CSS pixels. 0 until measured. Give the element `contain: inline-size`
 * when its content is sized from the result, or that content can hold its container open.
 */
export function useWidth<T extends Element>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Whether an element has ever been in the window or close to it. For pictures that a style sets, which cannot be lazy. */
export function useNear<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries.some((entry) => entry.isIntersecting)),
      { rootMargin: "300px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near];
}

/**
 * For a bar of a page that stays in view, at the bottom of the window or under the top bar. Messages and whatever
 * takes the focus keep clear of it. Give the bar the ref.
 */
export function useStickyBar<T extends HTMLElement>(
  edge: "top" | "bottom",
  sticks = true,
): RefObject<T | null> {
  const bar = useRef<T>(null);
  useLayoutEffect(() => {
    const node = bar.current;
    if (!node || !sticks) return;
    const { style } = document.documentElement;
    const cover = `--cover-${edge}`;
    // Its own controls are always in view, so using one must not move the page.
    node.style.setProperty(cover, "0px");
    const measure = () => style.setProperty(cover, `${node.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
      style.removeProperty(cover);
    };
  }, [edge, sticks]);
  return bar;
}

/** Always the newest callback, without re-running the effect that uses it. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Closes a modal dialog when its backdrop is pressed. A press that began inside, for example to select text in a
 * field, may end on the backdrop without closing anything.
 */
export function useBackdrop(onClose: () => void) {
  const pressed = useRef(false);
  const isBackdrop = (event: SyntheticEvent) => event.target === event.currentTarget;
  return {
    onPointerDown: (event: SyntheticEvent) => {
      pressed.current = isBackdrop(event);
    },
    onClick: (event: SyntheticEvent) => {
      if (pressed.current && isBackdrop(event)) onClose();
    },
  };
}

/** Names the browser tab. Page does it with its title or `name`; only what is no Page calls this itself. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title === common.brand ? title : `${title} | ${common.brand}`;
  }, [title]);
}

/** Stays true for a moment after closing, so content is still there while the panel leaves. */
export function useLingering(open: boolean, ms = 240): boolean {
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => setPresent(false), ms);
    return () => clearTimeout(timer);
  }, [open, ms]);
  return open || present;
}

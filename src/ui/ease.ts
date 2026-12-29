import type { SPRING } from "./motion";

const cache = new Map<string, string>();

/** The spring of the same name from src/index.css, as an easing for `element.animate`. */
export function springEasing(name: keyof typeof SPRING): string {
  let easing = cache.get(name);
  if (easing === undefined) {
    const css = getComputedStyle(document.documentElement).getPropertyValue(`--spring-${name}`);
    easing = css.replace(/\s+/g, " ").trim();
    if (!CSS.supports("transition-timing-function", easing)) easing = "ease-out";
    cache.set(name, easing);
  }
  return easing;
}

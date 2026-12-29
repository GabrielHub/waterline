import { springEasing } from "../../ui/ease";
import { isCalm } from "../../ui/motion";

const settle = { duration: 620, easing: springEasing("settle") };

/** Where the words stand that were just written or pressed. They have the focus then. */
export function placeOfWords(): DOMRect | null {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const { left, top, width, height } = el.getBoundingClientRect();
  const { paddingLeft, paddingTop } = getComputedStyle(el);
  return new DOMRect(
    left + Number.parseFloat(paddingLeft),
    top + Number.parseFloat(paddingTop),
    width,
    height,
  );
}

/** Goes on from where something stood in the window to where it is now. */
export function comeFrom(el: HTMLElement, { left, top }: DOMRect): void {
  if (isCalm()) return;
  const to = el.getBoundingClientRect();
  el.animate({ translate: [`${left - to.left}px ${top - to.top}px`, "0px 0px"] }, settle);
}

/**
 * The edges of a pane spring from its old place to the new one, and what is written in it stays undistorted. A copy of
 * the old pane does that behind a smaller one.
 */
export function shrinkFrom(el: HTMLElement, from: DOMRect): void {
  if (isCalm()) return;
  const to = el.getBoundingClientRect();
  const edges = (box: DOMRect): string =>
    `inset(${box.top - from.top}px ${from.right - box.right}px ${from.bottom - box.bottom}px ${box.left - from.left}px round 1.75rem)`;
  const pane = document.createElement("div");
  pane.className = "pane absolute -z-10";
  Object.assign(pane.style, {
    left: `${from.left - to.left}px`,
    top: `${from.top - to.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
  });
  el.append(pane);
  pane.animate({ clipPath: [edges(from), edges(to)] }, settle).onfinish = () => pane.remove();
}

let frame = 0;

/**
 * Lets the colours that change now do so in this one frame. Words that follow later than their ground lie dark on dark
 * for a moment. `bars` means only the header and what docks under it. The rules are in index.css.
 */
export function atOnce(what: "all" | "bars"): void {
  const root = document.documentElement;
  if (root.dataset.atOnce !== "all") root.dataset.atOnce = what;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => delete root.dataset.atOnce);
  });
}

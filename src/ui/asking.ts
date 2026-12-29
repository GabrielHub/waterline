/** Where a question goes from outside the ask page. The page answers it once and then cleans the address. */
export const askUrl = (question: string): string => `/ask?q=${encodeURIComponent(question)}`;

/** Ask boxes that exist right now, oldest first, so the "/" key can find one. */
const boxes = new Set<HTMLElement>();

export function registerAskBox(el: HTMLElement): () => void {
  boxes.add(el);
  return () => boxes.delete(el);
}

/** Puts the cursor in the newest ask box that can be seen. False when the page has none. */
export function focusAskBox(): boolean {
  const box = [...boxes]
    .reverse()
    .find((el) => !el.closest("[inert]") && el.checkVisibility({ visibilityProperty: true }));
  box?.focus();
  return box !== undefined;
}

/** Nobody types into these. A slider and a choice only move with the keys below. */
const NOT_TYPED = "[type=radio], [type=checkbox], [type=range]";
const MOVES = /^(Arrow.*|Page(Up|Down)|Home|End)$/;

/** True while the person is typing somewhere or moving a control, or has a dialog to deal with first. */
export function shortcutBlocked({ target, key }: Pick<KeyboardEvent, "target" | "key">): boolean {
  if (document.querySelector("dialog:modal")) return true;
  if (!(target instanceof HTMLElement)) return false;
  if (target.matches(NOT_TYPED)) return MOVES.test(key);
  return target.isContentEditable || target.closest("input, textarea, select") !== null;
}

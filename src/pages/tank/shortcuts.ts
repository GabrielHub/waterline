export type Command =
  | "feed"
  | "touch"
  | "ink"
  | "decorate"
  | "orbit"
  | "dive"
  | "follow"
  | "drift"
  | "lamp"
  | "sound"
  | "photo"
  | "hide"
  | "help"
  | "leave"
  | "undo"
  | "redo"
  | "duplicate"
  | "remove"
  | "larger"
  | "smaller"
  | "raise"
  | "lower"
  | "tilt-left"
  | "tilt-right"
  | "tilt-forward"
  | "tilt-back";

export interface KeyContext {
  decorating: boolean;
  /** An item in the tank is selected. */
  selected: boolean;
  /** Letters steer while diving, so the ones used for swimming do nothing else. */
  diving: boolean;
}

type Press = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

const ANYWHERE: Record<string, Command> = {
  f: "feed",
  t: "touch",
  i: "ink",
  d: "decorate",
  "1": "orbit",
  "2": "dive",
  "3": "follow",
  "4": "drift",
  l: "lamp",
  m: "sound",
  p: "photo",
  h: "hide",
  "?": "help",
  escape: "leave",
};

const SELECTED: Record<string, Command> = {
  delete: "remove",
  backspace: "remove",
  "+": "larger",
  "=": "larger",
  "-": "smaller",
  pageup: "raise",
  pagedown: "lower",
  ",": "tilt-left",
  ".": "tilt-right",
  "<": "tilt-forward",
  ">": "tilt-back",
};

const SWIMS = /^[wasdeqc]$/;

/** What a key press means on the tank page, or null when it means nothing here. */
export function commandFor(
  press: Press,
  { decorating, selected, diving }: KeyContext,
): Command | null {
  const key = press.key.toLowerCase();
  if (press.altKey) return null;
  if (press.ctrlKey || press.metaKey) {
    if (!decorating) return null;
    if (key === "z") return press.shiftKey ? "redo" : "undo";
    if (key === "y") return "redo";
    return key === "d" && selected ? "duplicate" : null;
  }
  if (selected && Object.hasOwn(SELECTED, key)) return SELECTED[key];
  if (diving && SWIMS.test(key)) return null;
  return Object.hasOwn(ANYWHERE, key) ? ANYWHERE[key] : null;
}

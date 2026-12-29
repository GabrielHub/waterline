import { useSyncExternalStore } from "react";

/** Where the water stands in the window, in px from the top. Pages report it, the shell and the next page read it. */
interface Level {
  /** Follows the page while it scrolls and the water while it runs. Null on pages without a surface. */
  y: number | null;
  /** How far the title hangs down under it, in px. */
  draught: number;
}

let level: Level = { y: null, draught: 0 };
/** What the next page starts from. Survives the moment between two pages. */
let parting: number | null = null;
const listeners = new Set<() => void>();

function set(next: Level): void {
  if (level.y === next.y && level.draught === next.draught) return;
  level = next;
  for (const listener of listeners) listener();
}

export function reportLevel(y: number | null): void {
  if (y !== null) parting = y;
  set({ ...level, y });
}

export const reportDraught = (draught: number): void => set({ ...level, draught });

/** The height of the header. The page after the tank starts right under it, or the header would change twice. */
const TANK_PX = 72;

/** The tank page is under water to the top. The page after it starts there and drains. */
export function leaveUnderWater(): void {
  parting = TANK_PX;
}

/** The level as it is now. */
export const levelNow = (): number | null => level.y;

/** The level of the page before. Null on the first page of a visit. */
export const lastLevel = (): number | null => parting;

/** Tells `listener` whenever the level or the title moves. */
export function onLevel(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the water has passed a height of the window, for things that stay in view while the page scrolls. */
export const useSubmerged = (height: number): boolean =>
  useSyncExternalStore(
    onLevel,
    () => level.y !== null && level.y < height,
    () => false,
  );

/** Whether the title is out of sight above this height of the window, with the part of it that is under water. */
export const titleIsOver = (height: number): boolean =>
  level.y !== null && level.y + level.draught < height;

/** Where the header ends, px from the top of the window. The bars of a page dock there. */
export const dock = (): number => document.querySelector("header")?.offsetHeight ?? 0;

/** Whether the title of the page has gone behind the header, for something that says it again further down. */
export const useTitleGone = (): boolean =>
  useSyncExternalStore(
    onLevel,
    () => titleIsOver(dock()),
    () => false,
  );

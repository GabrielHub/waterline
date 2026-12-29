import { useApp } from "../domain/store";
import type { TankDesign } from "../domain/types";

/** Changes in quick succession, such as holding a button or dragging a slider, are taken back as one. */
const TOGETHER_MS = 900;
const KEEP = 20;

/** The open tank as it was before each change on this page, newest last. */
let past: TankDesign[] = [];
let last = 0;
/** Who is changing tanks right now, when it is not the person at this tab. */
let by: "undo" | "another tab" | null = null;

useApp.persist.onHydrate(() => {
  by = "another tab";
});
useApp.persist.onFinishHydration(() => {
  by = null;
});

useApp.subscribe((now, before) => {
  if (now.designs === before.designs || by === "undo") return;
  const tank = before.designs[now.activeId];
  const same = Object.keys(now.designs).length === Object.keys(before.designs).length;
  // Tanks that came or went, and what another tab changed, are not a change to go back from.
  if (by || !same || !tank || tank === now.designs[now.activeId]) {
    past = [];
    return;
  }
  const time = Date.now();
  const goesOn = past.at(-1)?.id === tank.id && time - last < TOGETHER_MS;
  last = time;
  if (!goesOn) past = [...past, tank].slice(-KEEP);
});

/** Puts a tank back as it was before the newest change. */
export function putBack(before: TankDesign): void {
  past = past.slice(0, -1);
  last = 0;
  by = "undo";
  useApp.getState().add(before);
  by = null;
}

/** Takes back the newest change that was made on this page. False when there is none. */
export function takeBack(): boolean {
  const before = past.at(-1);
  if (before) putBack(before);
  return before !== undefined;
}

/** What was changed on another page is out of sight, and nobody would see it go back. */
export function forgetChanges(): void {
  past = [];
}

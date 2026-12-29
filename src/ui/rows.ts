import type { KeyboardEvent } from "react";

const rowsOf = (panel: Element) => [...panel.querySelectorAll<HTMLElement>("[data-row]")];

/** Puts the focus on the chosen row of a list in a panel, or on the first. */
export function focusRow(panel: Element): void {
  const rows = rowsOf(panel);
  (rows.find((row) => row.ariaCurrent) ?? rows[0])?.focus();
}

/** The arrow keys go from row to row, as in every menu. A slider or a field in the same panel keeps its own keys. */
export function moveRow(event: KeyboardEvent<HTMLElement>): void {
  const rows = rowsOf(event.currentTarget);
  const at = rows.indexOf(event.target as HTMLElement);
  if (at < 0) return;
  const last = rows.length - 1;
  const goes: Record<string, number> = {
    ArrowDown: at === last ? 0 : at + 1,
    ArrowUp: at === 0 ? last : at - 1,
    Home: 0,
    End: last,
  };
  const to = goes[event.key];
  if (to === undefined) return;
  event.preventDefault();
  rows[to].focus();
}

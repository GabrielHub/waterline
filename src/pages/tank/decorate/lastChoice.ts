/** The button in the list that was pressed last. */
let last: HTMLElement | null = null;

export const rememberChoice = (button: HTMLElement): void => {
  last = button;
};

/** Escape in the tank leads back to the list, so the next piece can be chosen without tabbing through the whole page. */
export function backToList(): void {
  if (last?.isConnected && document.activeElement instanceof HTMLCanvasElement) last.focus();
}

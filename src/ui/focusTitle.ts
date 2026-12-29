/** Puts the keyboard and screen readers at the title of the page, without moving the page. */
export function focusTitle(): void {
  const heading = document.querySelector<HTMLElement>("#main h1");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

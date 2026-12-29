/** Knows whether the open page has all it needs, so that nothing is fetched for other pages before that. */

/** After what arrived last, a page gets this long to ask for more. */
const QUIET_MS = 100;

let open = 0;
let begun = 0;
let waiting: (() => void)[] = [];

/** Something begins that the page needs. Call the result when it is over, however it ended. */
export function hold(): () => void {
  let held = true;
  open += 1;
  begun += 1;
  return () => {
    if (!held) return;
    held = false;
    open -= 1;
    if (open > 0) return;
    for (const go of waiting.splice(0)) go();
  };
}

/** Counts a request of the page until it has ended. */
export function arriving<T>(work: Promise<T>): Promise<T> {
  const release = hold();
  work.then(release, release);
  return work;
}

export const pause = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));

/** A gap between frames, with the milliseconds left in it. Safari has no such thing and gets a short pause. */
export const idle = (): Promise<number> =>
  typeof requestIdleCallback === "undefined"
    ? pause(60).then(() => 8)
    : new Promise((go) => requestIdleCallback((gap) => go(Math.max(4, gap.timeRemaining()))));

/** Pictures in the window that are still on their way. */
const pictures = (): boolean =>
  Array.from(document.images).some((image) => {
    if (image.complete) return false;
    const { top, bottom, width } = image.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < window.innerHeight;
  });

const online = (): Promise<unknown> | undefined =>
  navigator.onLine
    ? undefined
    : new Promise((go) => window.addEventListener("online", go, { once: true }));

/** Resolves when the page is online, has all it asked for and is at rest. */
export async function settled(): Promise<void> {
  for (;;) {
    await online();
    if (open > 0) await new Promise<void>((go) => waiting.push(go));
    const before = begun;
    await pause(QUIET_MS);
    await idle();
    if (open === 0 && begun === before && !pictures()) return;
  }
}

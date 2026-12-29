import { clamp } from "../shapes";
import type { Sitter } from "./plate";

/**
 * Where engravings are printed and kept. A plate takes 4 ms in a list and up to a fifth of a second as a large
 * picture, so workers print them, those in view first. Only they have the code that draws. A print is a picture file with an address
 * of its own: an <img> shows it like any photo, and the canvas of a swimming animal loads it like any photo.
 */

export interface Order {
  sitter: Sitter;
  /** Pixels of the screen. */
  width: number;
}
interface Waiting extends Order {
  key: string;
  /** Whether somebody can see the place it is meant for. */
  urgent: boolean;
  done: (url: string) => void;
  failed: () => void;
}
interface Print {
  url: string;
  bytes: number;
}

const prints = new Map<string, Print>();
const promised = new Map<string, Promise<string>>();
const queue: Waiting[] = [];

/** Somebody at a press: a worker, or this thread when no worker is to be had. */
interface Hand {
  worker: Worker | null;
  order: Waiting | null;
}
const hands: Hand[] = [];
/** Two presses keep up with a list that is scrolled fast, and leave the rest of the machine alone. */
const HANDS = 2;

const MOST_BYTES = 48e6;
const [LEAST, STEP, WIDEST] = [32, 8, 1800];

const nameOf = (sitter: Sitter) => `${"form" in sitter ? "plant" : "animal"}:${sitter.id}`;
/** Whole steps, so that places of nearly the same size share a print. */
const sized = (width: number) => clamp(Math.ceil(width / STEP) * STEP, LEAST, WIDEST);

/** The prints of one animal or plant, by width. */
const sizes = new Map<string, Set<number>>();

/** The address of a print that is there already: the smallest that is large enough, else the largest. */
export function printed(sitter: Sitter, width = WIDEST): string | null {
  const name = nameOf(sitter);
  const have = [...(sizes.get(name) ?? [])].toSorted((a, b) => a - b);
  const size = have.find((w) => w >= width) ?? have.at(-1);
  if (size === undefined) return null;
  const key = `${name}@${size}`;
  const print = prints.get(key);
  if (!print) return null;
  // The one used last goes to the end of the line of those to be thrown away.
  prints.delete(key);
  prints.set(key, print);
  return print.url;
}

function keep(name: string, width: number, file: Blob): string {
  const print = { url: URL.createObjectURL(file), bytes: file.size };
  prints.set(`${name}@${width}`, print);
  sizes.set(name, (sizes.get(name) ?? new Set()).add(width));
  let total = 0;
  for (const { bytes } of prints.values()) total += bytes;
  for (const [key, { url, bytes }] of prints) {
    if (total <= MOST_BYTES || url === print.url) break;
    total -= bytes;
    prints.delete(key);
    const [old, w] = key.split("@");
    sizes.get(old)?.delete(Number(w));
    // Pictures that show it have read it long ago.
    URL.revokeObjectURL(url);
  }
  return print.url;
}

function finish(hand: Hand, file: Blob | null): void {
  const { order } = hand;
  hand.order = null;
  if (order) {
    promised.delete(order.key);
    if (file) order.done(keep(nameOf(order.sitter), order.width, file));
    else order.failed();
  }
  work();
}

function hire(): Hand {
  const hand: Hand = { worker: null, order: null };
  hands.push(hand);
  try {
    hand.worker = new Worker(new URL("./press.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return hand;
  }
  hand.worker.addEventListener("message", ({ data }: MessageEvent<Blob | null>) =>
    finish(hand, data),
  );
  // A worker that does not start: the same picture from here, only slower to the hand.
  hand.worker.addEventListener("error", () => {
    hand.worker?.terminate();
    hand.worker = null;
    if (hand.order) give(hand, hand.order);
  });
  return hand;
}

function give(hand: Hand, order: Waiting): void {
  const { sitter, width } = order;
  hand.order = order;
  if (hand.worker) hand.worker.postMessage({ sitter, width } satisfies Order);
  else
    void import("./plate")
      .then(({ printPlate }) => printPlate(sitter, width))
      .then(
        (file) => finish(hand, file),
        () => finish(hand, null),
      );
}

function work(): void {
  while (queue.length) {
    const hand = hands.find(({ order }) => !order) ?? (hands.length < HANDS ? hire() : null);
    if (!hand) return;
    const at = queue.findLastIndex(({ urgent }) => urgent);
    const [order] = queue.splice(Math.max(0, at), 1);
    give(hand, order);
  }
}

/** Has an animal or a plant engraved at least `width` pixels wide, and gives the address of the print. */
export function engrave(sitter: Sitter, width: number, urgent = true): Promise<string> {
  const name = nameOf(sitter);
  const size = sized(width);
  if (sizes.get(name)?.has(size)) return Promise.resolve(printed(sitter, size) ?? "");
  const key = `${name}@${size}`;
  const before = promised.get(key);
  if (before) {
    const at = queue.findIndex((order) => order.key === key);
    if (urgent && at >= 0) queue.push({ ...queue.splice(at, 1)[0], urgent });
    return before;
  }
  const promise = new Promise<string>((done, reject) => {
    queue.push({
      key,
      sitter,
      width: size,
      urgent,
      done,
      failed: () => reject(new Error(`No print of ${name}`)),
    });
  });
  promised.set(key, promise);
  // Everybody who asks in the same moment is heard before the first plate goes to the press.
  queueMicrotask(work);
  return promise;
}

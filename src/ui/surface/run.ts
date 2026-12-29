import { springEasing } from "../ease";
import { everyFrame, isCalm } from "../motion";
import { levelNow, reportLevel } from "./level";
import { disturb, sway } from "./surface";

const RUN_MS = 760;
/** A page that opens in the middle of its text is under water at once, so there the water only has to rise. */
const RISE_MS = 420;
/** Changes smaller than this are not worth a movement, px. */
const LEAST = 2;
/** Where the water has got its darkest, px under the surface: see `.deep` in index.css. */
const DARK_AT = 896;

const topOf = (band: Element): number => band.getBoundingClientRect().top;

/** The run that is on, and how to end it. */
let halt: (() => void) | null = null;
/** For a band on the move: its movement, and where it comes to rest, in px of the page. */
let moving: { run: Animation; band: HTMLElement; rest: number } | null = null;

/** Ends the run that is on. The water is then where it was going. */
export const stopWater = (): void => halt?.();

/**
 * Where the water is at this very moment, also right after the page has changed under it. A long calculation holds up
 * everything here but not the water, so what was reported last may be old.
 */
export function waterNow(): number | null {
  if (!moving) return levelNow();
  const { run, band, rest } = moving;
  run.currentTime =
    Number(run.currentTime) + performance.now() - Number(document.timeline.currentTime);
  return rest - window.scrollY + new DOMMatrixReadOnly(getComputedStyle(band).transform).m42;
}

function follow(run: Animation, now: () => number, done: () => void): void {
  let on = true;
  const end = () => {
    if (!on) return;
    on = false;
    stop();
    halt = null;
    moving = null;
    done();
  };
  const stop = everyFrame(() => {
    if (on) reportLevel(now());
    return on;
  });
  run.finished.then(end, end);
  halt = () => {
    end();
    run.cancel();
  };
}

/** The room over the old level gives way upwards, and the page that is there already comes out from under it. */
function lift(band: HTMLElement, from: number, to: number): void {
  for (const part of band.querySelectorAll(".wl-arrive"))
    for (const arrival of part.getAnimations()) arrival.finish();
  const room = document.createElement("div");
  room.className = "air wl-room";
  room.style.height = `${from}px`;
  document.body.append(room);
  const run = room.animate(
    { transform: ["none", `translateY(${-from - 8}px)`] },
    { duration: RISE_MS, easing: springEasing("settle") },
  );
  follow(
    run,
    () => room.getBoundingClientRect().bottom,
    () => {
      room.remove();
      reportLevel(to);
    },
  );
}

/**
 * Lets the water run from a level of the window to where its band stands now. The title and the content ride on it,
 * except for what is marked `data-glass`, which stays where it is. The header and everything else that asks for the
 * level follow. Whatever ran before gives way to it.
 */
export function runWater(band: HTMLElement, from: number): void {
  halt?.();
  const to = topOf(band);
  const start = Math.max(0, Math.min(window.innerHeight, from));
  const by = start - to;
  if (isCalm() || Math.abs(by) < LEAST || (to <= 0 && start === 0)) {
    reportLevel(to);
    return;
  }
  const swing = Math.sign(by) * Math.min(1, Math.abs(by) / 160);
  sway(swing * 70);
  disturb(document.documentElement.clientWidth * 0.16, swing * -120, 80);
  reportLevel(start);
  if (to <= 0) {
    lift(band, start, to);
    return;
  }
  const timing = { duration: RUN_MS, easing: springEasing("float") };
  for (const mark of band.querySelectorAll("[data-glass]"))
    mark.animate({ transform: [`translateY(${-by}px)`, "none"] }, timing);
  // Water that comes from higher up leaves the ground bare, so it goes on below in the colour that it has there.
  const deep = Math.min(100, (band.offsetHeight / DARK_AT) * 100);
  if (by < 0)
    band.style.boxShadow = `0 ${-by}px color-mix(in srgb, var(--paper) ${deep}%, var(--shallow))`;
  const run = band.animate({ transform: [`translateY(${by}px)`, "none"] }, timing);
  follow(
    run,
    () => topOf(band),
    () => {
      band.style.boxShadow = "";
      if (band.isConnected) reportLevel(topOf(band));
    },
  );
  moving = { run, band, rest: to + window.scrollY };
}

/**
 * The band has moved because something above it got higher or lower. The water takes that up. What opens or closes in
 * many small steps carries it along instead, or it would never arrive.
 */
export function takeUp(band: HTMLElement, gradual: boolean): void {
  const from = waterNow();
  if (from === null) return;
  if (gradual || from <= 0 || topOf(band) <= 0) {
    halt?.();
    reportLevel(topOf(band));
  } else if (Math.abs(topOf(band) - from) >= LEAST) runWater(band, from);
}

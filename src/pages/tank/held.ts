import type { SimController } from "../../sim/api";
import { DESCRIBED } from "./describe";

/**
 * The simulator with its picture. It outlives the page for a while: what took seconds to load and to prepare is still
 * there for somebody who only looked something up.
 */
export interface Held {
  sim: SimController;
  canvas: HTMLCanvasElement;
  /** The tank that is in it. */
  tankId: string;
  ready: boolean;
  /** The graphics card has dropped the picture. It usually comes back. */
  lost: boolean;
  /** Called when one of the two has changed. */
  onChange: () => void;
}

/** After this the memory of the graphics card is worth more than a quick return. */
const KEEP_MS = 4 * 60_000;

let resting: Held | null = null;
let timer = 0;

export function start(create: (canvas: HTMLCanvasElement) => SimController): Held {
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 block size-full";
  canvas.tabIndex = 0;
  // Screen readers pass the arrow keys on to an application, but not to an image.
  canvas.setAttribute("role", "application");
  canvas.setAttribute("aria-describedby", DESCRIBED);
  const held: Held = {
    sim: create(canvas),
    canvas,
    tankId: "",
    ready: false,
    lost: false,
    onChange: () => {},
  };
  const change = (what: Partial<Held>) => () => {
    Object.assign(held, what);
    held.onChange();
  };
  held.sim.on("ready", change({ ready: true }));
  canvas.addEventListener("webglcontextlost", change({ lost: true }));
  canvas.addEventListener("webglcontextrestored", change({ lost: false }));
  return held;
}

function end(held: Held): void {
  held.sim.dispose();
  held.canvas.remove();
}

/** Lets the simulator rest until the next visit. Only one is ever kept. */
export function rest(held: Held): void {
  held.onChange = () => {};
  held.sim.setPaused(true);
  held.sim.setCamera("orbit");
  resting = held;
  timer = window.setTimeout(() => {
    resting = null;
    end(held);
  }, KEEP_MS);
}

/** The one from the last visit, if it is still there and well. */
export function wake(): Held | null {
  window.clearTimeout(timer);
  const held = resting;
  resting = null;
  if (!held?.lost) return held;
  end(held);
  return null;
}

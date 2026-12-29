import { amountIn } from "../figure";
import { everyFrame, isCalm, pull, SPRING } from "../motion";
import type { Moving } from "../motion";
import { levelNow, reportDraught } from "./level";
import { holdTitle, paintFront } from "./front";
import { disturb, isStirred, onSurface, slap, surfaceAt, surfaceSlope } from "./surface";
import { BLEED, paintTitle, printTitle, titleSheet } from "./titleArt";
import type { ShownCell, TitleFace, TitleMark, TitleSheet } from "./titleArt";

export interface Look {
  face: TitleFace;
  marks: readonly TitleMark[];
  /** Colour of the part in the air and of the part in the water. */
  dry: string;
  wet: string;
  /** The water itself, for what has to be read in front of plants and animals. */
  ground: string;
}

/** It never sinks out of sight, however overstocked the tank is. */
const DEEPEST = 1.32;
/** From how high a title falls in, as a share of its height with limits in px, and how fast. */
const HEIGHT = 0.8;
const LEAST_PX = 56;
const MOST_PX = 132;
const GRAVITY = 4600;
/** What the water leaves of its speed, and the push it gets: more than a fingertip, less than a fish. */
const BRAKE = 0.24;
const SPLASH = 105;
/** A leaving title goes down by this much more of its height in this time. */
const GONE_S = 0.2;
const GONE = 0.9;
const HEADER_PX = 72;

interface Rolling {
  text: string;
  rolls: boolean;
  x: Moving;
  /** What stood here before, and how far the new text has come, from 0 to 1. */
  old: string | null;
  turn: Moving;
  /** 1 for more, which rolls up, and -1 for less. */
  way: number;
  /** Leaves for good: the figure has got shorter. */
  leaves: boolean;
}

const still = (value: number): Moving => ({ value, speed: 0 });
const rests = (state: Moving, to: number, near: number): boolean =>
  Math.abs(state.value - to) < near && Math.abs(state.speed) < near * 12;

/** The title on its canvas: it floats, falls in, goes down and rolls its figures, all outside React. */
export class Raft {
  private look: Look | null = null;
  private sheet: TitleSheet | null = null;
  private scale = 1;
  /** Where the resting surface is on the canvas, and where the title begins in the window, px. */
  private surface = 0;
  private left = 0;
  private float: Moving;
  private wanted: number;
  /** Px above the water, while it falls. */
  private fall: Moving | null = null;
  private cells = new Map<string, Rolling>();
  /** Where the figures end. The marks stand there. */
  private end = still(0);
  private rolling = false;
  private stop: (() => void) | null = null;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, sink: number) {
    this.canvas = canvas;
    this.wanted = Raft.within(sink);
    this.float = still(this.wanted);
  }

  static within(sink: number): number {
    return Math.min(DEEPEST, Math.max(0.02, sink));
  }

  /** Sets the title and draws it, `left` px from the left of the window. Figures roll from what was there before. */
  dress(look: Look, left: number): void {
    const { canvas } = this;
    const { face, marks } = look;
    const before = this.look?.face;
    this.look = look;
    this.left = left;
    this.scale = Math.min(3, window.devicePixelRatio || 1);
    const rolls =
      before !== undefined &&
      before.fontPx === face.fontPx &&
      before.lines.length === face.lines.length &&
      before.cells !== face.cells &&
      !isCalm();
    this.turnTo(face, rolls ? before : null);

    // Wide enough for the longer of the two while one gives way to the other.
    const roomy = { ...face, widthPx: Math.max(face.widthPx, rolls ? before.widthPx : 0) };
    const sheet = titleSheet(roomy, marks.length > 0, this.scale);
    this.sheet = sheet;
    this.surface = sheet.baseline + 44;
    const height = this.surface + face.capPx * DEEPEST + face.fontPx * 0.4 + 24;
    canvas.width = Math.ceil((sheet.width + BLEED * 2) * this.scale);
    canvas.height = Math.ceil(height * this.scale);
    canvas.style.width = `${sheet.width + BLEED * 2}px`;
    canvas.style.height = `${height}px`;
    canvas.style.top = `${-this.surface}px`;
    this.report();
    this.print();
    this.paint();
    this.rolling = rolls;
    if (rolls) this.run();
  }

  /**
   * Falls in from above and lands on the water. Not seen for the first `delay` ms, and until then the call can be
   * taken back. Whatever is marked `data-lid` right over it covers it: it comes out from under that.
   */
  drop(delay: number, onStart: () => void): () => void {
    const { canvas, look } = this;
    if (!look || isCalm()) {
      onStart();
      return () => {};
    }
    const height = Math.min(MOST_PX, Math.max(LEAST_PX, look.face.capPx * HEIGHT));
    this.fall = { value: height, speed: 160 };
    this.paint();
    canvas.style.transform = `translateY(${-height}px)`;
    canvas.style.opacity = "0";
    const timer = window.setTimeout(() => {
      onStart();
      this.uncover();
      canvas.style.opacity = "";
      canvas.animate({ opacity: [0, 1] }, { duration: 70 });
      this.run();
    }, delay);
    return () => window.clearTimeout(timer);
  }

  /** Shows what has come out from under the lid. */
  private uncover(): void {
    const lid = document.querySelector("#main [data-lid]")?.getBoundingClientRect();
    if (!lid) return;
    const under = lid.top + lid.height / 2 - this.canvas.getBoundingClientRect().top;
    this.canvas.style.clipPath = under > 0 ? `inset(${under}px 0 0)` : "";
  }

  sinkTo(sink: number): void {
    const target = Raft.within(sink);
    if (target === this.wanted) return;
    const deeper = target > this.wanted;
    this.wanted = target;
    this.report();
    this.print();
    if (isCalm()) {
      this.float = still(target);
      this.paint();
      return;
    }
    this.float.speed += deeper ? 0.35 : -0.35;
    this.run();
  }

  /** A press on the letters pushes them under for a moment. Returns whether it hit them. */
  press(x: number, y: number): boolean {
    const { look, float } = this;
    const level = levelNow();
    if (!look || level === null || this.fall || isCalm()) return false;
    const { face } = look;
    const foot = level + float.value * face.capPx;
    if (x < this.left || x > this.left + face.widthPx || y > foot || y < foot - face.capPx)
      return false;
    float.speed += 1.3;
    disturb(x, 90, 30);
    this.run();
    return true;
  }

  /**
   * Its page is gone, with the water at this level. The title stays for a moment, rides on to the next level and goes
   * down there.
   */
  leave(level: number): void {
    const { canvas, look } = this;
    this.stop?.();
    this.stop = null;
    if (!look || this.fall || isCalm()) return;
    // Out of sight, or as good as that under the header.
    if (level + this.draught(look.face) < HEADER_PX) return;
    canvas.className = "wl-away";
    canvas.style.left = `${this.left - BLEED}px`;
    canvas.style.top = `${-this.surface}px`;
    document.body.append(canvas);
    let gone = 0;
    const step = (seconds: number) => {
      gone = Math.min(1, gone + seconds / GONE_S);
      this.float.value += ((seconds * GONE) / GONE_S) * (0.4 + gone * 1.2);
      canvas.style.transform = `translateY(${levelNow() ?? level}px)`;
      canvas.style.opacity = String(1 - gone);
      this.paint();
      if (gone < 1) return true;
      canvas.remove();
      return false;
    };
    step(0);
    everyFrame(step);
  }

  /** Follows the waves. Returns a way to stop. */
  attend(): () => void {
    const quiet = onSurface(() => {
      if (!this.stop) this.paint();
    });
    const letGo = holdTitle({
      paper: this.canvas,
      scale: () => this.scale,
      repaint: () => this.paint(),
      figures: () => (this.look?.marks.length ? BLEED + this.end.value : Infinity),
    });
    return () => {
      quiet();
      letGo();
      this.stop?.();
      this.stop = null;
    };
  }

  private report(): void {
    const face = this.look?.face;
    if (face) reportDraught(this.draught(face));
  }

  /** How far it hangs down under the level, px, with the tails of its letters. */
  private draught(face: TitleFace): number {
    return this.wanted * face.capPx + face.fontPx * 0.24;
  }

  private turnTo(face: TitleFace, before: TitleFace | null): void {
    const way = before
      ? amountIn(face.lines.join(" ")) < amountIn(before.lines.join(" "))
        ? -1
        : 1
      : 1;
    const cells = new Map<string, Rolling>();
    for (const { key, text, rolls, x } of face.cells) {
      const was = before ? this.cells.get(key) : undefined;
      const same = was?.text === text;
      // During a long press there is no time to roll all the way.
      const hurry = was !== undefined && was.turn.value < 0.7;
      cells.set(key, {
        text,
        rolls,
        x: was ? was.x : still(x),
        old: same || !was || hurry ? null : was.text,
        turn: same ? was.turn : still(!before || !rolls ? 1 : hurry ? 0.6 : 0),
        way: same ? was.way : way,
        leaves: false,
      });
    }
    if (before)
      for (const [key, was] of this.cells)
        if (!cells.has(key) && was.rolls && !was.leaves)
          cells.set(key, { ...was, old: was.text, turn: still(0), way, leaves: true });
    this.cells = cells;
    if (!before) this.end = still(face.widthPx);
  }

  /** Moves the pieces of the figure. False once all are in their places. */
  private roll(seconds: number): boolean {
    const face = this.look?.face;
    if (!face) return false;
    let moving = false;
    const places = new Map(face.cells.map((cell) => [cell.key, cell.x]));
    for (const [key, cell] of this.cells) {
      const x = places.get(key) ?? cell.x.value;
      pull(cell.x, x, SPRING.settle, seconds);
      pull(cell.turn, 1, SPRING.settle, seconds);
      if (rests(cell.x, x, 0.2) && rests(cell.turn, 1, 0.004)) {
        cell.x = still(x);
        cell.turn = still(1);
        cell.old = null;
        if (cell.leaves) this.cells.delete(key);
      } else moving = true;
    }
    pull(this.end, face.widthPx, SPRING.settle, seconds);
    if (rests(this.end, face.widthPx, 0.2)) this.end = still(face.widthPx);
    else moving = true;
    return moving;
  }

  private print(): void {
    const { look, sheet } = this;
    if (!look || !sheet) return;
    const reach = look.face.capPx * 1.2;
    const shown: ShownCell[] = [];
    for (const { text, old, x, turn, way, leaves } of this.cells.values()) {
      const come = Math.min(1, Math.max(0, turn.value));
      if (old !== null)
        shown.push({ text: old, x: x.value, off: -way * come * reach, part: 1 - come });
      if (!leaves)
        shown.push({
          text,
          x: x.value,
          off: way * (1 - come) * reach,
          part: old === null ? 1 : come,
        });
    }
    printTitle(sheet, look.face, look.marks, look, this.scale, shown, {
      x: this.end.value,
      level: this.wanted * 100,
    });
  }

  private paint(): void {
    const { look, sheet, left } = this;
    if (!look || !sheet) return;
    paintTitle(this.canvas, sheet, {
      surface: this.surface,
      sunk: this.fall ? null : this.float.value * look.face.capPx,
      scale: this.scale,
      hookPx: look.face.hookPx,
      water: {
        still: !isStirred(),
        at: (x) => surfaceAt(left + x),
        slope: (x) => surfaceSlope(left + x),
      },
    });
    paintFront(this.canvas);
  }

  private run(): void {
    this.stop ??= everyFrame((seconds) => {
      const { float, look } = this;
      if (!look) return false;
      if (this.rolling) {
        this.rolling = this.roll(seconds);
        this.print();
      }
      const sinking = this.fall ? this.falls(seconds) : this.floats(float, look.face, seconds);
      if (!this.fall) this.paint();
      if (sinking || this.rolling) return true;
      this.stop = null;
      return false;
    });
  }

  private falls(seconds: number): boolean {
    const { fall, look, canvas } = this;
    if (!fall || !look) return false;
    fall.speed += GRAVITY * seconds;
    fall.value -= fall.speed * seconds;
    if (fall.value > 0) {
      canvas.style.transform = `translateY(${-fall.value}px)`;
      this.uncover();
      return true;
    }
    canvas.style.transform = "";
    canvas.style.clipPath = "";
    this.fall = null;
    this.float = { value: 0, speed: (fall.speed * BRAKE) / look.face.capPx };
    slap(this.left, look.face.widthPx, SPLASH);
    return true;
  }

  private floats(float: Moving, face: TitleFace, seconds: number): boolean {
    pull(float, this.wanted, SPRING.float, seconds);
    if (rests(float, this.wanted, 0.0008)) {
      this.float = still(this.wanted);
      return false;
    }
    // What goes down pushes the water aside at its two ends.
    if (Math.abs(float.speed) > 0.04) {
      const push = float.speed * 170 * seconds;
      disturb(this.left + 8, push, 26);
      disturb(this.left + face.widthPx, push, 26);
    }
    return true;
  }
}

/** Frames that are looked at together. */
const SAMPLE = 24;
/** A frame is late when it takes this much longer than the display needs. */
const LATE = 1.45;
/** A coarser picture has to make frames shorter by this much, or it was not the picture that took the time. */
const GAIN = 0.85;
const COARSER = 0.72;
const LEAST = 0.36;
/** A finer picture is tried again after this many seconds without late frames, and later each time it was too much. */
const PATIENCE_S = 6;

const median = (values: readonly number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * How fine a picture this computer can draw in time. Late frames alone do not tell: a screen can be slow by nature, or
 * to save power. So a coarser picture is tried, and taken back when it did not help.
 */
export class Pace {
  /** Share of the full detail. */
  detail = 1;
  /** What the display needs for a frame, in seconds. */
  private usual = 1 / 60;
  private frames: number[] = [];
  /** The usual frame before the picture was made coarser, while that is on trial. */
  private before: number | null = null;
  private good = 0;
  private patience = PATIENCE_S;

  frame(seconds: number): void {
    this.frames.push(seconds);
    this.good += seconds;
    if (this.frames.length < SAMPLE) return;
    const now = median(this.frames);
    this.frames = [];
    if (this.before !== null && now > this.before * GAIN) {
      this.detail = Math.min(1, this.detail / COARSER);
      this.usual = now;
      this.good = 0;
    } else if (now > this.usual * LATE) {
      this.good = 0;
      if (this.detail > LEAST) {
        this.detail *= COARSER;
        this.before = now;
        return;
      }
    } else {
      this.usual = Math.max(1 / 60, Math.min(this.usual, now));
      if (this.detail < 1 && this.good > this.patience) {
        this.detail = Math.min(1, this.detail / COARSER);
        this.patience *= 2;
        this.good = 0;
      }
    }
    this.before = null;
  }
}

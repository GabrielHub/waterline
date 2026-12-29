import type { TitleMark } from "./titleArt";

const LABEL_FONT = '600 13px "Mona Sans Variable", system-ui, sans-serif';
/** The labels lie on a soft patch of water, because plants and animals may be behind them. */
const GROUND = { alpha: 0.8, blurPx: 8, heightPx: 15 };
/** Px to the side at which something is painted only for its shadow. */
const ASIDE = 4000;
/** Two labels need this distance, and one needs half of it to the surface, which would cut it in two. */
const LABEL_PX = 15;

export interface MarkPlace {
  /** Right edge of the figure the marks belong to, in px. */
  x: number;
  /** Foot and height of the figure in px. Its foot is 0, its top 100. */
  baseline: number;
  capPx: number;
  /** How deep the figure floats, in the same percent. The water stands there. */
  level: number;
}

/**
 * Heights in px above the foot at which the labels stand. The mark that the water reaches next always has its label,
 * the others where there is room, nearest first.
 */
export function placeLabels(
  marks: readonly TitleMark[],
  { capPx, level }: Pick<MarkPlace, "capPx" | "level">,
): { mark: TitleMark; up: number }[] {
  const water = (capPx * level) / 100;
  const away = ({ at }: TitleMark) => (at > level ? at - level : level - at + 100);
  const placed: { mark: TitleMark; up: number }[] = [];
  for (const mark of [...marks].sort((a, b) => away(a) - away(b))) {
    const own = (capPx * mark.at) / 100;
    const up =
      mark.at > level
        ? Math.max(own, water + LABEL_PX * 0.6)
        : Math.min(own, water - LABEL_PX * 0.6);
    if (placed.every((other) => Math.abs(other.up - up) >= LABEL_PX)) placed.push({ mark, up });
  }
  return placed;
}

/**
 * A measuring staff as tall as the figure, along its side. The surface of the water is read against it. With a `ground`
 * its labels lie on quiet patches of that colour.
 */
export function paintMarks(
  c: CanvasRenderingContext2D,
  marks: readonly TitleMark[],
  place: MarkPlace,
  ground?: { colour: string; scale: number },
): void {
  if (marks.length === 0) return;
  const { x, baseline, capPx } = place;
  const staff = x + 8;
  const labels = placeLabels(marks, place);
  c.save();
  c.font = LABEL_FONT;
  c.letterSpacing = "0px";
  if (ground) {
    const { alpha, blurPx, heightPx } = GROUND;
    c.save();
    c.globalAlpha = alpha;
    c.shadowColor = ground.colour;
    c.shadowBlur = blurPx * ground.scale;
    c.shadowOffsetX = ASIDE * ground.scale;
    for (const { mark, up } of labels)
      c.fillRect(
        staff - ASIDE,
        baseline - up - heightPx / 2,
        24 + c.measureText(mark.label).width,
        heightPx,
      );
    c.restore();
  }
  c.fillRect(staff, baseline - capPx - 0.75, 1.5, capPx + 0.75);
  for (const { at } of marks)
    c.fillRect(staff, baseline - (capPx * at) / 100 - 0.75, at === 100 ? 16 : 10, 1.5);
  for (const { mark, up } of labels) c.fillText(mark.label, staff + 22, baseline - up + 4.5);
  c.restore();
}

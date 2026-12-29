/**
 * What passes in front of the floating title. The title lies over the whole page, wherever its tank stands in the
 * document, so what should be seen before it paints itself a second time, onto the letters and nowhere else.
 */
interface HeldTitle {
  paper: HTMLCanvasElement;
  /** Pixels of the canvas per px of the window. */
  scale: () => number;
  repaint: () => void;
  /** Where its figures end, in px from its left. Nothing passes in front of the marks beside them. */
  figures: () => number;
}

/** Paints in px of the window. */
type Painter = (c: CanvasRenderingContext2D) => void;

interface Front {
  paint: Painter;
  /** A title has taken its place. */
  onTitle: () => void;
}

let title: HeldTitle | null = null;
const fronts = new Set<Front>();

/** For the title: tells the others where it is while it is shown. */
export function holdTitle(held: HeldTitle): () => void {
  title = held;
  for (const { onTitle } of fronts) onTitle();
  return () => {
    if (title === held) title = null;
  };
}

/** For the title, each time it has painted itself on its canvas. */
export function paintFront(paper: HTMLCanvasElement): void {
  const c = paper.getContext("2d");
  if (title?.paper !== paper || !c || fronts.size === 0) return;
  const { left, top, width, height } = paper.getBoundingClientRect();
  const scale = title.scale();
  c.save();
  c.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
  c.beginPath();
  c.rect(left, top, Math.min(width, title.figures()), height);
  c.clip();
  c.globalCompositeOperation = "source-atop";
  for (const { paint } of fronts) paint(c);
  c.restore();
}

/** For what passes in front of the title. */
export function inFrontOfTitle(front: Front): () => void {
  fronts.add(front);
  return () => {
    fronts.delete(front);
    title?.repaint();
  };
}

export const titleBox = (): DOMRect | null => title?.paper.getBoundingClientRect() ?? null;
export const repaintTitle = (): void => title?.repaint();

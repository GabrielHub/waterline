/** Pictures of the page as canvases of exactly the size they are shown at, for scenes that move them. */

export interface Shown {
  /** On the screen, in px. */
  width: number;
  height: number;
  /** Canvas px per px. */
  scale: number;
  /** How much of its light the water between has taken, 0 to 1. */
  shade?: number;
  mirrored?: boolean;
}

export function rasterise(image: HTMLImageElement, shown: Shown): HTMLCanvasElement {
  const { width, height, scale, shade = 0, mirrored = false } = shown;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(width * scale));
  canvas.height = Math.max(2, Math.round(height * scale));
  const c = canvas.getContext("2d");
  if (!c) return canvas;
  c.imageSmoothingQuality = "high";
  c.save();
  if (mirrored) {
    c.translate(canvas.width, 0);
    c.scale(-1, 1);
  }
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  c.restore();
  if (shade > 0) {
    c.globalCompositeOperation = "source-atop";
    c.fillStyle = `rgb(5 48 56 / ${shade})`;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/** Two pictures as one: the first with its foot at `rise` px over the foot of the second, both in the middle. */
export function together(
  above: HTMLCanvasElement,
  below: HTMLCanvasElement,
  rise: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(above.width, below.width);
  canvas.height = Math.max(above.height + Math.round(rise), below.height);
  const c = canvas.getContext("2d");
  if (!c) return canvas;
  c.drawImage(below, Math.round((canvas.width - below.width) / 2), canvas.height - below.height);
  c.drawImage(
    above,
    Math.round((canvas.width - above.width) / 2),
    canvas.height - above.height - Math.round(rise),
  );
  return canvas;
}

/** Whether a picture shows anything at all. An empty one must never take the place of the one on the page. */
export function hasInk(picture: HTMLCanvasElement): boolean {
  const small = document.createElement("canvas");
  small.width = small.height = 24;
  const c = small.getContext("2d");
  c?.drawImage(picture, 0, 0, 24, 24);
  return c?.getImageData(0, 0, 24, 24).data.some((value, i) => i % 4 === 3 && value > 0) ?? false;
}

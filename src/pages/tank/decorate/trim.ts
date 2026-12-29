/** Longest side of the copy that is looked through, px. */
const LOOK = 128;
/** Alpha below this is not seen. */
const SEEN = 20;

/** The part of a picture that holds something, as an SVG view box in the picture's own pixels. */
export function filledPart(image: HTMLImageElement): string {
  const { naturalWidth: width, naturalHeight: height } = image;
  const whole = `0 0 ${width} ${height}`;
  const zoom = LOOK / Math.max(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * zoom));
  canvas.height = Math.max(1, Math.round(height * zoom));
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return whole;
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  let [left, top, right, bottom] = [canvas.width, canvas.height, 0, 0];
  for (let y = 0; y < canvas.height; y++)
    for (let x = 0; x < canvas.width; x++) {
      if (data[(y * canvas.width + x) * 4 + 3] < SEEN) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  if (right <= left || bottom <= top) return whole;
  return [left, top, right - left, bottom - top].map((v) => (v / zoom).toFixed(1)).join(" ");
}

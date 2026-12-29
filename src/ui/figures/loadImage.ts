import { arriving } from "../../data/settled";

const images = new Map<string, Promise<HTMLImageElement>>();

/** A picture for a canvas, decoded, once for everybody. One that fails is asked for again by whoever needs it next. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  const known = images.get(url);
  if (known) return known;
  const image = new Image();
  image.src = url;
  const loading = arriving(image.decode().then(() => image));
  images.set(url, loading);
  loading.catch(() => images.delete(url));
  return loading;
}

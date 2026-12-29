import { useEffect, useRef, useState } from "react";
import { isCalm } from "../motion";
import { engravedAspect } from "./engraved";
import type { Sitter } from "./engraved";
import { engrave, printed } from "./engraving/press";

interface EngravingProps {
  sitter: Sitter;
  alt: string;
  className?: string;
}

const NATURAL = 720;
/** More pixels than this for one point of the page cannot be told apart in fine lines. */
const SHARPEST = 2.5;
const NEAR = "300px";

/** Nothing yet, in the shape of what is to come, so that the page stands still when it arrives. */
const blank = (height: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${NATURAL}" height="${height}"/>`)}`;

/**
 * The hand-tinted engraving of an animal or a plant without a picture of its own. It takes its size from CSS like
 * any <img>, and is printed as large as it is shown.
 */
export function Engraving({ sitter, alt, className }: EngravingProps) {
  const image = useRef<HTMLImageElement>(null);
  const aspect = engravedAspect(sitter);
  const height = Math.round(NATURAL / aspect);
  const [src, setSrc] = useState(() => printed(sitter));

  useEffect(() => {
    const img = image.current;
    if (!img) return;
    let near = false;
    let seen = false;
    let empty = !printed(sitter);
    let asked = 0;
    let gone = false;
    let later = 0;
    const show = (url: string) => {
      if (gone) return;
      setSrc(url);
      if (empty && near && !isCalm())
        img.animate({ opacity: [0, 1] }, { duration: 260, easing: "ease-out" });
      empty = false;
    };
    const order = () => {
      const { clientWidth, clientHeight } = img;
      const shown = Math.min(clientWidth, clientHeight * aspect);
      const width = shown * Math.min(SHARPEST, window.devicePixelRatio || 1);
      if (width < 1) return;
      // A little larger or much smaller is not worth a new print.
      if (seen === near && width <= asked * 1.08 && width > asked * 0.4) return;
      seen = near;
      asked = Math.max(width, 1);
      engrave(sitter, width, near).then(show, () => {});
    };
    const sizes = new ResizeObserver(() => {
      window.clearTimeout(later);
      // The first size counts at once, the steps of an animation do not.
      later = window.setTimeout(order, asked ? 160 : 0);
    });
    const view = new IntersectionObserver(
      ([entry]) => {
        near = entry.isIntersecting;
        if (near || !asked) order();
      },
      { rootMargin: NEAR },
    );
    sizes.observe(img);
    view.observe(img);
    return () => {
      gone = true;
      window.clearTimeout(later);
      sizes.disconnect();
      view.disconnect();
    };
  }, [sitter, aspect]);

  return (
    <img
      ref={image}
      src={src ?? blank(height)}
      alt={alt}
      width={NATURAL}
      height={height}
      decoding="async"
      className={className}
    />
  );
}

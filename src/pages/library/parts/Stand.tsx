import { useMemo } from "react";
import { useDesign } from "../../../domain/store";
import { useAssetIndex } from "../../../ui";
import { random } from "../../../ui/figures/shapes";
import { grainAt, tonesOf } from "../lib/sinking";

/* What a thing in a list stands on or hangs from, instead of a whole tank bottom under every row. */

/** Height of the heap in the middle, and how far it reaches under the foot, px. */
const HEAP = 7;
const UNDER = 5;
/** Grains for each px of its width. */
const DENSE = 0.62;

/** The grains of one heap as one path for each tone. */
function heapPaths(width: number, tones: number): string[] {
  const chance = random(Math.round(width));
  const paths = Array.from({ length: tones }, () => "");
  for (let i = 0; i < width * DENSE; i++) {
    const across = chance() * 2 - 1;
    const high = (HEAP + UNDER) * (1 - across * across) ** 0.7;
    const { x, y, size, tone } = grainAt((width * (across + 1)) / 2, -chance() * high, chance);
    paths[tone] +=
      `M${(x - size).toFixed(1)} ${(y - size).toFixed(1)}a${size.toFixed(1)} ${size.toFixed(1)} 0 1 0 ${(size * 2).toFixed(1)} 0a${size.toFixed(1)} ${size.toFixed(1)} 0 1 0 ${(-size * 2).toFixed(1)} 0`;
  }
  return paths;
}

/** A handful of your substrate around the foot of a plant or under a stone. Goes into an element that is `relative`. */
export function Handful({ width }: { width: number }) {
  const { asset } = useDesign().scene.substrate;
  const colour = useAssetIndex("materials").get(asset)?.swatch;
  const wide = Math.round(width);
  const drawn = useMemo(() => {
    const tones = colour ? tonesOf(colour) : [];
    return heapPaths(wide, tones.length).map((d, i) => ({ d, fill: tones[i] }));
  }, [colour, wide]);
  return (
    <svg
      width={wide}
      height={UNDER}
      className="pointer-events-none absolute bottom-[-5px] left-1/2 -translate-x-1/2 overflow-visible"
      aria-hidden
    >
      <g transform={`translate(0 ${UNDER})`}>
        {drawn.map(({ d, fill }) => (
          <path key={fill} d={d} fill={fill} />
        ))}
      </g>
    </svg>
  );
}

/** A short piece of the surface behind the leaves of a floating plant. `top` is where it lies in the picture, in px. */
export function Afloat({ width, top }: { width: number; top: number }) {
  const wide = Math.round(width * 1.24);
  const wave = Array.from({ length: Math.ceil(wide / 28) }, () => "q7 -4 14 0t14 0").join("");
  return (
    <svg
      width={wide}
      height={12}
      className="pointer-events-none absolute left-1/2 z-[-1] -translate-x-1/2 overflow-hidden mask-x-from-70%"
      style={{ top: top - 6 }}
      aria-hidden
    >
      <path d={`M0 6${wave}`} className="fill-none stroke-ink" strokeWidth={1.75} />
    </svg>
  );
}

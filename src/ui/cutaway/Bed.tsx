import { useId, useMemo } from "react";
import { soilDepth } from "../../domain/substrate";
import type { SceneSpec } from "../../domain/types";
import { useAssetIndex } from "../figures/assetIndex";
import { random, xy } from "../figures/shapes";
import { bedHeight } from "./layout";

interface BedProps {
  substrate: SceneSpec["substrate"];
  lengthCm: number;
  /** Average grain size in mm. */
  grainMm: number;
}

/** Used until the materials index has loaded. */
const FALLBACK = "#8d7b62";
const COLUMNS = 40;
const ROWS = 8;
const TILE = 6;

function useBedColour(asset: string): string {
  return useAssetIndex("materials").get(asset)?.swatch ?? FALLBACK;
}

const line = (heights: readonly number[], lengthCm: number) =>
  heights.map((h, i) => `${i ? "L" : "M"}${xy((i / COLUMNS) * lengthCm, -h)}`).join("");

const dot = (x: number, y: number, r: number) => {
  const width = xy(r * 2, 0);
  return `M${xy(x - r, y)}a${xy(r, r)} 0 1 0 ${width}a${xy(r, r)} 0 1 0 ${xy(-r * 2, 0)}`;
};

/** One tile of loose grains in light and dark, to lay over the colour of the bed. All of a tone are one shape: many drawings stand on one shelf. */
function Grains({ id, grainMm }: { id: string; grainMm: number }) {
  const [light, dark] = useMemo(() => {
    const next = random(11);
    // True grain size, held to a range that neither vanishes nor turns into cobbles.
    const r = Math.min(0.32, Math.max(0.09, grainMm / 20));
    const tones = ["", ""];
    for (let n = Math.min(260, Math.round((TILE * TILE * 0.2) / (r * r))); n > 0; n--) {
      const grain = dot(next() * TILE, next() * TILE, r * (0.6 + next() * 0.6));
      tones[next() > 0.52 ? 0 : 1] += grain;
    }
    return tones;
  }, [grainMm]);
  return (
    <pattern id={id} width={TILE} height={TILE} patternUnits="userSpaceOnUse">
      <path d={light} fill="#fff" opacity={0.13} />
      <path d={dark} fill="#000" opacity={0.2} />
    </pattern>
  );
}

/** The bed rising towards the back of the tank, paler with distance. Drawn behind the plants. */
export function BedSlope({ substrate, lengthCm, grainMm }: BedProps) {
  const id = useId();
  const colour = useBedColour(substrate.asset);
  const ridge = Array.from({ length: COLUMNS + 1 }, (_, i) =>
    Math.max(
      ...Array.from({ length: ROWS }, (__, row) => bedHeight(substrate, i / COLUMNS, row / ROWS)),
    ),
  );
  const slope = `${line(ridge, lengthCm)}L${lengthCm} 0L0 0Z`;
  const mix = (share: number) => `color-mix(in oklab, ${colour} ${share}%, var(--water))`;
  return (
    <g>
      <linearGradient
        id={`${id}-far`}
        gradientUnits="userSpaceOnUse"
        x1={0}
        x2={0}
        y1={-Math.max(...ridge)}
        y2={-Math.min(...ridge, substrate.frontCm)}
      >
        <stop offset="0" style={{ stopColor: mix(34) }} />
        <stop offset="1" style={{ stopColor: mix(74) }} />
      </linearGradient>
      <Grains id={id} grainMm={grainMm} />
      <path d={slope} fill={`url(#${id}-far)`} />
      <path d={slope} fill={`url(#${id})`} opacity={0.45} />
    </g>
  );
}

/** The cut face against the front glass, grain by grain. Drawn in front of the plants' feet. */
export function BedFace({ substrate, lengthCm, grainMm, dirted }: BedProps & { dirted: boolean }) {
  const id = useId();
  const colour = useBedColour(substrate.asset);
  const heights = Array.from({ length: COLUMNS + 1 }, (_, i) =>
    bedHeight(substrate, i / COLUMNS, 1),
  );
  const edge = line(heights, lengthCm);
  const soil = useBedColour("aqua-soil");
  const face = `${edge}L${lengthCm} 0L0 0Z`;
  return (
    <g>
      <Grains id={id} grainMm={grainMm} />
      <path d={face} fill={colour} />
      {dirted && (
        <path d={`${line(heights.map(soilDepth), lengthCm)}L${lengthCm} 0L0 0Z`} fill={soil} />
      )}
      <path d={face} fill={`url(#${id})`} />
      <path d={edge} fill="none" stroke="#fff" strokeOpacity={0.22} strokeWidth={0.18} />
    </g>
  );
}

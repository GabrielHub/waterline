import type { TankDesign } from "../../domain/types";
import { DIRT_ID } from "../../domain/substrate";
import { BedFace, BedSlope } from "./Bed";
import { Scenery } from "./Scenery";

/** A small still section of a tank without animals, scale or controls, for comparing layouts. Decorative. */
export function TankSketch({ design, className }: { design: TankDesign; className?: string }) {
  const { lengthCm, heightCm, waterGapCm } = design.tank;
  const { substrate } = design.scene;
  const water = heightCm - waterGapCm;
  return (
    <svg
      viewBox={`0 ${-heightCm} ${lengthCm} ${heightCm}`}
      className={className}
      aria-hidden
      preserveAspectRatio="xMidYMax meet"
    >
      <rect y={-water} width={lengthCm} height={water} fill="var(--water)" />
      <BedSlope substrate={substrate} lengthCm={lengthCm} grainMm={2} />
      <Scenery design={design} />
      <BedFace
        substrate={substrate}
        lengthCm={lengthCm}
        grainMm={2}
        dirted={design.substrateId === DIRT_ID}
      />
      <path
        d={`M0 ${-heightCm}V0H${lengthCm}V${-heightCm}M0 ${-water}H${lengthCm}`}
        fill="none"
        stroke="var(--ink)"
        strokeOpacity={0.5}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

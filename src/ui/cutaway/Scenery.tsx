import { memo, useId } from "react";
import type { TankDesign } from "../../domain/types";
import { thingsOf } from "./things";
import { useThingIndex } from "./useThingIndex";

/** What stands in the tank, as a still picture. The large tank drawing has a moving one: ShoalCanvas. */
export const Scenery = memo(function Scenery({
  design,
}: {
  design: Pick<TankDesign, "scene" | "tank">;
}) {
  const clip = useId();
  const { lengthCm, heightCm } = design.tank;
  return (
    <g clipPath={`url(#${clip})`}>
      <clipPath id={clip}>
        <rect y={-heightCm} width={lengthCm} height={heightCm} />
      </clipPath>
      {thingsOf(design, useThingIndex()).map((thing) => (
        <image
          key={thing.id}
          href={thing.url}
          transform={`translate(${thing.x} ${-thing.y}) rotate(${(thing.lean * 180) / Math.PI}) scale(${thing.mirrored ? -1 : 1} 1)`}
          x={-thing.width * thing.root}
          y={-thing.height}
          width={thing.width}
          height={thing.height}
          preserveAspectRatio="none"
          style={{
            filter: `brightness(${0.62 + thing.near * 0.36})`,
            clipPath: thing.cut
              ? `polygon(${thing.cut.map(([u, v]) => `${u * 100}% ${v * 100}%`).join()})`
              : undefined,
          }}
        />
      ))}
    </g>
  );
});

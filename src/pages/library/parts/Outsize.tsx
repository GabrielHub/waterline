import { library } from "../../../copy/library";
import type { Species } from "../../../data";
import { usePrefs } from "../../../domain/store";
import type { TankSpec } from "../../../domain/types";
import { fmtLength } from "../../../domain/units";
import { SpeciesFigure } from "../../../ui";
import { displayName } from "../lib/text";
import { Extent } from "./Measures";

/** An animal longer than the tank, whole, with the tank under it at the same scale. */
export function Outsize({ species, tank }: { species: Species; tank: TankSpec }) {
  const prefs = usePrefs();
  const animal = fmtLength(species.sizeCm, prefs);
  const glass = fmtLength(tank.lengthCm, prefs);
  return (
    <figure className="mt-5">
      <div
        role="img"
        aria-label={library.yours.outsizeLabel(displayName(species.name), animal, glass)}
      >
        <SpeciesFigure species={species} decorative className="w-full" />
        <Extent>{animal}</Extent>
        <div className="mt-4" style={{ width: `${(tank.lengthCm / species.sizeCm) * 100}%` }}>
          <div
            className="border-2 border-t-0 border-rim bg-water"
            style={{ aspectRatio: `${tank.lengthCm} / ${tank.heightCm}` }}
          />
          <Extent>{glass}</Extent>
        </div>
      </div>
      <figcaption className="mt-3 text-xs text-silt">{library.yours.outsize}</figcaption>
    </figure>
  );
}

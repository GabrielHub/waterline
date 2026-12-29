import { common } from "../../copy/common";
import { tank as copy } from "../../copy/tank";
import type { Kb } from "../../data";
import { countName, listNames, titleName } from "../../domain/names";
import type { Preferences, TankDesign } from "../../domain/types";
import { fmtLength } from "../../domain/units";
import { plantOf } from "./decorate/planOffer";

export const DESCRIBED = "tank-described";

/** What there is to see, for people who do not see it. The drawing of the tank on other pages begins the same way. */
export function describe(design: TankDesign, kb: Kb | null, prefs: Preferences): string {
  const { tank, scene } = design;
  const { frontCm, backCm } = scene.substrate;
  const long = (cm: number) => fmtLength(cm, prefs);
  const animals = design.livestock.flatMap(({ speciesId, count }) => {
    const species = count > 0 && kb?.speciesById.get(speciesId);
    return species ? [countName(species, count)] : [];
  });
  const plants = new Set(
    scene.items.flatMap((item) => {
      const plant = item.kind === "plant" && kb && plantOf(item, design, undefined, kb);
      return plant ? [titleName(plant.name)] : [];
    }),
  );
  const pieces = scene.items.filter(({ kind }) => kind === "hardscape" || kind === "decor").length;
  return [
    common.cutaway.size(long(tank.lengthCm), long(tank.widthCm), long(tank.heightCm)),
    frontCm + backCm > 0 ? copy.scene.substrate(long(frontCm), long(backCm)) : common.cutaway.bare,
    animals.length ? copy.scene.animals(listNames(animals, animals.length)) : copy.scene.noAnimals,
    plants.size > 0 && copy.scene.plants(listNames([...plants], plants.size)),
    pieces > 0 && copy.scene.pieces(pieces),
  ]
    .filter(Boolean)
    .join(" ");
}

import { defaultDesign } from "./defaults";
import type { EquipmentSpec, TankDesign, TankSpec, WaterSpec } from "./types";

type Overrides = Partial<Omit<TankDesign, "tank" | "water" | "equipment">> & {
  tank?: Partial<TankSpec>;
  water?: Partial<WaterSpec>;
  equipment?: Partial<EquipmentSpec>;
};

/** A plain, running, unplanted tank with a standard filter, for tests that change one thing at a time. */
export function fixtureTank({ tank, water, equipment, ...rest }: Overrides = {}): TankDesign {
  const base = defaultDesign();
  return {
    ...base,
    livestock: [],
    plants: [],
    plantLevel: "none",
    substrateId: "pool-filter-sand",
    ...rest,
    tank: { ...base.tank, lid: true, waterGapCm: 2.5, ...tank },
    water: { ...base.water, tempC: 25, ph: 7, gh: 8, kh: 4, source: "measured", ...water },
    equipment: { ...base.equipment, filterStrength: "standard", airStone: true, ...equipment },
    scene: {
      ...base.scene,
      items: [],
      substrate: { asset: "sand", frontCm: 3, backCm: 5, sculpt: [] },
      ...rest.scene,
    },
  };
}

import { withAdditions } from "../domain/compatibility";
import { newId } from "../domain/defaults";
import type { TankDesign } from "../domain/types";
import { withTest } from "../domain/water";
import type { DesignChange } from "./types";

const take = <T extends { count: number }>(
  rows: readonly T[],
  is: (row: T) => boolean,
  n: number,
) =>
  rows.flatMap((row) => {
    if (!is(row)) return [row];
    const count = row.count - n;
    return count > 0 ? [{ ...row, count }] : [];
  });

/** The patch that makes a proposed change. Pass it to `update` in the store. */
export function applyAction(design: TankDesign, change: DesignChange): Partial<TankDesign> {
  switch (change.type) {
    case "add-species": {
      const { speciesId, count, variety } = change;
      const addition = { speciesId, count, ...(variety ? { variety } : {}) };
      return { livestock: withAdditions(design, [addition]).livestock };
    }
    case "remove-species":
      return {
        livestock: take(design.livestock, (l) => l.speciesId === change.speciesId, change.count),
      };
    case "swap-species": {
      const livestock = design.livestock.filter((l) => l.speciesId !== change.from);
      const addition = { speciesId: change.to, count: change.count };
      return { livestock: withAdditions({ ...design, livestock }, [addition]).livestock };
    }
    case "add-plant":
      return {
        plants: withAdditions(design, [{ plantId: change.plantId, count: change.count }]).plants,
      };
    case "remove-plant":
      return { plants: take(design.plants, (p) => p.plantId === change.plantId, change.count) };
    case "set-temperature":
      return { water: { ...design.water, tempC: change.tempC } };
    case "set-substrate": {
      const { scene } = design;
      return {
        substrateId: change.materialId,
        scene: { ...scene, substrate: { ...scene.substrate, asset: change.asset } },
      };
    }
    case "set-equipment":
      return { equipment: { ...design.equipment, ...change.patch } };
    case "set-lid":
      return { tank: { ...design.tank, lid: change.lid } };
    case "set-tap-nitrate":
      return { water: { ...design.water, tapNitrate: change.ppm } };
    case "record-test":
      return withTest(design, { id: newId(), at: new Date().toISOString(), ...change.test });
  }
}

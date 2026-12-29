import type { Livestock, TankDesign } from "../../domain/types";
import { measuredWater, withoutTest } from "../../domain/water";

const byId = <T extends { count: number }>(
  rows: readonly T[],
  idOf: (row: T) => string,
): string[] =>
  rows
    .filter((row) => row.count > 0)
    .map((row) => `${idOf(row)} ${row.count}`)
    .sort();

/** The water itself and which values were measured, without what the plan keeps for when a test is deleted. */
const waterOf = (design: TankDesign): unknown => {
  const { beforeTests: _before, source: _source, measured: _measured, ...water } = design.water;
  return [water, measuredWater(design)];
};

/** The parts of a design an answer depends on. Moving a rock in the 3D view does not make an answer old. */
const fingerprint = (design: TankDesign): string =>
  JSON.stringify([
    design.status,
    design.tank,
    waterOf(design),
    design.substrateId,
    design.equipment,
    design.plantLevel,
    byId(design.livestock, (row) => row.speciesId),
    byId(design.plants, (row) => row.plantId),
  ]);

/** Everything an answer can change, besides the look of the substrate in the 3D view. */
const CHANGEABLE = [
  "livestock",
  "plants",
  "water",
  "tank",
  "equipment",
  "substrateId",
  "tests",
] as const satisfies readonly (keyof TankDesign)[];

type Part = Partial<Pick<TankDesign, (typeof CHANGEABLE)[number]>> & { floor?: string };

/** What an applied change did, small enough to keep with the answer so it can be undone after a reload. */
export interface Undo {
  before: Part;
  after: Part;
}

export function undoOf(before: TankDesign, after: TankDesign): Undo {
  const keys = CHANGEABLE.filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );
  const floors = [before, after].map((design) => design.scene.substrate.asset);
  const part = (design: TankDesign, floor: string): Part => ({
    ...Object.fromEntries(keys.map((key) => [key, design[key]])),
    ...(floors[0] === floors[1] ? {} : { floor }),
  });
  return { before: part(before, floors[0]), after: part(after, floors[1]) };
}

/** Takes the difference between two lists back out of a third one, leaving every other edit alone. */
function revertCounts<T extends { count: number }>(
  now: readonly T[],
  before: readonly T[],
  after: readonly T[],
  idOf: (row: T) => string,
): T[] {
  const find = (rows: readonly T[], id: string) => rows.find((row) => idOf(row) === id);
  const ids = [...new Set([...now, ...before].map(idOf))];
  return ids.flatMap((id) => {
    const current = find(now, id);
    const old = find(before, id);
    const added = (find(after, id)?.count ?? 0) - (old?.count ?? 0);
    if (added === 0) return current ?? [];
    const row = current ?? old;
    const count = (current?.count ?? 0) - added;
    return row && count > 0 ? { ...row, count } : [];
  });
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Puts back the values inside a part that the change touched, and leaves the others as they are now. */
function revertValues<T extends object>(now: T, before: T, after: T): T {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(now)])] as (keyof T)[];
  return Object.fromEntries(
    keys.flatMap((key) => {
      const value = (same(before[key], after[key]) ? now : before)[key];
      return value === undefined ? [] : [[key, value]];
    }),
  ) as T;
}

/**
 * The patch that undoes one change on the tank as it is now. Counts are taken back by difference, so fish
 * added or removed since then stay as they are. Water that came with a test goes back to the newest test that is
 * left. Anything else goes back to its old value, one value at a time.
 */
export function undoPatch(now: TankDesign, { before, after }: Undo): Partial<TankDesign> {
  const { floor, livestock, plants, tests, water, tank, equipment, ...rest } = before;
  const patch: Partial<TankDesign> = rest;
  if (tank && after.tank) patch.tank = revertValues(now.tank, tank, after.tank);
  if (equipment && after.equipment)
    patch.equipment = revertValues(now.equipment, equipment, after.equipment);
  if (livestock)
    patch.livestock = revertCounts(
      now.livestock,
      livestock,
      after.livestock ?? [],
      (row) => row.speciesId,
    );
  if (plants)
    patch.plants = revertCounts(now.plants, plants, after.plants ?? [], (row) => row.plantId);
  if (tests) {
    const known = new Set(tests.map((test) => test.id));
    let left: Pick<TankDesign, "water" | "tests"> = now;
    for (const { id } of after.tests ?? [])
      if (!known.has(id)) left = { ...left, ...withoutTest(left, id) };
    patch.tests = left.tests;
    if (water) patch.water = same(now.water, after.water) ? water : left.water;
  } else if (water && after.water) patch.water = revertValues(now.water, water, after.water);
  if (floor) patch.scene = { ...now.scene, substrate: { ...now.scene.substrate, asset: floor } };
  return patch;
}

/** True when the tank differs from the one an answer was about, apart from changes made from that answer. */
export function hasMovedOn(now: TankDesign, then: TankDesign, applied: readonly Undo[]): boolean {
  const without = applied.reduceRight<TankDesign>(
    (d, undo) => ({ ...d, ...undoPatch(d, undo) }),
    now,
  );
  return fingerprint(without) !== fingerprint(then);
}

/** True when the drawing itself would look different. */
export const looksDifferent = (a: TankDesign, b: TankDesign): boolean =>
  (["livestock", "tank", "substrateId"] as const).some(
    (key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]),
  );

/** Splits a change into the tank to draw and the animals to outline as not added yet. */
export function previewOf(
  before: TankDesign,
  after: TankDesign,
): { design: TankDesign; added: Livestock[] } {
  const had = (id: string): number =>
    before.livestock.find((row) => row.speciesId === id)?.count ?? 0;
  const part = (count: (row: Livestock) => number): Livestock[] =>
    after.livestock.map((row) => ({ ...row, count: count(row) })).filter((row) => row.count > 0);
  return {
    design: { ...after, livestock: part((row) => Math.min(row.count, had(row.speciesId))) },
    added: part((row) => row.count - had(row.speciesId)),
  };
}

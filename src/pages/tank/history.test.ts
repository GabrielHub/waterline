import { describe, expect, test } from "vite-plus/test";
import { defaultDesign } from "../../domain/defaults";
import type { PlacedItem } from "../../domain/types";
import { resizeTank } from "../stock/logic/tankSize";
import { amend, emptyHistory, record, stepBack, stepForward } from "./history";
import type { Snapshot, Step } from "./history";

const design = defaultDesign();
const { scene, tank } = design;
const at = (tannins: number): Snapshot => ({ tank, scene: { ...scene, tannins } });
const tint = (from: number, to: number): Step => ({ before: at(from), after: at(to) });
const only = (before: Snapshot, after: Snapshot) =>
  record(emptyHistory, { before, after }, null, 0);

const rock: PlacedItem = {
  id: "rock",
  kind: "hardscape",
  asset: "seiryu-a",
  x: 0.2,
  y: 0,
  z: 0.1,
  rotY: 0,
  tiltX: 0,
  tiltZ: 0,
  scale: 1,
  seed: 1,
};
const plant: PlacedItem = { ...rock, id: "plant", kind: "plant", asset: "anubias" };
const holding = (...items: PlacedItem[]): Snapshot => ({ tank, scene: { ...scene, items } });
const ids = (state: Snapshot | undefined) => state?.scene.items.map(({ id }) => id);

describe("decorate history", () => {
  test("goes back and forward through separate changes", () => {
    let history = record(emptyHistory, tint(0, 0.1), null, 0);
    history = record(history, tint(0.1, 0.2), null, 10);
    const back = stepBack(history, at(0.2));
    expect(back?.[0].scene.tannins).toBe(0.1);
    const again = back && stepBack(back[1], back[0]);
    expect(again?.[0]).toEqual(at(0));
    const forward = again && stepForward(again[1], again[0]);
    expect(forward?.[0].scene.tannins).toBe(0.1);
    const end = forward && stepForward(forward[1], forward[0]);
    expect(end?.[0]).toEqual(at(0.2));
  });

  test("joins one drag of a slider into one step, but not two drags", () => {
    let history = record(emptyHistory, tint(0, 0.1), "tint", 0);
    history = record(history, tint(0.1, 0.2), "tint", 100);
    history = record(history, tint(0.2, 0.3), "tint", 700);
    expect(history.past).toEqual([tint(0, 0.3)]);
    history = record(history, tint(0.3, 0.4), "tint", 5000);
    expect(history.past).toHaveLength(2);
    history = record(history, tint(0.4, 0.5), "lamp", 5100);
    expect(history.past).toHaveLength(3);
  });

  test("a new change drops what was undone", () => {
    const back = stepBack(record(emptyHistory, tint(0, 0.5), null, 0), at(0.5));
    const next = back && record(back[1], tint(0, 0.2), null, 20);
    expect(next?.future).toHaveLength(0);
  });

  test("has nothing to undo at the start", () => {
    expect(stepBack(emptyHistory, at(0))).toBeNull();
    expect(stepForward(emptyHistory, at(0))).toBeNull();
  });
});

describe("a tank that was changed elsewhere as well", () => {
  test("keeps the lid that was added since, and a value that was changed again", () => {
    const plain: Snapshot = { scene, tank: { ...tank, lid: false } };
    const black: Snapshot = { ...plain, tank: { ...plain.tank, frame: "black" } };
    const history = only(plain, black);
    const lid = { ...black, tank: { ...black.tank, lid: true } };
    const back = stepBack(history, lid);
    expect(back?.[0].tank).toEqual({ ...plain.tank, lid: true });
    expect(back && stepForward(back[1], back[0])?.[0]).toEqual(lid);

    const brass: Snapshot = { ...black, tank: { ...black.tank, frame: "brass" } };
    expect(stepBack(history, brass)?.[0]).toEqual(brass);
  });

  test("keeps pieces that were added or removed since", () => {
    const history = only(holding(), holding(rock));
    expect(ids(stepBack(history, holding(rock, plant))?.[0])).toEqual(["plant"]);
    const turned = only(holding(rock, plant), holding({ ...rock, rotY: 1 }, plant));
    expect(ids(stepBack(turned, holding(plant))?.[0])).toEqual(["plant"]);
  });

  test("keeps a new tank size and puts pieces back where they belong in it", () => {
    const before = holding(rock);
    for (const after of [holding(), holding({ ...rock, x: -0.1, z: 0 })]) {
      const small = { lengthCm: 41, widthCm: 23, heightCm: 26 };
      const half = resizeTank({ ...design, ...after }, { ...small, lengthCm: 77 });
      const now = resizeTank({ ...design, ...half }, small);
      const back = stepBack(only(before, after), now)?.[0];
      expect(back?.tank).toEqual(now.tank);
      const [item] = back?.scene.items ?? [];
      expect(item.x).toBeCloseTo((rock.x * 41) / tank.lengthCm);
      expect(item.z).toBeCloseTo((rock.z * 23) / tank.widthCm);
    }
  });

  test("what the plan changed in the tank for a piece goes back with the piece", () => {
    const placed = holding(rock);
    const lid: Snapshot = { ...placed, tank: { ...tank, lid: !tank.lid } };
    const tinted: Snapshot = { ...lid, scene: { ...lid.scene, tannins: 0.7 } };
    const history = amend(only(holding(), placed), { before: lid, after: tinted });
    expect(stepBack(history, tinted)?.[0]).toEqual({ ...holding(), tank: lid.tank });
  });
});

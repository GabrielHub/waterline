import { describe, expect, it } from "vite-plus/test";
import { defaultDesign } from "../../domain/defaults";
import type { PlacedItem } from "../../domain/types";
import type { AssetEntry } from "../figures/assetIndex";
import { bedHeight } from "./layout";
import { overRimCm, thingsOf } from "./things";
import type { ThingIndex } from "./things";

const listed = (...entries: AssetEntry[]) => new Map(entries.map((e) => [e.id, e]));
const index: ThingIndex = {
  plants: listed(
    { id: "java-moss", kind: "moss", height: 0.03, aspect: 3.3, foot: [0, 1] },
    { id: "hairgrass", kind: "carpet", height: 0.05, aspect: 2, foot: [0, 1] },
    { id: "vallisneria", kind: "background", height: 0.4, aspect: 1.7, foot: [0, 0.2] },
  ),
  hardscape: listed({
    id: "boulder",
    category: "stone",
    size: [0.3, 0.2, 0.2],
    aspect: 1.5,
    crest: Array.from({ length: 21 }, (_, i) => Math.sqrt(1 - ((i - 10) / 10) ** 2)),
  }),
  decor: listed({
    id: "betta-log",
    size: [0.15, 0.06, 0.07],
    aspect: 2,
    crest: Array.from({ length: 21 }, () => 1),
    mount: { type: "surface", waterY: 0.05 },
  }),
  equipment: listed(
    {
      id: "hob-filter",
      size: [0.22, 0.32, 0.18],
      mount: { type: "rim-hang", rimY: 0.278, anchor: [0, 0.2, 0.036] },
    },
    { id: "led-bar-slim", size: [0.9, 0.1, 0.1], mount: { type: "rim-rest", rimY: 0.0135 } },
    {
      id: "sponge-filter",
      size: [0.1, 0.3, 0.1],
      mount: { type: "substrate", wallZ: -0.085 },
    },
    {
      id: "matten-filter-panel",
      size: [0.43, 0.4, 0.13],
      mount: { type: "substrate", wallZ: -0.09 },
    },
  ),
};
const { tank, scene } = defaultDesign();
const [any] = scene.items;
const item = (kind: PlacedItem["kind"], asset: string, place: Partial<PlacedItem> = {}) => ({
  ...any,
  ...{ id: asset, kind, asset, x: 0, y: 0, z: 0, rotY: 0, tiltZ: 0, scale: 1 },
  ...place,
});
const all = (...items: PlacedItem[]) => thingsOf({ tank, scene: { ...scene, items } }, index);
const bed = (v: number) => bedHeight(scene.substrate, 0.5, v);

describe("equipment", () => {
  it("hangs a filter on the rim of the back glass, whole and mostly below it", () => {
    const hob = item("equipment", "hob-filter", { x: 0.41 });
    const [filter] = all(hob);
    const over = filter.y + filter.height - tank.heightCm;
    expect(over).toBeGreaterThan(3);
    expect(over).toBeLessThanOrEqual(overRimCm([hob]) + 0.01);
    expect(filter).toMatchObject({ cut: null, near: 0 });
    // Not past the glass at the side.
    expect(filter.x + filter.width / 2).toBeLessThan(tank.lengthCm + 0.5);
  });

  it("stands a sponge filter on the bed, with its hose up to the rim, and leaves out the lamp", () => {
    const [sponge] = all(item("equipment", "sponge-filter"));
    expect(sponge.near).toBe(0.5);
    expect(sponge.shade?.y).toBeCloseTo(bed(0.5));
    expect(sponge.cord?.top).toBeGreaterThan(tank.heightCm);
    expect(all(item("equipment", "led-bar-slim"))).toEqual([]);
    expect(overRimCm([item("equipment", "sponge-filter")])).toBe(0);
  });

  it("shows a mat at the end of the tank from its narrow side", () => {
    const [mat] = all(item("equipment", "matten-filter-panel", { x: -0.41, rotY: Math.PI / 2 }));
    expect(mat.width).toBeLessThan(15);
    expect(mat.x - mat.width / 2).toBeGreaterThan(0);
    expect(mat.near).toBe(1);
  });
});

describe("plants and stones", () => {
  const stone = item("hardscape", "boulder");

  it("lets moss climb on top of a stone and grass root in front of it", () => {
    const things = all(stone, item("plant", "java-moss"), item("plant", "hairgrass", { z: 0.05 }));
    const [boulder, moss, grass] = ["boulder", "java-moss", "hairgrass"].map((id) =>
      things.find((thing) => thing.id === id)!,
    );
    expect(moss.y + moss.height).toBeGreaterThan(boulder.y + boulder.height);
    expect(moss.y).toBeGreaterThan(boulder.y + boulder.height * 0.7);
    expect(moss.near).toBeGreaterThan(boulder.near);
    // The front of the stone is 10 cm before its middle.
    expect(grass.near).toBeGreaterThan(0.5 + 10 / tank.widthCm);
    expect(grass.y).toBeLessThan(bed(grass.near));
  });

  it("ends in an uneven line where the bed begins, higher at the sides", () => {
    const [{ cut, shade }] = all(item("plant", "hairgrass"));
    const lowest = (from: number, to: number) =>
      Math.max(...(cut ?? []).filter(([x]) => x >= from && x <= to).map(([, y]) => y));
    expect(lowest(0.4, 0.6)).toBeGreaterThan(lowest(0, 0.05));
    expect(lowest(0, 1)).toBeLessThan(1);
    expect(shade?.y).toBeCloseTo(bed(0.5));
  });

  it("lets long leaves trail into the tank instead of through the glass", () => {
    for (const x of [-0.4, 0.4]) {
      const [{ x: foot, width, root, mirrored }] = all(item("plant", "vallisneria", { x }));
      const left = foot - width * (mirrored ? 1 - root : root);
      expect(left).toBeGreaterThan(-width * 0.06);
      expect(left + width).toBeLessThan(tank.lengthCm + width * 0.06);
      expect(Math.abs(foot - (x * 100 + 45))).toBeLessThan(5);
    }
  });
});

it("draws a floating ornament at the water line, with no ground under it", () => {
  const [log] = all(item("decor", "betta-log"));
  expect(log.y).toBeCloseTo(tank.heightCm - tank.waterGapCm - 5);
  expect(log).toMatchObject({ cut: null, shade: null });
});

it("grows nothing on an ornament that floats", () => {
  const things = all(item("decor", "betta-log"), item("plant", "java-moss"));
  const moss = things.find(({ id }) => id === "java-moss");
  expect(moss?.y).toBeLessThan(10);
});

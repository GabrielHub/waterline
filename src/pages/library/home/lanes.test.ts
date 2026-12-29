import { describe, expect, test } from "vite-plus/test";
import { placeIn, planLanes } from "./lanes";
import type { Swimmer } from "./lanes";

const swimmer = (id: string, length: number, school = 1, depth = 1): Swimmer => ({
  id,
  length,
  height: length * 0.4,
  school,
  label: 120,
  depth,
});
const POOL = [
  swimmer("shrimp", 70),
  swimmer("neon", 110, 6),
  swimmer("ember", 80, 6),
  swimmer("cory", 160, 3, 2),
  swimmer("gourami", 230, 1, 0),
  swimmer("angelfish", 430),
  swimmer("ram", 180),
  swimmer("pleco", 330, 1, 2),
];

describe.each([
  { width: 1440, lanes: 3 },
  { width: 390, lanes: 4 },
])("lanes in $width px", ({ width, lanes: count }) => {
  const { lanes, height } = planLanes(POOL, { width, lanes: count, gap: 60, below: 70 });

  test("everyone swims once", () => {
    const ids = lanes.flatMap((lane) => lane.parties.map((p) => p.id));
    expect(ids.sort()).toEqual(POOL.map((s) => s.id).sort());
  });

  test("no party runs into the one before it, wherever they are", () => {
    for (const lane of lanes)
      for (let gone = 0; gone < lane.round * 2; gone += 37) {
        const at = lane.parties
          .map((p) => ({ left: placeIn(lane, p, gone) - p.width / 2, width: p.width }))
          .sort((a, b) => a.left - b.left);
        at.forEach((p, i) => {
          if (i) expect(p.left).toBeGreaterThan(at[i - 1].left + at[i - 1].width);
        });
      }
  });

  test("a party that turns up anew does so out of sight", () => {
    for (const lane of lanes)
      for (const one of lane.parties)
        for (let gone = 0; gone < lane.round * 2; gone += 1) {
          const [now, next] = [placeIn(lane, one, gone), placeIn(lane, one, gone + 1)];
          if (Math.abs(next - now) < 2) continue;
          for (const x of [now, next])
            expect(x + one.width / 2 <= 2 || x - one.width / 2 >= width - 2).toBe(true);
        }
  });

  test("who lives at the bottom swims below who lives at the top", () => {
    const laneOf = (id: string) => lanes.findIndex((l) => l.parties.some((p) => p.id === id));
    expect(laneOf("gourami")).toBe(0);
    expect(laneOf("cory")).toBeGreaterThan(0);
    expect(laneOf("pleco")).toBe(lanes.length - 1);
  });

  test("lanes do not share water", () => {
    lanes.forEach((lane, i) => {
      if (!i) return;
      const above = lanes[i - 1];
      expect(lane.y - lane.height / 2).toBeGreaterThanOrEqual(
        above.y + above.height / 2 + 70 - 0.01,
      );
      expect(lane.way).toBe(-above.way);
    });
    expect(lanes.at(-1)!.y).toBeLessThan(height);
  });
});

test("nobody to show", () => {
  expect(planLanes([], { width: 1000, lanes: 3, gap: 60, below: 70 }).lanes).toEqual([]);
});

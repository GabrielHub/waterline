import { describe, expect, it } from "vite-plus/test";
import { spread, type Puff, type Reach } from "./silt";

const NOWHERE: Reach = [1, 1, -1, -1];
const puff = (x: number, z: number): Puff => ({
  x,
  z,
  radius: 0.02,
  mass: 1,
  vx: 0,
  vz: 0,
  high: 0.01,
});

describe("the part of the bed that a cloud has reached", () => {
  it("begins around the first puffs and takes in later ones", () => {
    const first = spread(NOWHERE, [puff(0.1, 0)], 0, 1 / 60);
    expect(first[0]).toBeLessThan(0.08);
    expect(first[2]).toBeGreaterThan(0.12);
    expect(first[2] - first[0]).toBeLessThan(0.2);
    const both = spread(first, [puff(-0.2, 0.1)], 0, 1 / 60);
    expect(both[0]).toBeLessThan(-0.22);
    expect(both[2]).toBeGreaterThanOrEqual(first[2]);
  });

  it("runs out quickly at first and slowly afterwards", () => {
    const start = spread(NOWHERE, [puff(0, 0)], 0, 0),
      early = spread(start, [], 0, 0.1),
      late = spread(start, [], 5, 0.1);
    expect(early[2] - start[2]).toBeGreaterThan(5 * (late[2] - start[2]));
    expect(late[2]).toBeGreaterThan(start[2]);
  });

  it("stays nowhere without a puff", () => {
    expect(spread(NOWHERE, [], 0, 1)).toEqual(NOWHERE);
  });
});

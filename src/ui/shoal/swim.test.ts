import { describe, expect, it } from "vite-plus/test";
import { arrange } from "../cutaway/layout";
import { random } from "../figures/shapes";
import { frontFrom, Shoals } from "./swim";
import type { School, Splash } from "./swim";

const box = { lengthCm: 120, waterCm: 45, frontCm: 5, backCm: 8 };
const tetra: School = {
  key: "tetra",
  lengthCm: 5,
  heightCm: 1.6,
  schools: true,
  rests: false,
  walks: false,
};
const cory: School = { ...tetra, key: "cory", lengthCm: 6, heightCm: 3, rests: true };
const spotsFor = (counts: [School, number][]) =>
  arrange(
    counts.map(([s, count]) => ({
      ...s,
      count,
      levels: s.rests ? (["bottom"] as const) : (["mid"] as const),
    })),
    box,
  );
const run = (shoals: Shoals, seconds: number, splash: (at: Splash) => void = () => {}) => {
  for (let t = 0; t < seconds; t += 1 / 60) shoals.step(1 / 60, 7, 14, splash);
};

describe("Shoals", () => {
  it("puts everybody in place at once when nothing should move", () => {
    const shoals = new Shoals(random(1));
    const spots = spotsFor([[tetra, 12]]);
    shoals.sync([tetra], spots, box, false);
    expect(shoals.swimmers).toHaveLength(12);
    expect(shoals.swimmers.every((s) => s.doing === "swimming" && s.shown === 1)).toBe(true);
    expect(new Set(shoals.swimmers.map((s) => s.x))).toEqual(new Set(spots.map((s) => s.x)));
  });

  it("keeps everybody inside the tank for minutes", () => {
    const shoals = new Shoals(random(2));
    shoals.sync(
      [tetra, cory],
      spotsFor([
        [tetra, 18],
        [cory, 6],
      ]),
      box,
      false,
    );
    for (let i = 0; i < 40; i++) {
      run(shoals, 4);
      for (const s of shoals.swimmers) {
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(box.lengthCm);
        expect(s.y).toBeGreaterThan(box.frontCm - 1);
        expect(s.y).toBeLessThan(box.waterCm);
      }
    }
  });

  it("drops new animals through the surface once and lets them swim off", () => {
    const shoals = new Shoals(random(3));
    shoals.sync([tetra], spotsFor([[tetra, 6]]), box, false);
    shoals.sync([tetra], spotsFor([[tetra, 8]]), box, true);
    const splashes: Splash[] = [];
    run(shoals, 3, (at) => splashes.push(at));
    expect(splashes).toHaveLength(2);
    expect(shoals.swimmers).toHaveLength(8);
    expect(shoals.swimmers.every((s) => s.doing === "swimming")).toBe(true);
  });

  it("lifts removed animals out and forgets them", () => {
    const shoals = new Shoals(random(4));
    shoals.sync(
      [tetra, cory],
      spotsFor([
        [tetra, 6],
        [cory, 3],
      ]),
      box,
      false,
    );
    shoals.sync([tetra], spotsFor([[tetra, 5]]), box, true);
    expect(shoals.swimmers.filter((s) => s.doing === "leaving")).toHaveLength(4);
    run(shoals, 4);
    expect(shoals.swimmers).toHaveLength(5);
  });

  const guest: School = { ...tetra, key: "tetra:new", kind: "tetra", considered: true };
  const real: School = { ...tetra, kind: "tetra" };

  it("turns considered animals into real ones where they are, with one ring on the surface", () => {
    const shoals = new Shoals(random(7));
    shoals.sync([guest], spotsFor([[guest, 6]]), box, true);
    const splashes: Splash[] = [];
    run(shoals, 1, (at) => splashes.push(at));
    expect(splashes).toHaveLength(0);
    expect(shoals.swimmers.every((s) => s.halo === 1 && s.doing === "swimming")).toBe(true);
    const before = [...shoals.swimmers];
    const places = before.map((s) => s.x);
    shoals.sync([real], spotsFor([[real, 6]]), box, true);
    expect(new Set(shoals.swimmers)).toEqual(new Set(before));
    expect(before.map((s) => s.x)).toEqual(places);
    run(shoals, 1, (at) => splashes.push(at));
    expect(splashes).toHaveLength(1);
    expect(shoals.swimmers.every((s) => s.halo === 0)).toBe(true);
  });

  it("lets considered animals fade in the water and never lifts them out", () => {
    const shoals = new Shoals(random(8));
    shoals.sync([guest], spotsFor([[guest, 3]]), box, true);
    run(shoals, 1);
    const splashes: Splash[] = [];
    shoals.sync([], [], box, true);
    run(shoals, 0.5, (at) => splashes.push(at));
    expect(shoals.swimmers).toHaveLength(0);
    expect(splashes).toHaveLength(0);
  });

  it("brings a large group in one after the other, each with a smaller splash", () => {
    const shoals = new Shoals(random(9));
    shoals.sync([tetra], spotsFor([[tetra, 40]]), box, true);
    const at: number[] = [];
    const shares: number[] = [];
    let time = 0;
    for (; time < 2; time += 1 / 60)
      shoals.step(1 / 60, 7, 14, (splash) => {
        at.push(time);
        shares.push(splash.share);
      });
    expect(at).toHaveLength(40);
    const lasted = Math.max(...at) - Math.min(...at);
    expect(lasted).toBeGreaterThan(0.35);
    expect(lasted).toBeLessThan(0.7);
    expect(Math.max(...shares)).toBeLessThan(0.3);
  });

  it("lets bottom animals sink to the bottom", () => {
    const shoals = new Shoals(random(5));
    shoals.sync([cory], spotsFor([[cory, 1]]), box, true);
    run(shoals, 6);
    expect(shoals.swimmers[0].doing).toBe("swimming");
    expect(shoals.swimmers[0].y).toBeLessThan(14);
  });

  it("finds the animal under a finger", () => {
    const shoals = new Shoals(random(6));
    shoals.sync([tetra], spotsFor([[tetra, 1]]), box, false);
    const [one] = shoals.swimmers;
    expect(shoals.at(one.x + 1, one.y, 3)).toBe(one);
    expect(shoals.at(one.x + 30, one.y, 3)).toBeNull();
  });
});

describe("frontFrom", () => {
  const herd = (count: number, lengthCm: number) =>
    Array.from({ length: count }, (_, i) => ({
      near: i / count,
      school: { ...tetra, lengthCm, heightCm: lengthCm * 0.5 },
    }));

  it("lets all of a few small animals pass in front of the title", () => {
    expect(frontFrom(herd(12, 4), box)).toBe(0);
  });

  it("lets only the nearest of several large ones do so", () => {
    const from = frontFrom(herd(7, 25), box);
    const nearest = herd(7, 25).filter((s) => s.near >= from);
    expect(nearest.length).toBeGreaterThan(0);
    expect(nearest.length).toBeLessThan(4);
  });

  it("sends a crowd of large ones behind it", () => {
    expect(frontFrom(herd(16, 25), box)).toBe(Infinity);
  });
});

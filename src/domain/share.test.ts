import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { dayNumber } from "./days";
import { defaultDesign } from "./defaults";
import { decodeDesign, encodeDesign } from "./share";
import { SHARE_WORDS } from "./share-words";
import type { TankDesign } from "./types";

const open = (code: string): TankDesign => {
  const d = decodeDesign(code);
  if (!d) throw new Error("did not decode");
  return d;
};
/** Made with version 1 of the format. It must open for as long as the app exists. */
const OLD_CODE =
  "ARBPbGQgdGFuayEACIQHwgPCAx4B-gGoBTwoMgVDOCoCPCACBUsBJAVABBABBX2XAgb1AS28BRkAA2IUBX5_BYABUwIFQzgeUFCCAQwAAQdhJFQBBACDAjsIc-89Fek";
/** The same for versions 2 to 4, each made with the code that first wrote it. */
const OLDER_CODES: readonly (readonly [code: string, holds: object])[] = (() => {
  const costs = { owned: ["tank", "plants"], roomTempC: 19, pricePerKwh: 0.3 };
  const plants = [{ plantId: "java-fern", count: 2 }];
  return [
    [
      "AgZPbGQhAAiEB8IDwgMeAfoBqAU8KDIJ4wZDOOQGKgI8IAEDFwwBBSEnAvUBLbwFGQADYhQFfn8FgAFTCAVDOB5QWoIBDAAAAAECA2wD6Qb8ArgXjCI",
      { costs, plants },
    ],
    [
      "AwZPbGQhAAiEB8IDwgMeAfoBqAU8KDIJ4wZDOOQGKgI8IAEDFwwBBSEnAvUBLbwFGQADYhQFfn8FgAFTCAVDOB5QWoIBDAAAAAECA2wD6Qb8ArgXAY4F",
      { costs, plants, water: { measured: ["kh"] } },
    ],
    [
      "BAZPbGQhAAiEB8IDwgMeAfoBqAU8KDIJ4wZDOOQGKgI8IAEDFwwBBSEnAvUBLbwFGQADYhQFfn8FgAFTCAVDOB5QWoIBDAABBSEnAQIAJ09kJlXfmwgBAgNsA-kG_AK4FwEBAbwa",
      {
        costs,
        plants,
        water: { measured: ["kh"] },
        scene: { items: [{ asset: "java-fern", plantId: "java-fern" }] },
      },
    ],
  ];
})();
/** The sample tank as the formats before version 4 knew it: no model says which plant it stands for. */
const withoutPlants = (): TankDesign => {
  const d = defaultDesign();
  const items = d.scene.items.map((item) => ({ ...item, plantId: undefined }));
  return { ...d, scene: { ...d.scene, items } };
};
const reseal = (d: TankDesign): string => encodeDesign(d);

afterEach(() => void vi.unstubAllEnvs());

describe("share codes", () => {
  it("fits the sample tank in a short, URL-safe code", () => {
    const code = encodeDesign(defaultDesign());
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(code.length).toBeLessThan(700);
  });

  it("brings back everything that matters", () => {
    const d: TankDesign = {
      ...defaultDesign(),
      name: "Søren's 🐟 tank",
      startedAt: "2026-03-09T10:00:00.000Z",
      status: "cycling",
      stockingMethod: "cm-per-litre",
      livestock: [
        { speciesId: "guppy", count: 6, variety: "Black Moscow", addedAt: "2026-03-10" },
        { speciesId: "some-brand-new-xyzzyfish", count: 2 },
      ],
      tests: [{ id: "t", at: "2026-03-10", ph: 7 }],
      tasksDone: { water: "2026-03-10" },
    };
    d.goals = { ...d.goals, interests: ["breeding", "Quiet nights"], activity: 5, style: "bare" };
    d.scene.background = { type: "material", material: "nero-marquina-marble" };
    d.equipment.filterId = "canister-filter";
    const r = open(encodeDesign(d));
    expect(r.name).toBe(d.name);
    expect(r.livestock).toEqual([
      { speciesId: "guppy", count: 6, variety: "Black Moscow" },
      { speciesId: "some-brand-new-xyzzyfish", count: 2 },
    ]);
    for (const key of [
      "status",
      "stockingMethod",
      "tank",
      "water",
      "equipment",
      "plants",
      "goals",
      "substrateId",
      "plantLevel",
    ] as const)
      expect(r[key]).toEqual(d[key]);
    expect(r.scene.background).toEqual(d.scene.background);
    expect(r.scene.stand).toEqual(d.scene.stand);
    expect(r.scene.lamp).toEqual(d.scene.lamp);
    expect(r.id).not.toBe(d.id);
    expect(r.tests).toEqual([]);
    expect(r.tasksDone).toEqual({});
  });

  it("leaves the diary on the owner's device", () => {
    const d = defaultDesign();
    const diary: TankDesign["diary"] = [
      { id: "n", at: "2026-03-10T12:00:00.000Z", kind: "death", text: "One cardinal tetra died" },
    ];
    // The same code to the letter, so nothing tells that there is one.
    expect(encodeDesign({ ...d, diary })).toBe(encodeDesign(d));
    expect(open(encodeDesign({ ...d, diary }))).not.toHaveProperty("diary");
  });

  it("keeps the day the tank was started, wherever the reader is", () => {
    for (const zone of ["America/Los_Angeles", "UTC", "Pacific/Auckland"]) {
      vi.stubEnv("TZ", zone);
      // Late in the evening and early in the morning, when the day in London is another one.
      for (const at of [new Date(2026, 2, 9, 23, 30), new Date(2026, 2, 9, 0, 30)]) {
        const r = open(encodeDesign({ ...defaultDesign(), startedAt: at.toISOString() }));
        expect(dayNumber(r.startedAt ?? "")).toBe(dayNumber(at));
        expect(encodeDesign(r)).toBe(encodeDesign(open(encodeDesign(r))));
      }
    }
    expect(open(encodeDesign({ ...defaultDesign(), startedAt: null })).startedAt).toBeNull();
  });

  it("puts every item back within a millimetre and 1.5 degrees", () => {
    const d = defaultDesign();
    d.scene.items[0] = { ...d.scene.items[0], tiltX: -0.3, tiltZ: 0.12, rotY: -1, y: -0.004 };
    const items = open(encodeDesign(d)).scene.items;
    expect(items).toHaveLength(d.scene.items.length);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    items.forEach((item, i) => {
      const old = d.scene.items[i];
      expect([item.kind, item.asset, item.seed]).toEqual([old.kind, old.asset, old.seed]);
      for (const axis of ["x", "y", "z"] as const)
        expect(Math.abs(item[axis] - old[axis])).toBeLessThanOrEqual(0.00051);
      expect(Math.cos(item.rotY - old.rotY)).toBeGreaterThan(Math.cos((1.5 * Math.PI) / 180));
      expect(item.tiltX).toBeCloseTo(old.tiltX, 2);
      expect(item.tiltZ).toBeCloseTo(old.tiltZ, 2);
      expect(item.scale).toBeCloseTo(old.scale, 2);
    });
  });

  it("keeps sculpted sand, cheaply where it is flat", () => {
    const d = defaultDesign();
    d.scene.substrate.sculpt = Array.from({ length: 512 }, (_, i) =>
      i >= 200 && i < 210 ? 1.5 : 0,
    );
    const code = encodeDesign(d);
    expect(open(code).scene.substrate.sculpt).toEqual(d.scene.substrate.sculpt);
    expect(code.length).toBeLessThan(encodeDesign(defaultDesign()).length + 30);
  });

  it("settles after one round trip", () => {
    const once = open(encodeDesign(defaultDesign()));
    const twice = open(reseal(once));
    expect({ ...twice, id: "", updatedAt: "" }).toEqual({ ...once, id: "", updatedAt: "" });
  });

  it("opens a code made before the format had optional fields", () => {
    const old = open(OLD_CODE);
    expect(old).toMatchObject({
      name: "Old tank",
      tank: { lengthCm: 90, widthCm: 45, heightCm: 45, frame: "rimless" },
      livestock: [
        { speciesId: "cardinal-tetra", count: 18 },
        { speciesId: "harlequin-rasbora", count: 8 },
      ],
      plants: [{ plantId: "vallisneria-spiralis", count: 6 }],
      // The code says "aqua-soil", which is only the surface in the drawing.
      substrateId: "ada-aqua-soil-amazonia",
    });
    expect(old.scene.substrate.asset).toBe("aqua-soil");
    expect(old.equipment).not.toHaveProperty("heaterWatts");
    expect(old).not.toHaveProperty("costs");
  });

  it("carries the heater's power and the home costs, and stays with the old format without them", () => {
    const d = withoutPlants();
    const plain = encodeDesign(d);
    const costs = { owned: ["tank", "stand"], roomTempC: -2.5, pricePerKwh: 0.186 };
    const heated = { ...d, equipment: { ...d.equipment, heaterWatts: 150 } };
    expect(open(encodeDesign(heated)).equipment).toEqual(heated.equipment);
    expect(open(encodeDesign(heated))).not.toHaveProperty("costs");
    expect(open(encodeDesign({ ...d, costs })).costs).toEqual(costs);
    expect(open(encodeDesign({ ...heated, costs }))).toMatchObject({
      equipment: { heaterWatts: 150 },
      costs,
    });
    // The first byte is the version of the format.
    expect(atob(plain.slice(0, 4)).charCodeAt(0)).toBe(1);
    expect(atob(encodeDesign(heated).slice(0, 4)).charCodeAt(0)).toBe(2);
    expect(encodeDesign({ ...d, costs }).length).toBeLessThan(plain.length + 24);
  });

  it("carries which water values were measured, and stays with the older formats without that", () => {
    const d = withoutPlants();
    for (const measured of [[], ["ph"], ["gh", "kh"], ["ph", "gh", "kh"]] as const) {
      const design = { ...d, water: { ...d.water, measured: [...measured] } };
      const code = encodeDesign(design);
      expect(atob(code.slice(0, 4)).charCodeAt(0)).toBe(3);
      expect(open(code).water).toEqual(design.water);
      expect(code.length).toBeLessThan(encodeDesign(d).length + 8);
    }
    const all = {
      ...d,
      water: { ...d.water, measured: ["kh" as const] },
      equipment: { ...d.equipment, heaterWatts: 150 },
      costs: { owned: ["tank"], roomTempC: 19, pricePerKwh: 0.3 },
    };
    expect(open(encodeDesign(all))).toMatchObject({
      water: { measured: ["kh"] },
      equipment: { heaterWatts: 150 },
      costs: all.costs,
    });
    expect(open(encodeDesign(d)).water).not.toHaveProperty("measured");
  });

  it("carries which plant a model stands for, also beside the measured values", () => {
    const d = withoutPlants();
    const [first, second] = d.plants.map(({ plantId }) => plantId);
    let n = 0;
    // The third stands for a plant that is not in the plan.
    const says = [first, second, "of-another-tank"];
    const items = d.scene.items.map((item) =>
      item.kind === "plant" ? { ...item, plantId: says[n++ % 3] } : item,
    );
    const expected = items.map(({ plantId }) => (plantId === says[2] ? undefined : plantId));
    for (const measured of [undefined, ["ph" as const]]) {
      const water = { ...d.water, ...(measured && { measured }) };
      const r = open(encodeDesign({ ...d, water, scene: { ...d.scene, items } }));
      expect(r.scene.items.map(({ plantId }) => plantId)).toEqual(expected);
      expect(r.water.measured).toEqual(measured);
    }
  });

  it("carries the starter kit and the parts of a line that are owned, and only then needs version 5", () => {
    const version = (code: string): number => atob(code.slice(0, 4)).charCodeAt(0);
    const home = { roomTempC: 18, pricePerKwh: 0.186 };
    const parts = ["tank", "plants/java-fern", "animal-cardinal-tetra/2", "Plants / odd one"];
    for (const d of [withoutPlants(), defaultDesign()])
      for (const measured of [undefined, ["ph" as const]])
        for (const costs of [
          { ...home, owned: ["tank"], kit: "tank-kit-76" },
          { ...home, owned: parts },
          { ...home, owned: [], kit: "tank-kit-76" },
        ]) {
          const water = { ...d.water, ...(measured && { measured }) };
          const code = encodeDesign({ ...d, water, costs });
          const back = open(code);
          expect(version(code)).toBe(5);
          expect(back.costs).toEqual(costs);
          expect(back.water.measured).toEqual(measured);
          expect(back.scene.items.map((i) => i.plantId)).toEqual(
            open(encodeDesign(d)).scene.items.map((i) => i.plantId),
          );
        }
    const whole = encodeDesign({ ...withoutPlants(), costs: { ...home, owned: ["tank"] } });
    expect(version(whole)).toBe(2);
    expect(version(encodeDesign(defaultDesign()))).toBe(4);
  });

  it("keeps a link short when a whole shopping list is ticked off", () => {
    const d = defaultDesign();
    const owned = d.plants.flatMap(({ plantId }) => [`plants/${plantId}`, `tools/${plantId}`]);
    const costs = { owned, roomTempC: 18, pricePerKwh: 0.186 };
    expect(encodeDesign({ ...d, costs }).length).toBeLessThan(encodeDesign(d).length + 160);
  });

  it("opens codes that were made with versions 2 to 4", () => {
    for (const [code, expected] of OLDER_CODES) expect(open(code)).toMatchObject(expected);
  });

  it("rejects anything damaged", () => {
    const code = encodeDesign(defaultDesign());
    const swapped = code.slice(0, 40) + (code[40] === "A" ? "B" : "A") + code.slice(41);
    for (const bad of [
      "",
      "hello",
      "not a code!",
      "AQ",
      code.slice(0, -4),
      code.slice(3),
      swapped,
      `${code}AAAA`,
    ])
      expect(decodeDesign(bad)).toBeNull();
    expect(decodeDesign(`  ${code}\n`)).not.toBeNull();
  });

  it("rejects a tank with impossible dimensions", () => {
    const d = defaultDesign();
    expect(decodeDesign(encodeDesign({ ...d, tank: { ...d.tank, lengthCm: 0 } }))).toBeNull();
  });

  it("has no repeated words, because positions are part of the format", () => {
    expect(new Set(SHARE_WORDS).size).toBe(SHARE_WORDS.length);
    expect(SHARE_WORDS.slice(0, 3)).toEqual(["tetra", "red", "barb"]);
  });
});

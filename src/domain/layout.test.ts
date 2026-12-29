import { describe, expect, test } from "vite-plus/test";
import hardscape from "../../public/assets/hardscape/index.json";
import { layoutScene, plantAsset, zoneOf } from "./layout";
import type { LayoutInput, Stone, Wood } from "./layout";
import { fixtureKb, plant } from "./planning.fixtures";
import type { Goals, TankSpec } from "./types";

const kb = fixtureKb();
const tank: TankSpec = {
  shape: "rectangle",
  lengthCm: 90,
  widthCm: 45,
  heightCm: 45,
  waterGapCm: 3,
  glass: "standard",
  frame: "black",
  lid: true,
};
const STYLES: Goals["style"][] = [
  "nature",
  "iwagumi",
  "dutch",
  "jungle",
  "biotope",
  "classical",
  "bare",
];
const input = (over: Partial<LayoutInput> = {}): LayoutInput => ({
  tank,
  substrateCm: 5,
  style: "nature",
  stone: "seiryu",
  wood: "spider-wood",
  plants: kb.plants.map((p) => ({ plant: p, count: 3 })),
  equipment: { filterType: "canister", heater: true, airStone: true },
  seed: 1,
  ...over,
});

describe("scene layout", () => {
  test("keeps everything inside the glass, in every style and size", () => {
    const sizes = [
      { lengthCm: 30, widthCm: 20, heightCm: 25 },
      { lengthCm: 90, widthCm: 45, heightCm: 45 },
      { lengthCm: 180, widthCm: 60, heightCm: 60 },
    ];
    for (const style of STYLES)
      for (const size of sizes) {
        const items = layoutScene(input({ style, tank: { ...tank, ...size } }));
        expect(items.length).toBeGreaterThan(3);
        for (const i of items) {
          expect(Math.abs(i.x)).toBeLessThan(size.lengthCm / 200);
          expect(Math.abs(i.z)).toBeLessThan(size.widthCm / 200);
          expect(i.scale).toBeGreaterThan(0.15);
          expect(i.scale).toBeLessThan(2.2);
        }
      }
  });

  test("keeps wood and stone below the rim and off the glass, from 10 to 600 litres", () => {
    const sizes = [
      [25, 20, 20],
      [20, 20, 25],
      [30, 20, 20],
      [45, 45, 75],
      [90, 30, 45],
      [120, 60, 30],
      [150, 50, 50],
      [200, 60, 50],
    ];
    const stones: Stone[] = [
      "seiryu",
      "dragon",
      "lava",
      "slate",
      "river",
      "sandstone",
      "limestone",
    ];
    const woods: Wood[] = ["spider-wood", "malaysian-driftwood", "none"];
    const models = new Map(hardscape.map(({ id, size }) => [id, size]));
    const layouts = [...STYLES.map((s) => [s, undefined] as const), ["bare", "reef"] as const];
    const substrateCm = 4;
    /** The bed rises towards the back, where the wood stands. */
    const riseCm = 2;
    for (const [lengthCm, widthCm, heightCm] of sizes)
      for (const [style, composition] of layouts)
        for (const stone of stones)
          for (const wood of woods)
            for (const seed of [1, 2, 3, 4]) {
              const items = layoutScene(
                input({
                  tank: { ...tank, lengthCm, widthCm, heightCm, waterGapCm: heightCm < 35 ? 2 : 3 },
                  substrateCm,
                  style,
                  stone,
                  wood,
                  plants: [],
                  seed,
                }),
                composition,
              );
              for (const i of items.filter(({ kind }) => kind === "hardscape")) {
                const [wide, tall, deep] = (models.get(i.asset) ?? []).map(
                  (m) => m * 100 * i.scale,
                );
                const [cos, sin] = [Math.cos(i.rotY), Math.sin(i.rotY)].map(Math.abs);
                const name = `${i.asset} in ${composition ?? style}, ${lengthCm} x ${widthCm} x ${heightCm} cm`;
                const top = tall * Math.cos(i.tiltZ) + (wide / 2) * Math.sin(Math.abs(i.tiltZ));
                expect(substrateCm + riseCm + top, name).toBeLessThan(heightCm);
                const across = Math.abs(i.x) * 100 + (cos * wide + sin * deep) / 2;
                expect(across, name).toBeLessThan(lengthCm / 2);
                const along = Math.abs(i.z) * 100 + (sin * wide + cos * deep) / 2;
                expect(along, name).toBeLessThan(widthCm / 2);
              }
            }
  });

  test("gives every item its own id and shows every plant on the list", () => {
    const items = layoutScene(input());
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const p of kb.plants)
      expect(items.some((i) => i.kind === "plant" && i.asset === plantAsset(p).asset)).toBe(true);
  });

  test("repeats for the same seed and changes with another", () => {
    expect(layoutScene(input())).toEqual(layoutScene(input()));
    expect(layoutScene(input({ seed: 2 }))).not.toEqual(layoutScene(input()));
  });

  test("plants tall kinds at the back and carpets in front", () => {
    const only = (id: string): number[] => {
      const row = kb.plantsById.get(id);
      if (!row) throw new Error(id);
      return layoutScene(input({ plants: [{ plant: row, count: 4 }] }))
        .filter((i) => i.kind === "plant")
        .map((i) => i.z);
    };
    for (const z of only("vallisneria-spiralis")) expect(z).toBeLessThan(0);
    for (const z of only("dwarf-hairgrass")) expect(z).toBeGreaterThan(0);
  });

  test("an iwagumi has an odd number of stones and no wood", () => {
    const stones = layoutScene(input({ style: "iwagumi" })).filter((i) => i.kind === "hardscape");
    expect(stones.length % 2).toBe(1);
    expect(stones.every((i) => i.asset.startsWith("seiryu"))).toBe(true);
  });

  test("puts stone where wood is not wanted", () => {
    const items = layoutScene(input({ wood: "none", stone: "slate" }));
    expect(items.some((i) => i.asset.includes("wood"))).toBe(false);
  });

  test("shows only the equipment the design has", () => {
    const equipment = { filterType: "none", heater: false, airStone: false } as const;
    expect(layoutScene(input({ equipment })).some((i) => i.kind === "equipment")).toBe(false);
  });
});

describe("plant models", () => {
  test("follow the name first, then the form", () => {
    const model = (id: string, over: Parameters<typeof plant>[1]) => plantAsset(plant(id, over));
    expect(model("a", { scientific: "Anubias barteri var. nana 'Petite'" }).asset).toBe(
      "anubias-nana-petite",
    );
    expect(model("b", { scientific: "Cryptocoryne lutea" }).asset).toBe("crypt-wendtii-green");
    expect(
      model("c", { scientific: "Unknownia nova", name: "New stem", form: "stem" }),
    ).toMatchObject({ asset: "hygrophila-polysperma", exact: false });
  });

  test("floating plants stay on the surface", () => {
    expect(zoneOf(plant("frogbit", { form: "floating", placement: ["floating"] }))).toBe("surface");
  });
});

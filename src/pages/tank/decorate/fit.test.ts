import { beforeAll, describe, expect, it } from "vite-plus/test";
import decor from "../../../../public/assets/decor/index.json";
import hardscape from "../../../../public/assets/hardscape/index.json";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { defaultDesign } from "../../../domain/defaults";
import { PIECES } from "../../../domain/pieces";
import type { TankDesign } from "../../../domain/types";
import type { AssetEntry } from "../../../ui/figures/assetIndex";
import { firstSteps } from "./firstSteps";
import { animalLine, canPlace, fitOf, fitted, mostOf } from "./fit";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const entries = new Map(
  [...decor, ...hardscape].map((row) => [row.id, row as unknown as AssetEntry]),
);
const entry = (id: string): AssetEntry => entries.get(id) ?? { id };
const tank = (
  [lengthCm, widthCm, heightCm]: readonly [number, number, number],
  animals: Record<string, number> = {},
): TankDesign => {
  const design = defaultDesign();
  return {
    ...design,
    tank: { ...design.tank, lengthCm, widthCm, heightCm },
    livestock: Object.entries(animals).map(([speciesId, count]) => ({ speciesId, count })),
  };
};
const LARGE = [120, 50, 50] as const;
const SMALL = [30, 30, 30] as const;

describe("the size of a piece in this tank", () => {
  it("says nothing where there is room", () => {
    expect(fitOf("decor", entry("ship-bow-wreck"), tank(LARGE))).toEqual({ scale: 1, over: null });
  });

  it("finds the ship too long for a small tank, and a size that fits", () => {
    const fit = fitOf("decor", entry("ship-bow-wreck"), tank(SMALL));
    expect(fit.over).toBe("long");
    expect(fit.scale * 39.94).toBeLessThan(30);
    expect(fit.scale * 39.94).toBeGreaterThan(27);
    expect(canPlace("decor", fit)).toBe(true);
  });

  it("does not take half a ship for a ship", () => {
    expect(canPlace("decor", fitOf("decor", entry("ship-bow-wreck"), tank([18, 18, 30])))).toBe(
      false,
    );
  });

  it("lets wood rise out of the water, and no ornament", () => {
    const low = tank([120, 50, 25]);
    expect(fitOf("hardscape", entry("manzanita-branch"), low).over).toBeNull();
    expect(fitOf("decor", entry("marble-arch-ruin"), low).over).toBe("tall");
  });

  it("turns a long branch along the tank before it cuts it", () => {
    const narrow = tank([90, 30, 40]);
    const branch = { kind: "hardscape", rotY: 1.5, scale: 1 } as const;
    expect(fitted(branch, entry("spider-wood-b"), narrow)).toEqual({ rotY: 0, scale: 1 });
    expect(fitted({ ...branch, rotY: 0 }, entry("spider-wood-b"), narrow)).toBeNull();
  });

  it("stops the slider at the glass", () => {
    const ship = { kind: "decor", rotY: 0 } as const;
    expect(mostOf(ship, entry("ship-bow-wreck"), tank(SMALL))).toBeLessThan(0.75);
    expect(mostOf({ kind: "equipment", rotY: 0 }, entry("heater-rod"), tank(SMALL))).toBe(3);
  });

  it("enlarges an ornament no further than shops do, and leaves an older, larger one as it is", () => {
    const log = { kind: "decor", rotY: 0 } as const;
    expect(mostOf(log, entry("betta-log"), tank(LARGE))).toBe(2);
    expect(mostOf({ ...log, scale: 2.5 }, entry("betta-log"), tank(LARGE))).toBe(2.5);
  });
});

describe("what a piece means for the animals", () => {
  const line = (id: string, animals: Record<string, number>, scale = 1) =>
    animalLine(id, entry(id), scale, tank(LARGE, animals), kb)?.text ?? null;

  it("names the largest animal that a cave hides", () => {
    expect(line("coconut-hide", { "bronze-corydoras": 6, "cherry-shrimp": 20 })).toBe(
      "A hide for your bronze corydoras",
    );
    expect(line("betta-log", { betta: 1 })).toBe("A hide for your betta");
    expect(line("betta-log", { "bronze-corydoras": 6 })).toBeNull();
  });

  it("says when a cave is too small for those that want one", () => {
    expect(line("ceramic-cave", { "clown-loach": 5 })).toBe("Too small to hide your clown loaches");
    expect(line("coconut-hide", { "bronze-corydoras": 6 }, 0.3)).toMatch(/^Too small/);
  });

  it("warns of edges before it speaks of hiding", () => {
    expect(line("lava-a", { "bronze-corydoras": 6 })).toBe("Rough for your bronze corydoras");
    expect(line("quartz-a", { angelfish: 2 })).toBe("Sharp for your freshwater angelfish");
    expect(line("amphora-broken", { betta: 1, "cherry-shrimp": 10 })).toBe("Sharp for your betta");
  });

  it("has nothing to say about a smooth stone, a shoal or an empty tank", () => {
    expect(line("river-boulder", { "bronze-corydoras": 6 })).toBeNull();
    expect(line("coconut-hide", { "neon-tetra": 10 })).toBeNull();
    expect(line("coconut-hide", { "cherry-barb": 8 })).toBeNull();
    expect(line("lava-a", { "neon-tetra": 10 })).toBeNull();
    expect(line("coconut-hide", {})).toBeNull();
  });
});

describe("what to do before a piece goes in", () => {
  it("takes the first sentence, and a second one when the first says little", () => {
    expect(
      firstSteps("Rinse in warm water without soap and soak for a day. Smell it and rub it."),
    ).toBe("Rinse in warm water without soap and soak for a day.");
    expect(
      firstSteps("Scrub and rinse. Check for glue, dye or metal wire. Smooth the points."),
    ).toBe("Scrub and rinse. Check for glue, dye or metal wire.");
  });

  it("has a short word for everything that can be placed", () => {
    for (const { materialId } of Object.values(PIECES)) {
      const steps = firstSteps(kb.materialsById.get(materialId)?.prep ?? "");
      expect(steps, materialId).toMatch(/[.?]$/);
      expect(steps.length, materialId).toBeLessThan(170);
    }
  });
});

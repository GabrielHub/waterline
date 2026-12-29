import { describe, expect, test } from "vite-plus/test";
import { stocking } from "../../domain/stocking";
import { checkTank } from "../../domain/compatibility";
import { fixtureKb } from "../../domain/planning.fixtures";
import type { TankDesign } from "../../domain/types";
import {
  bedMaterial,
  bestOf,
  countSuitable,
  designFrom,
  examplesIn,
  LOOK_SCORE,
  suits,
} from "./design";
import { assume, EMPTY_FORM, stepsFor } from "./form";
import type { SetupForm } from "./form";

const kb = fixtureKb();
const TANK = { lengthCm: 90, widthCm: 45, heightCm: 45 };
const plan = (over: Partial<SetupForm> = {}): SetupForm => ({
  ...EMPTY_FORM,
  start: "new",
  tank: TANK,
  ...over,
});
const kinds = ({ scene }: TankDesign, kind: string): number =>
  scene.items.filter((i) => i.kind === kind).length;

describe("the drawing of a plan", () => {
  test("fills up answer by answer", () => {
    const empty = designFrom(plan(), kb);
    expect(empty.tank).toMatchObject(TANK);
    expect(empty.scene.substrate).toMatchObject({ frontCm: 0, backCm: 0 });
    expect(empty.scene.items).toEqual([]);
    expect(empty.livestock).toEqual([]);

    const bed = designFrom(plan({ bed: "soil" }), kb);
    expect(bed.substrateId).toBe("aqua-soil");
    expect(bed.scene.substrate.backCm).toBeGreaterThan(bed.scene.substrate.frontCm);

    const green = designFrom(plan({ plants: "heavy", light: "medium" }), kb);
    expect(kinds(green, "plant")).toBeGreaterThan(0);
    expect(kinds(green, "equipment")).toBe(0);
    expect(kinds(designFrom(plan({ plants: "none" }), kb), "plant")).toBe(0);

    const gear = designFrom(plan({ plants: "light", filter: "sponge" }), kb);
    expect(kinds(gear, "equipment")).toBeGreaterThan(0);
    expect(gear.equipment.filterType).toBe("sponge");
  });

  test("shows what is marked, whether it was chosen or not", () => {
    const upTo = (step: "temperature" | "substrate" | "plants", over: Partial<SetupForm> = {}) => {
      const steps = stepsFor("new");
      return designFrom(assume(plan(over), steps.slice(0, steps.indexOf(step) + 1)), kb);
    };
    expect(upTo("temperature").scene).toMatchObject({ items: [], substrate: { frontCm: 0 } });
    expect(upTo("substrate").scene).toMatchObject({
      items: [],
      substrate: { asset: "natural-sand" },
    });
    const pots = (["none", "light", "moderate", "heavy"] as const).map((plants) =>
      kinds(upTo("plants", { plants }), "plant"),
    );
    expect(pots[0]).toBe(0);
    expect(pots).toEqual(pots.toSorted((a, b) => a - b));
    expect(new Set(pots).size).toBe(pots.length);
    expect(kinds(upTo("plants"), "plant")).toBe(pots[2]);
    // Dense planting is what the question names soil for. A substrate that was chosen stays.
    expect(upTo("plants", { plants: "heavy" }).scene.substrate.asset).toBe("aqua-soil");
    expect(upTo("plants", { plants: "heavy", bed: "gravel" }).scene.substrate.asset).toBe(
      "river-gravel",
    );
  });

  test("works before the library has loaded", () => {
    const design = designFrom(plan({ bed: "gravel", plants: "heavy", looks: ["shoal"] }), null);
    expect(design.livestock).toEqual([]);
    expect(design.scene.substrate.asset).toBe("river-gravel");
  });

  test("uses only plants the light can grow", () => {
    const ids = designFrom(plan({ plants: "heavy", light: "low" }), kb).plants.map(
      (p) => p.plantId,
    );
    expect(ids.length).toBeGreaterThan(1);
    for (const id of ids) expect(kb.plantsById.get(id)?.light).toBe("low");
  });

  test("shows examples that suit the answers and each other", () => {
    for (const activity of [2, 3, 5]) {
      const form = plan({ temperature: "tropical", tap: "medium", looks: ["shoal"], activity });
      const design = designFrom(form, kb);
      expect(design.livestock.length).toBeGreaterThan(0);
      expect(stocking(design, kb).percent).toBeLessThanOrEqual(75);
      const examples = examplesIn(form, design, kb).map(({ species }) => species);
      for (const s of examples) expect(suits(s, form, design)).toBe(true);
      expect(checkTank(design, kb).filter((i) => i.severity === "stop")).toEqual([]);
    }
  });

  test("draws no example with a problem in it", () => {
    for (const lengthCm of [40, 60, 90, 120])
      for (const temperature of [null, "unheated", "warm"] as const)
        for (const tap of [null, "soft", "hard"] as const)
          for (const look of Object.keys(LOOK_SCORE) as SetupForm["looks"]) {
            const tank = { lengthCm, widthCm: 30, heightCm: 36 };
            const design = designFrom(plan({ tank, temperature, tap, looks: [look] }), kb);
            expect(checkTank(design, kb).filter((i) => i.severity !== "note")).toEqual([]);
            const touchy = design.livestock.some(
              ({ speciesId }) => kb.speciesById.get(speciesId)?.temperament !== "peaceful",
            );
            // One that defends its place stands alone.
            if (touchy) expect(design.livestock).toHaveLength(1);
          }
  });

  test("keeps favourites in the picture and does not call them examples", () => {
    const form = plan({ favourites: ["pearl-gourami"], looks: ["shoal"], activity: 3 });
    const design = designFrom(form, kb);
    expect(design.livestock[0]).toEqual({ speciesId: "pearl-gourami", count: 2 });
    expect(examplesIn(form, design, kb).map(({ species }) => species.id)).not.toContain(
      "pearl-gourami",
    );
  });
});

test("the best of several asks for each score once and settles ties by id", () => {
  const [a, b, c] = kb.species.toSorted((x, y) => x.id.localeCompare(y.id));
  const asked: string[] = [];
  const best = bestOf([c, b, a], (s) => {
    asked.push(s.id);
    return s === c ? 1 : 2;
  });
  expect(best).toBe(a);
  expect(asked).toEqual([c.id, b.id, a.id]);
  expect(bestOf([], () => 1)).toBeUndefined();
});

describe("which animals suit", () => {
  test("every answer that rules animals out lowers the count", () => {
    const count = (over: Partial<SetupForm>): number => {
      const form = plan(over);
      return countSuitable(form, designFrom(form, kb), kb);
    };
    const all = count({ tank: null });
    expect(all).toBe(kb.species.length);
    expect(count({})).toBeLessThan(all);
    expect(count({ temperature: "cool" })).toBeLessThan(count({}));
    expect(count({ temperature: "cool", tap: "hard" })).toBeLessThan(
      count({ temperature: "cool" }),
    );
    expect(count({ avoid: ["guppy"] })).toBe(count({}) - 1);
  });

  test("a tank without a heater asks for animals that bear a cool night", () => {
    const form = plan({ temperature: "unheated" });
    const warm = { ...kb.species[0], tempC: [20, 28] as [number, number] };
    const cool = { ...kb.species[0], tempC: [18, 28] as [number, number] };
    const design = {
      ...designFrom(form, kb),
      tank: { ...designFrom(form, kb).tank, lengthCm: 200 },
    };
    expect(suits(warm, form, design)).toBe(false);
    expect(suits(cool, form, design)).toBe(true);
  });

  test("not being sure rules nothing out", () => {
    const form = plan({ temperature: "any", tap: "unsure" });
    expect(countSuitable(form, designFrom(form, kb), kb)).toBe(
      countSuitable(plan(), designFrom(plan(), kb), kb),
    );
  });
});

describe("a tank that exists", () => {
  test("is drawn as described, without guesses about what is in it", () => {
    const form: SetupForm = {
      ...EMPTY_FORM,
      start: "existing",
      tank: TANK,
      tempC: 24,
      stock: [{ speciesId: "guppy", count: 7 }],
      planted: [{ plantId: "java-fern", count: 2 }],
      readings: { ph: 7.6, gh: 14 },
      substrateId: "natural-sand",
      stone: "slate",
    };
    const design = designFrom(form, kb, true);
    expect(design.livestock).toEqual(form.stock);
    expect(design.plants).toEqual(form.planted);
    expect(design.water).toMatchObject({ tempC: 24, ph: 7.6, gh: 14, source: "measured" });
    expect(design.substrateId).toBe("natural-sand");
    expect(design.tank.lid).toBe(true);
    expect(design.scene.items.filter((i) => i.kind === "hardscape").length).toBeGreaterThan(0);

    const plain = designFrom({ ...form, stone: null, planted: [], plants: "none" }, kb, true);
    expect(kinds(plain, "hardscape")).toBe(0);
    expect(kinds(plain, "plant")).toBe(0);
  });

  test("bare glass has no substrate", () => {
    const design = designFrom({ ...EMPTY_FORM, start: "existing", tank: TANK, bed: "bare" }, kb);
    expect(design.substrateId).toBe("none");
    expect(design.scene.substrate).toMatchObject({ frontCm: 0, backCm: 0 });
  });
});

test("each kind of substrate has a record that behaves like it", () => {
  expect(bedMaterial("soil", kb)?.hardness).toBe("lowers");
  expect(bedMaterial("sand", kb)?.id).toBe("natural-sand");
  expect(bedMaterial("gravel", kb)?.id).toBe("river-gravel");
  expect(bedMaterial("bare", kb)).toBeUndefined();
});

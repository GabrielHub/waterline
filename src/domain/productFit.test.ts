import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb, Product } from "../data";
import { heatersFor } from "./budget";
import { checkFlow } from "./flow";
import { grossLitres } from "./geometry";
import { isForTank, productFit } from "./productFit";
import { harmsOf } from "./productRisks";
import { medicine, stocked } from "./products.fixtures";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const get = (id: string): Product => kb.productsById.get(id) ?? medicine([]);

describe("whether a product suits the tank", () => {
  const real = (kind: Product["kind"]): Product[] => kb.products.filter((p) => p.kind === kind);

  it("judges filters by the flow that the tank needs", () => {
    const design = stocked("neon-tetra");
    const { low, high } = checkFlow(design, kb);
    const litres = grossLitres(design.tank);
    const [filter] = real("filter").filter((p) => p.ratedLph);
    const at = (turnover: number) =>
      productFit({ ...filter, ratedLph: turnover * litres }, design, kb)?.level;
    expect(at((low + high) / 2)).toBe("yes");
    expect(at(low / 3)).toBe("no");
    expect(at(high * 4)).toBe("maybe");
  });

  it("judges heaters by the power that the tank needs", () => {
    const design = stocked("neon-tetra");
    const { eachW } = heatersFor(design);
    const [heater] = real("heater");
    const at = (watts: number) => productFit({ ...heater, watts }, design, kb)?.level;
    expect(at(eachW)).toBe("yes");
    expect(at(eachW / 2)).toBe("no");
    expect(at(eachW * 3)).toBe("maybe");
  });

  it("calls the maker's tank size what it is where nothing else is known", () => {
    const design = stocked();
    const litres = grossLitres(design.tank);
    const heater = {
      ...real("heater")[0],
      model: "Heater",
      watts: undefined,
      makerTankL: [1, litres / 3],
    } as Product;
    expect(productFit(heater, design, kb)).toMatchObject({ level: "no", byMaker: true });
  });

  it("says which kit of the right size leaves out the heater", () => {
    const base = stocked("neon-tetra");
    const tank = { ...base.tank, lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5 };
    const at = (heater: boolean) =>
      productFit(
        get("tetra-complete-led-10-gallon-kit"),
        { ...base, tank, equipment: { ...base.equipment, heater } },
        kb,
      )?.reason;
    expect(at(true)).toBe("noHeater");
    expect(at(false)).toBe("sameTank");
  });

  it("does not put an ornament into a tank that is too small for it", () => {
    const design = stocked();
    const { lengthCm, widthCm } = design.tank;
    const ornament: Product = { ...medicine([]), kind: "ornament", sizeCm: [10, 10, 10] };
    expect(productFit(ornament, design, kb)?.level).toBe("yes");
    const long = { ...ornament, sizeCm: [lengthCm + 5, widthCm, 10] as [number, number, number] };
    expect(productFit(long, design, kb)?.level).toBe("no");
  });

  it("judges a lamp by the plants that are there and by the light of the plan", () => {
    const base = stocked("neon-tetra");
    const design = { ...base, equipment: { ...base.equipment, lightLevel: "medium" as const } };
    const hungry = kb.plants.find((p) => p.light === "high" && p.co2 !== "required");
    const planted = { ...design, plants: [{ plantId: hungry?.id ?? "", count: 3 }] };
    const lamp = (equipmentId: string): Product => ({
      ...medicine([]),
      kind: "light",
      equipmentId,
    });
    expect(productFit(lamp("light-planted-mid"), planted, kb)).toMatchObject({
      level: "no",
      reason: "dimLight",
    });
    expect(productFit(lamp("light-planted-high-60"), design, kb)).toMatchObject({
      level: "maybe",
      reason: "otherLight",
    });
  });

  it("leaves the choice of power open where one record covers every power", () => {
    const design = stocked("neon-tetra");
    const heater = { ...real("heater")[0], model: "Heater", watts: undefined };
    const range: [number, number] = [1, grossLitres(design.tank) * 2];
    expect(productFit({ ...heater, makerTankL: range }, design, kb)).toMatchObject({
      level: "yes",
      reason: "anyPower",
      heaters: heatersFor(design),
    });
    const small = { ...heater, makerTankL: range, model: "Heater, 5, 10 and 15 W" };
    expect(productFit(small, design, kb)).toMatchObject({ level: "no", reason: "weakHeat" });
  });

  it("asks for a conditioner that binds ammonia where the tap has chloramine", () => {
    const base = stocked("neon-tetra");
    const design = { ...base, water: { ...base.water, tapTreatment: "chloramine" as const } };
    const levels = new Set(
      real("conditioner").map(
        (p) =>
          `${p.equipmentId === "conditioner-ammonia-binding"} ${productFit(p, design, kb)?.reason}`,
      ),
    );
    expect(levels).toContain("false chloramine");
    expect(levels).not.toContain("true chloramine");
  });
});

describe("what the notes on other goods say about an animal here", () => {
  const fitOf = (id: string, ...animals: string[]) => productFit(get(id), stocked(...animals), kb);

  it("does not call a hide that bettas died in a good fit for a betta", () => {
    const hide = "imagitarium-betta-coconut-small";
    expect(fitOf(hide, "neon-tetra")?.level).toBe("yes");
    expect(fitOf(hide, "betta")?.level).toBe("maybe");
    expect(fitOf(hide, "betta")?.harms?.[0]).toMatchObject({ mentioned: true });
    expect(isForTank(get(hide), stocked("betta"), kb)).toBe(false);
  });

  it("names the shrimp that an overdose of plant food kills", () => {
    const fit = fitOf("seachem-flourish-excel", "cherry-shrimp");
    expect(fit?.harms?.[0].animals.map((s) => s.id)).toEqual(["cherry-shrimp"]);
  });

  it("keeps the verdict on the flow of a filter", () => {
    const filter = get("aqueon-quietflow-pro-20");
    expect(harmsOf(filter, stocked("cherry-shrimp"), kb)).toEqual([]);
  });
});

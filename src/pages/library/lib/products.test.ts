import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../../../data";
import type { Kb, Product } from "../../../data";
import { productFit } from "../../../domain/productFit";
import { harmsOf } from "../../../domain/productRisks";
import { medicine, stocked } from "../../../domain/products.fixtures";
import { fitText } from "./productFit";
import { bestFirst, PRODUCT_ORDER, treatedProblems } from "./products";
import { harmLine } from "./risks";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

describe("the words for what a product may harm", () => {
  it("does not hide a warning in the notes behind a calm headline", () => {
    const told = medicine([], { watchOut: "It puts filter bacteria at risk." });
    expect(harmLine(harmsOf(told, stocked("neon-tetra"), kb))).not.toBeNull();
  });

  it("names who dies, and then whom only the notes speak of, before the filter", () => {
    const line = (product: Product, ...animals: string[]) =>
      harmLine(harmsOf(product, stocked(...animals), kb));
    expect(line(medicine(["filter-bacteria", "shrimp"]), "cherry-shrimp")).toContain(
      "cherry shrimp",
    );
    const told = medicine(["filter-bacteria"], { watchOut: "Stingrays are at risk." });
    expect(line(told, "teacup-stingray", "neon-tetra")).toContain("stingray");
  });

  it("has words for every verdict on a real product", () => {
    const design = stocked("cherry-shrimp", "betta", "kuhli-loach");
    for (const p of kb.products) {
      const fit = productFit(p, design, kb);
      if (fit) expect(fitText(fit), p.id).toMatch(/^[A-Z][^.]+(\. Choose [^.]+)?$/);
    }
  });
});

describe("the ways into the list", () => {
  it("puts one that suits the tank first", () => {
    const design = stocked("neon-tetra");
    for (const kind of ["filter", "heater", "kit"] as const) {
      const levels = bestFirst(
        kb.products.filter((p) => p.kind === kind),
        design,
        kb,
      ).map(({ fit }) => fit?.level);
      if (levels.includes("yes")) expect(levels[0], kind).toBe("yes");
    }
  });

  it("has a place for every kind", () => {
    expect([...PRODUCT_ORDER].toSorted()).toEqual(
      [...new Set(kb.products.map((p) => p.kind))].toSorted(),
    );
  });

  it("leads from a problem to what is sold for it", () => {
    for (const { problem, count } of treatedProblems(kb))
      expect(kb.products.filter((p) => p.treats?.includes(problem.id))).toHaveLength(count);
  });
});

import { beforeAll, describe, expect, it } from "vite-plus/test";
import { createKb } from "../data/kb";
import type { Product } from "../data/schema";
import { productFit } from "../domain/productFit";
import { harmsOf, unprovenFor, worstOf } from "../domain/productRisks";
import { shoppingList } from "../domain/shopping";
import type { TankDesign } from "../domain/types";
import { METRIC } from "../domain/units";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import type { AnswerVerdict } from "./types";

/*
 * The library, Ask and the shopping list share one rule about products. Each has its own words, and none of them may
 * sound calmer than another about the same bottle in the same tank.
 */

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const WEIGHT: Record<AnswerVerdict, number> = { yes: 0, info: 0, maybe: 1, no: 2 };
const SIZED: ReadonlySet<Product["kind"]> = new Set<Product["kind"]>([
  "filter",
  "heater",
  "air",
  "light",
  "kit",
]);

const tankWith = (sizeCm: readonly [number, number, number], ...ids: string[]): TankDesign => {
  const base = communityTank();
  const [lengthCm, widthCm, heightCm] = sizeCm;
  return {
    ...base,
    tank: { ...base.tank, lengthCm, widthCm, heightCm },
    livestock: ids.map((speciesId) => ({ speciesId, count: 2 })),
  };
};
const TANKS: readonly [string, TankDesign][] = [
  ["shrimp and a betta", tankWith([51, 26, 31], "cherry-shrimp", "betta")],
  [
    "corydoras, a pleco and snails",
    tankWith([90, 35, 45], "bronze-corydoras", "bristlenose-pleco", "nerite-snail"),
  ],
  ["goldfish", tankWith([120, 45, 50], "fantail-goldfish")],
];

describe.each(TANKS)("one rule about products, in a tank with %s", (_, design) => {
  it("lets Ask say yes only where the library has nothing against it", () => {
    const { kb } = desk;
    const calmer = kb.products.flatMap((p) => {
      const ask = desk.ask(
        SIZED.has(p.kind) ? `will the ${p.name} do for my tank` : `is ${p.name} safe for my tank`,
        design,
      );
      const harms = harmsOf(p, design, kb);
      const level =
        p.kind !== "medicine"
          ? (productFit(p, design, kb)?.level ?? "info")
          : worstOf(harms) === "info" && unprovenFor(harms, design, kb).length
            ? "maybe"
            : worstOf(harms);
      // A kit, a siphon or a CO2 set is described, and what speaks against it comes as a reason.
      return ask.verdict !== "info" && WEIGHT[ask.verdict] < WEIGHT[level]
        ? [`${p.id}: ${level}, and Ask says ${ask.verdict}`]
        : [];
    });
    expect(calmer).toEqual([]);
  });

  it("lists only what the library calls right for the tank", () => {
    const { kb } = desk;
    const plan: TankDesign = {
      ...design,
      status: "planning",
      equipment: { ...design.equipment, airStone: true },
    };
    const listed = shoppingList(plan, kb, METRIC)
      .trips.flatMap((trip) => trip.items)
      .flatMap((item) => item.products);
    expect(listed.length).toBeGreaterThan(0);
    for (const id of listed) {
      const product = kb.productsById.get(id);
      if (product) expect(productFit(product, plan, kb)?.level ?? "yes", id).toBe("yes");
    }
  });

  it("waits with a product until its notes are there", () => {
    const { kb } = desk;
    const bare = createKb({ ...kb, products: kb.products.map((p) => ({ ...p, watchOut: "" })) });
    const idsOf = (from: typeof kb): string[] =>
      shoppingList({ ...design, status: "planning" }, from, METRIC)
        .trips.flatMap((trip) => trip.items)
        .flatMap((item) => item.products);
    const full = new Set(
      kb.products
        .filter(
          (p) => (productFit(p, { ...design, status: "planning" }, kb)?.level ?? "yes") === "yes",
        )
        .map((p) => p.id),
    );
    for (const id of idsOf(bare)) expect(full.has(id), id).toBe(true);
  });
});

describe("whom Ask warns about", () => {
  const verdict = (question: string, design = tankWith([90, 45, 45])) => desk.ask(question, design);

  it.each([
    ["is paraguard safe for otocinclus", "maybe", /may harm otocinclus/],
    ["is ich-x safe for mexican dwarf orange crayfish", "no", /can harm/],
    ["is coppersafe safe for goldfish", "maybe", /may harm goldfish/],
    ["is rid-ich plus safe for elephantnose fish", "maybe", /may harm/],
    ["is coppersafe safe for axolotls", "maybe", /may harm axolotls/],
    ["is bettafix safe for dwarf gouramis", "maybe", /may harm dwarf gouramis/],
  ] as const)("answers “%s”", (question, expected, words) => {
    const answer = verdict(question);
    expect(answer.verdict).toBe(expected);
    expect(answer.headline).toMatch(words);
  });

  it("names a fish that takes medicines badly where the record is silent", () => {
    const answer = verdict("is ich-x safe for corydoras");
    expect(answer.reasons.some((r) => /corydoras react badly/i.test(r.text))).toBe(true);
  });

  it("does not take the word safe for the conditioner of that name", () => {
    const answer = verdict("is seachem cupramine safe for my tank");
    expect(answer.topic.products).toEqual(["seachem-cupramine"]);
    expect(verdict("how much seachem safe do i need").topic.products).toEqual(["seachem-safe"]);
  });

  it("passes on what a hide does to a betta, whatever it is made of", () => {
    const hide = desk.kb.products.find(
      (p) => p.kind === "ornament" && p.materialId && /\bbetta/i.test(p.watchOut),
    );
    expect(hide).toBeDefined();
    expect(
      verdict(`is ${hide?.name} safe for my tank`, tankWith([90, 45, 45], "betta")).verdict,
    ).not.toBe("yes");
  });
});

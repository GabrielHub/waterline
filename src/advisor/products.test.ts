import { beforeAll, describe, expect, it } from "vite-plus/test";
import { advisorCopy as say } from "../copy/advisor";
import type { Product } from "../data/schema";
import { inUnits } from "../data/measures";
import type { Preferences } from "../domain/types";
import { BASICS } from "./basics";
import { textsOf } from "./context";
import { isDose } from "./doses";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import { goodsIn } from "./products";
import type { Answer } from "./types";

const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };

let desk: Desk;
let american: Desk;
beforeAll(async () => {
  desk = await openDesk();
  american = await openDesk({ prefs: US });
});

/** A bare tank of 54 L that is still a plan, with a few small fish in it. */
const planned = () =>
  communityTank({
    status: "planning",
    startedAt: null,
    tank: { ...communityTank().tank, lengthCm: 60, widthCm: 30, heightCm: 30 },
    livestock: [
      { speciesId: "neon-tetra", count: 8 },
      { speciesId: "betta", count: 1 },
    ],
  });

const product = (name: RegExp): Product => {
  const found = desk.kb.products.find((p) => name.test(p.name));
  if (!found) throw new Error(`The library has no ${String(name)}`);
  return found;
};
const named = (question: string): string[] =>
  (goodsIn(desk.kb, question, () => false)?.products ?? []).map((p) => p.name);
const opens = (answer: Answer): string[] =>
  answer.actions.flatMap((a) => (a.type === "open" ? [`${a.kind}/${a.id}`] : []));
const whole = (answer: Answer): string => textsOf(answer).join("\n");

describe("products by the names people type", () => {
  // No figures here: the records are still being corrected.
  it.each([
    ["will an aquaclear 50 do", /AquaClear 50/],
    ["Is a Tidal 55 big enough for a 40 gallon tank?", /Tidal 55/],
    ["is hikari micro pellets good for neons", /Micro Pellets/],
    ["bloodworms hikari for betta", /Bloodworms/],
    ["purigen", /Purigen/],
    ["general cure", /General Cure/],
    ["is ich-x safe with shrimp", /Ich-X/],
    ["ick guard tetra", /Ick Guard/],
    ["what does stress zyme do", /Stress Zyme/i],
    ["osmocote tabs safe with shrimp", /Osmocote/],
    ["flourish excel shrimp", /Excel/],
    ["repashy for plecos", /Repashy/],
    ["zoo med betta food", /Zoo Med Betta/],
  ])("%s", (question, name) => {
    const answer = desk.ask(question);
    expect(answer.topic.intent).toBe("product");
    expect(answer.headline.length + whole(answer).length).toBeGreaterThan(40);
    expect(opens(answer).some((id) => id.startsWith("products/"))).toBe(true);
    const [id] = opens(answer).filter((x) => x.startsWith("products/"));
    expect(desk.kb.productsById.get(id.slice("products/".length))?.name).toMatch(name);
  });

  it("leaves words alone that are also plain English", () => {
    for (const question of [
      "what is the matrix of a filter",
      "my fish lost focus",
      "how do i improve water clarity",
      "is stability important",
      "are my neons in prime condition",
      "which plants excel in low light",
      "is copper safe for my shrimp",
      "can neon tetras live with guppies",
    ])
      expect(named(question), question).toEqual([]);
    expect(desk.ask("is copper safe for my shrimp").verdict).toBe("no");
  });

  it("knows them with the maker or another cue beside them", () => {
    expect(named("seachem prime how much")[0]).toMatch(/Prime/);
    expect(named("flourish excel shrimp")[0]).toMatch(/Excel/);
  });

  it("says what to look for when it knows only the brand", () => {
    const answer = desk.ask("what about a fluval 507");
    expect(answer.headline).toBe(say.products.unknown("Fluval"));
    expect(whole(answer)).toMatch(/Look for a flow of/);
    expect(answer.verdict).toBe("info");
  });

  it("does not wait for the products on a page without them", () => {
    expect(goodsIn({ ...desk.kb, products: [] }, "purigen", () => false)).toBeNull();
  });
});

describe("whether a thing fits the tank", () => {
  it("judges a filter by its flow, and not by the tank on the box", () => {
    const small = desk.ask("will an aquaclear 20 do");
    const large = desk.ask("will an aquaclear 70 do");
    expect(small.verdict).toBe("no");
    expect(large.verdict).toBe("yes");
    expect(desk.ask("will an aquaclear 70 do", planned()).headline).toMatch(/stronger than/);
    expect(whole(small)).toMatch(/The maker’s claim/);
  });

  it("judges the filter for the tank in the question", () => {
    expect(whole(desk.ask("fluval fx4 too much for 75 gallon"))).toMatch(/empty/);
    expect(desk.ask("tetra whisper for 10 gal").headline).not.toMatch(/air pump/i);
  });

  it("judges a heater by what the tank loses", () => {
    expect(desk.ask("will a 50w heater work").headline).toBe(say.heater.tooWeak(50));
    expect(desk.ask("50w aqueon heater ok").verdict).toBe("no");
    expect(desk.ask("eheim jager 300w too strong", planned()).headline).toMatch(/stronger than/);
  });

  it("judges a kit by the animals that are to live in it", () => {
    expect(desk.ask("fluval spec v betta").verdict).toBe("yes");
    // Ten gallons are small for neons, which Stock calls possible with care.
    expect(desk.ask("aqueon 10 gallon kit neon tetras").verdict).toBe("maybe");
    expect(desk.ask("aqueon 10 gallon kit goldfish").verdict).toBe("no");
  });

  it("ranks no brands", () => {
    expect(whole(desk.ask("eheim 2217 vs fluval 407"))).toContain("I don’t rank brands.");
    expect(desk.ask("api stress coat vs prime").headline).toBe(say.products.sameJob);
  });
});

describe("bottles, food and medicines", () => {
  it("looks at the animals in the tank and in the question", () => {
    expect(desk.ask("is ich-x safe with shrimp").verdict).toBe("no");
    expect(desk.ask("is ich-x ok").headline).toMatch(/^Not in this tank\..*cherry shrimp/);
    expect(desk.ask("can i use seachem cupramine with shrimp").verdict).toBe("no");
    expect(desk.ask("is paraguard ok with loaches").headline).toMatch(/\bloaches\b/);
    expect(desk.ask("is algaefix safe for shrimp").verdict).toBe("no");
  });

  it("promises nothing that the record does not say", () => {
    expect(desk.ask("is purigen safe with shrimp").headline).toBe(
      say.products.noHarmKnown("cherry shrimp"),
    );
    expect(desk.ask("does algaefix hurt plants").verdict).toBe("maybe");
  });

  it("does not let a bottle make a filter ready at once", () => {
    for (const question of [
      "tetra safestart plus can i add fish right away",
      "api quick start add fish same day",
    ])
      expect(desk.ask(question).headline, question).toMatch(/does not make a new filter ready/);
  });

  it("matches a food to the animals that are to eat it", () => {
    expect(desk.ask("is hikari micro pellets good for neons").headline).toMatch(/neon tetras/);
    expect(desk.ask("hikari sinking wafers corydoras").verdict).toBe("yes");
    expect(desk.ask("betta pellets for my tetras").headline).toMatch(/^Feed cardinal tetras/);
  });

  it("names medicines for an illness as examples, and never salt", () => {
    for (const question of [
      "which medicine do i buy for ich",
      "what should i buy to treat ich with shrimp in the tank",
      "best medicine for velvet",
      "what meds for fin rot",
      "what do i dose for ich",
    ]) {
      const text = whole(desk.ask(question));
      expect(text, question).toMatch(/shops sell treatments such as/);
      expect(text, question).toMatch(/Follow the label/);
      expect(text, question).not.toMatch(/example[^.]*salt/i);
    }
  });

  it("never gives a dose of a medicine", () => {
    for (const question of [
      "how much general cure do i need",
      "how much ich-x do i dose",
      "how many drops of ich x",
      "methylene blue dose",
      "how much aquarium salt for ich",
      "salt dip for betta how much",
      "what do i dose for ich",
      "my fish has nitrite poisoning how much salt",
      "camallanus worms treatment",
      "can i use epsom salt for a bloated betta",
    ])
      for (const design of [communityTank(), planned()]) {
        const answer = desk.ask(question, design);
        const said = textsOf(answer).flatMap((text) => text.split(/(?<=[.!?])\s+/));
        expect(said.filter(isDose), question).toEqual([]);
        expect(whole(answer), question).not.toMatch(
          /\d ?(mg|ml|g|drops|teaspoons?) (per|for|in) /i,
        );
      }
    expect(desk.ask("how much general cure do i need").headline).toBe(say.products.dose);
  });

  it("names a product that the library has for each example", () => {
    const text = whole(desk.ask("which medicine do i buy for ich"));
    const examples = desk.kb.products.filter(
      (p) => p.kind === "medicine" && p.treats?.includes("ich"),
    );
    expect(examples.length).toBeGreaterThan(0);
    expect(examples.some((p) => text.includes(p.brand))).toBe(true);
  });
});

describe("a talk about a product", () => {
  it("keeps it in mind for short questions", () => {
    const price = desk.talk(["will an aquaclear 50 do", "how much does it cost"]);
    expect(price.headline).toMatch(/AquaClear 50 costs/);
    const next = desk.talk(["will an aquaclear 50 do", "what about the 70"]);
    expect(next.headline).toMatch(/AquaClear 70/);
    expect(desk.talk(["is ich-x safe with shrimp", "what about snails"]).headline).toMatch(
      /Ich-X can harm snails/,
    );
  });

  it("lets go of it when the next question names something else", () => {
    const answer = desk.talk(["is ich-x safe with shrimp", "can i add 6 neon tetras"]);
    expect(answer.topic.intent).toBe("add");
  });
});

describe("the reader's units", () => {
  // Grains of sand and gravel are sold by the millimetre in the US too.
  const METRIC_UNIT = /\b\d[\d.,]* ?(litres?|L|cm|°C)\b/;

  it("has no litres or centimetres in a headline for readers in the US", () => {
    for (const { headline } of BASICS) expect(inUnits(headline, US)).not.toMatch(METRIC_UNIT);
    for (const question of [
      "how big a tank should a beginner get",
      "what can i put in a 5 gallon",
      "how deep should my substrate be",
      "how much water should i change",
      "what temperature for bettas",
      "what size tank for plecostomus",
      "how far from the top should i fill it",
      "tidal 55 flow rate",
      "aqueon 10 gallon kit neon tetras",
    ]) {
      const { headline } = american.ask(question);
      expect(headline, question).not.toMatch(METRIC_UNIT);
    }
  });

  it("leaves no volume without its unit, which would read as gallons", () => {
    for (const { headline } of BASICS)
      if (/\d ?litres?\b/.test(headline))
        expect(headline).not.toMatch(/\b(above|below|under|over) \d+(?! ?(litres?|%))\b/);
  });

  it("gives the flow of a filter in gallons", () => {
    const filter = product(/AquaClear 50/);
    expect(filter.ratedLph).toBeGreaterThan(0);
    expect(american.ask("what is the aquaclear 50 flow rate").headline).toMatch(/gal an hour/);
  });
});

import { beforeAll, describe, expect, it } from "vite-plus/test";
import { advisorCopy as say } from "../copy/advisor";
import { loadKb } from "../data";
import { textsOf } from "./context";
import { isDose, withoutOpenDose } from "./doses";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import type { Answer } from "./types";
import { readWritten } from "./written";

/** Questions as people typed them, which once had a wrong or a dangerous answer. */

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const whole = (answer: Answer): string => textsOf(answer).join("\n");
const choices = (answer: Answer): string[] => (answer.choices ?? []).map((c) => c.label);
const bare = () => communityTank({ livestock: [], plants: [] });
const shrimpOnly = () =>
  communityTank({
    livestock: [{ id: "l1", speciesId: "cherry-shrimp", count: 10 }] as never,
    plants: [],
  });
const goldfish = () =>
  communityTank({
    livestock: [{ id: "l1", speciesId: "fantail-goldfish", count: 3 }] as never,
    plants: [],
  });

describe("medicines", () => {
  it("knows what the bottles are made of, and takes malachite green for no stone", () => {
    const answer = desk.ask("does malachite green kill shrimp");
    expect(answer.headline).toMatch(/^Malachite green can harm .*shrimp\.$/);
    expect(answer.severity).toBe("warn");
    expect(answer.topic.materials).toEqual([]);
    expect(desk.ask("is formalin dangerous", shrimpOnly()).headline).toMatch(/can harm/);
    const dose = desk.ask("dose of praziquantel");
    expect(dose.headline).toBe(say.products.dose);
    expect(textsOf(dose).filter(isDose)).toEqual([]);
  });

  it("goes on about the medicine in the next question", () => {
    const snails = desk.talk(["does malachite green kill shrimp", "what about snails"]);
    expect(snails.topic.intent).toBe("product");
    expect(snails.actions.map((a) => a.type)).not.toContain("add-species");
  });

  it("hears of the shrimp that the question only mentions", () => {
    for (const question of [
      "my fish has white spots and i have shrimp, what medicine",
      "i have cherry shrimp and my betta has ich what do i buy",
    ]) {
      const answer = desk.ask(question, bare());
      expect(answer.headline, question).toMatch(/separate tank.*shrimp/);
      expect(whole(answer), question).not.toMatch(/coppersafe|cupramine/i);
    }
  });

  it.each([
    "can i mix kanaplex and metroplex",
    "can i use pimafix and melafix together",
    "can i use 2 medicines at the same time",
    "can i use ich-x and salt together",
  ])("never agrees to two medicines at once: %s", (question) => {
    const { verdict, headline } = desk.ask(question);
    expect([verdict, headline]).toEqual(["no", say.medicines.mixing]);
  });

  it("does not call two medicines for different illnesses the same", () => {
    expect(desk.ask("maracyn or maracyn two").headline).toBe(say.products.otherIllnesses);
  });

  it("says when carbon goes back in", () => {
    for (const question of [
      "how long do i leave carbon out after medicine",
      "should i leave the carbon in with medicine",
    ])
      expect(desk.ask(question).headline, question).toBe(say.medicines.carbonOut);
  });

  it("treats a snail that lies still after a copper medicine as poisoned", () => {
    const tank = communityTank({
      livestock: [{ id: "l1", speciesId: "nerite-snail", count: 2 }] as never,
    });
    const answer = desk.ask("i put coppersafe in my tank and now my snail is not moving", tank);
    expect(answer.headline).toMatch(/copper poisoning/);
    expect(answer.steps?.[0].text).toMatch(/^Stop dosing/);
  });

  it("warns about snails before a remedy for planaria", () => {
    expect(desk.ask("is no planaria safe for snails").headline).toBe(say.medicines.planaria);
  });

  it("gives no amount of peroxide for the tank", () => {
    for (const question of ["black beard algae everywhere", "how do i get rid of cyanobacteria"])
      expect(whole(desk.ask(question)), question).not.toMatch(/\b\d+ ?ml\b/i);
  });

  it("gives no amount of clove oil", () => {
    for (const question of ["is clove oil ok to put a fish down", "how do i put my fish to sleep"])
      expect(whole(desk.ask(question)), question).not.toMatch(/\bml per\b/i);
  });

  it("knows the dose of every medicine in the library, in any spoon", async () => {
    const kb = await loadKb();
    const medicines = kb.products.filter(({ kind }) => kind === "medicine");
    for (const { name } of medicines)
      for (const amount of ["5 ml", "2 drops", "One capful", "Two tablets", "1 packet"])
        expect(isDose(`${amount} of ${name} for each 40 litres.`), `${amount} ${name}`).toBe(true);
    expect(isDose("Add a tablespoon of Epsom salt.")).toBe(true);
    for (const fine of [
      "Add 5 ml of conditioner.",
      "Use a drop checker.",
      "Fix a drop-in cartridge.",
    ])
      expect(isDose(fine), fine).toBe(false);
  });

  it("holds an amount back until the sentence is whole", () => {
    expect(withoutOpenDose("Test the water. Add 5 ml")).toBe("Test the water. Add");
    expect(withoutOpenDose("Change 30% of the water")).toBe("Change 30% of the water");
    const begun = readWritten("verdict: info\nFollow the label.\n- Give 20 mg of metro", false);
    expect(JSON.stringify(begun)).not.toMatch(/20 mg/);
  });
});

describe("names that mean several animals", () => {
  it("asks which crab it is", () => {
    for (const question of [
      "can i put a crab in with the fish",
      "can i put a crab with my betta",
    ]) {
      const answer = desk.ask(question);
      expect([answer.verdict, answer.headline], question).toEqual(["maybe", say.labels.crab]);
      expect(answer.actions, question).toEqual([]);
      expect(choices(answer), question).toContain("Fiddler crabs");
    }
    expect(desk.ask("can i keep a red claw crab").headline).not.toBe(say.labels.crab);
  });

  it("says that the pleco in the shop is mostly the large one", () => {
    for (const question of ["can we have a pleco", "how big do plecos get"])
      expect(whole(desk.ask(question)), question).toMatch(/Most sell the common pleco/);
  });
});

describe("questions that turn the answer round", () => {
  it.each([
    "will angelfish eat my cherry shrimp",
    "does ich-x kill shrimp",
    "will goldfish eat cherry shrimp",
  ])("does not say no to a harm that is real: %s", (question) => {
    const { verdict, headline } = desk.ask(question);
    expect(verdict).toBe("info");
    expect(headline).not.toMatch(/^(No|Not)\b/);
  });

  it("still says no where somebody asks for leave", () => {
    expect(desk.ask("can i use ich-x with cherry shrimp").verdict).toBe("no");
  });

  it("does not say yes to a heater that is too strong", () => {
    for (const question of ["can a 300 watt heater boil my fish", "is a 1000w heater too much"])
      expect(desk.ask(question).headline, question).not.toMatch(/^Yes/);
  });

  it("does not say no to whether a betta needs a filter", () => {
    expect(desk.ask("do i need a filter for a betta").headline).toMatch(/^Animals need a filter/);
  });
});

describe("the tank that is meant", () => {
  it("takes a kit for a tank of its own", () => {
    for (const question of [
      "is a 5 gallon kit from petco ok for a goldfish",
      "can 2 goldfish live in a 10 gallon kit",
    ]) {
      const answer = desk.ask(question, goldfish());
      expect(answer.verdict, question).toBe("no");
      expect(answer.headline, question).toMatch(/too small for (fantail )?goldfish\.$/);
    }
  });

  it("finds the kit by its gallons", () => {
    const answer = desk.ask("how many fish in the 29 gallon aqueon kit");
    expect(answer.topic.products).toEqual(["aqueon-led-29-gallon-kit"]);
  });

  it("offers no button for company that the animals of this tank would eat", () => {
    const answer = desk.ask("what fish goes with pearl gourami", goldfish());
    expect(whole(answer)).toContain(say.suggest.apart.split(". ")[0]);
    expect(answer.actions.map((a) => a.type)).not.toContain("add-species");
  });

  it("names the animal that the question is about when it needs a lid", () => {
    expect(desk.ask("do i need a lid for hatchetfish").headline).toMatch(/hatchetfish can jump/);
  });
});

describe("things that are not for the tank", () => {
  it.each([
    ["can i get a snail from the pond", "caughtOutside"],
    ["i caught some minnows in the river can they live with my tetras", "caughtOutside"],
    ["can i use a plastic storage box as a tank", "storageBox"],
    ["can i use feeder goldfish", "feederFish"],
  ] as const)("%s", (question, label) => {
    expect(desk.ask(question).headline).toBe(say.labels[label]);
  });

  it("keeps house plants out of the water", () => {
    expect(desk.ask("can i plant a spider plant underwater").verdict).toBe("no");
    expect(desk.ask("can i keep peace lily with my betta").headline).toMatch(/only its roots/i);
  });

  it("says no when a bottle is to take the place of cycling", () => {
    expect(desk.ask("can i skip cycling if i use tetra safestart").verdict).toBe("no");
  });
});

describe("shopping", () => {
  it("names only filters for the money, and only ones that suit the tank", () => {
    const answer = desk.ask("best filter under $50");
    const named = answer.actions.flatMap((a) => (a.type === "open" ? [a.id] : []));
    for (const id of named) expect(desk.kb.productsById.get(id)?.priceUsd[0]).toBeLessThan(51);
    expect(desk.ask("heater under $1").verdict).toBe("no");
  });

  it("says which of two brands would do, and not that either would", () => {
    const tank = communityTank();
    expect(desk.ask("aquaclear 20 or fluval 307", tank).headline).not.toMatch(/^Either/);
  });
});

describe("an ornament after an illness", () => {
  it("answers about the ornament, and not about the illness of the question before", () => {
    for (const question of [
      "is a castle safe for my betta",
      "is driftwood safe for my betta",
      "is this decoration ok for shrimp",
    ]) {
      const after = desk.talk(["my betta has white spots and i have shrimp", question]);
      expect(after.topic?.intent, question).toBe("material");
      expect(after.headline, question).toBe(desk.ask(question).headline);
    }
  });
});

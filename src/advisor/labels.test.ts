import { beforeAll, describe, expect, it } from "vite-plus/test";
import { advisorCopy as say } from "../copy/advisor";
import { textsOf } from "./context";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import type { Answer } from "./types";

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const plan = () => communityTank({ status: "planning", startedAt: null });
const whole = (answer: Answer): string => textsOf(answer).join("\n");
const choices = (answer: Answer): string[] => (answer.choices ?? []).map((c) => c.label);
const pages = (answer: Answer): string[] =>
  answer.actions.flatMap((a) => (a.type === "open-page" ? [`${a.page}#${a.hash ?? ""}`] : []));

describe("names on shop labels", () => {
  it("takes plecostomus for the common pleco, and offers the small one", () => {
    for (const question of ["plecostomus", "Can I keep a plecostomus?", "plecostomus for algae"]) {
      const answer = desk.ask(question);
      expect(whole(answer), question).toMatch(/mostly means the common pleco/);
      expect(choices(answer), question).toContain("Bristlenose pleco");
    }
    expect(desk.ask("Can I keep a plecostomus?").verdict).toBe("no");
    expect(desk.ask("would a pleco fit").headline).toMatch(/bristlenose/);
  });

  it("warns that an algae eater may be the Chinese one", () => {
    for (const question of ["algae eater", "algae eaters", "algae eater for 29 gallon"])
      expect(desk.ask(question).headline, question).toBe(say.labels.algaeEater);
    expect(desk.ask("siamese algae eater").headline).toMatch(/Siamese algae eaters/);
  });

  it("asks which cichlids they are", () => {
    for (const question of ["Assorted African cichlids", "mixed african cichlids in my tank"])
      expect(desk.ask(question).headline, question).toBe(say.labels.cichlids);
  });

  it("keeps hermit crabs out of the water", () => {
    for (const question of ["hermit crab", "Can I add a hermit crab?", "hermit crabs with betta"]) {
      const answer = desk.ask(question);
      expect(answer.verdict, question).toBe("no");
      expect(answer.headline, question).toBe(say.labels.hermit);
    }
  });

  it("knows other names for the yoyo loach and the false julii", () => {
    for (const question of ["can i add a yo-yo botia", "can i put a pair of yo-yo botia in"])
      expect(desk.ask(question).headline, question).toMatch(/yoyo loaches/);
    expect(whole(desk.ask("julii cory"))).toContain("three-stripe corydoras");
  });

  it("asks about an animal that it knows only in part, and never says yes", () => {
    for (const question of ["moon crab", "can i add a moon crab", "can i add a jellybean goby"]) {
      const answer = desk.ask(question);
      expect(answer.verdict, question).toBe("info");
      expect(answer.headline, question).toMatch(/^I don’t know an animal called/);
      expect(
        answer.actions.some((a) => a.type === "add-species"),
        question,
      ).toBe(false);
    }
  });
});

describe("plants that drown", () => {
  it("says so, and offers ones that live under water", () => {
    for (const [question, verdict] of [
      ["can i put lucky bamboo in my aquarium", "maybe"],
      ["pothos in aquarium", "maybe"],
      ["peace lily roots in tank", "maybe"],
      ["aluminum plant aquarium", "no"],
    ] as const) {
      const answer = desk.ask(question);
      expect(answer.verdict, question).toBe(verdict);
      expect(whole(answer), question).toMatch(/These live under water/);
    }
  });

  it("adds none of them to the tank", () => {
    const drowning = new Set(desk.kb.plants.filter((p) => p.underwater).map((p) => p.id));
    expect(drowning.size).toBeGreaterThan(0);
    for (const plant of desk.kb.plants.filter((p) => p.underwater)) {
      const added = desk
        .ask(`can i add ${plant.name}`)
        .actions.flatMap((a) => (a.type === "add-plant" ? [a.plantId] : []));
      expect(
        added.filter((id) => drowning.has(id)),
        plant.name,
      ).toEqual([]);
    }
  });
});

describe("what to buy, and when to be reminded", () => {
  it("gives the list of the planned tank in trips", () => {
    for (const question of [
      "give me a shopping list",
      "shoping list",
      "what do i need to buy",
      "what do I still need to buy",
      "what should I buy at the store",
      "what do i need to get from petsmart",
    ]) {
      const answer = desk.ask(question, plan());
      expect(answer.sections?.length, question).toBeGreaterThan(1);
      expect(pages(answer), question).toContain("plan#shopping");
    }
  });

  it("leads to the calendar on the plan", () => {
    for (const question of ["remind me to change the water", "put it in my calendar"]) {
      const answer = desk.ask(question);
      expect(answer.headline, question).toBe(say.reminders.calendar);
      expect(pages(answer), question).toContain("plan#jobs");
    }
    // A tank that is still a plan has no button for it.
    const answer = desk.ask("remind me to change the water", plan());
    expect(whole(answer)).toMatch(/once your tank is running/);
  });
});

describe("what shops sell, and how animals breed", () => {
  it("says whether chain shops have an animal", () => {
    for (const level of ["chain", "specialist", "order"] as const) {
      const species = desk.kb.species.find(
        (s) => s.soldAt === level && /^[A-Z][a-z]+ [a-z]+$/.test(s.name),
      );
      if (!species) continue;
      const answer = desk.ask(`does petsmart sell ${species.name}`);
      expect(answer.topic.animals?.[0]?.id, species.name).toBe(species.id);
      expect(answer.verdict, species.name).toBe(level === "chain" ? "yes" : "maybe");
    }
    for (const question of ["glass catfish petco", "where can i buy a pea puffer"])
      expect(whole(desk.ask(question)), question).toContain(say.sold.call);
  });

  it("does not take the shop for a part of the name", () => {
    expect(desk.ask("can i keep a vampire pleco from petsmart").headline).toMatch(/vampire plecos/);
  });

  it("tells how an animal breeds from its record", () => {
    for (const question of [
      "how do bettas breed",
      "kribensis breeding",
      "how do corydoras lay eggs",
    ]) {
      const answer = desk.ask(question);
      const species = desk.kb.speciesById.get(answer.topic.animals?.[0]?.id ?? "");
      expect(species?.breedingMethod, question).toBeDefined();
      expect(whole(answer), question).toContain(
        say.care.breedingMethod[species?.breedingMethod ?? "egg-scatterer"],
      );
    }
    expect(desk.ask("guppies keep breeding how do i stop it").headline).toMatch(/Keep only/);
  });
});

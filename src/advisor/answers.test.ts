import { beforeAll, describe, expect, it } from "vite-plus/test";
import { advisorCopy as say } from "../copy/advisor";
import { calmOutlet } from "../copy/flow";
import { MOST_TRIED } from "../domain/additions";
import { budget } from "../domain/budget";
import { saltDose } from "../domain/calculators";
import { waterChangeFor } from "../domain/chemistry";
import { waterLitres } from "../domain/geometry";
import { DIRT_ID } from "../domain/substrate";
import { toxinResponse } from "../domain/toxins";
import type { TankDesign, WaterTest } from "../domain/types";
import { fmtLength, fmtVolume, METRIC } from "../domain/units";
import { applyAction } from "./apply";
import { leadWith, point, reason, textsOf } from "./context";
import { answerLocally } from "./engine";
import { communityTank, openDesk, TODAY } from "./fixtures";
import type { Desk } from "./fixtures";
import { suggestQuestions } from "./suggestions";
import type { AdvisorAction, Answer } from "./types";

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const texts = textsOf;
const stepsOf = (a: Answer): string[] => (a.steps ?? []).map((step) => step.text);
const sectionOf = (a: Answer, title: string): string[] =>
  (a.sections?.find((section) => section.title === title)?.points ?? []).map((p) => p.text);
const actionOf = <T extends AdvisorAction["type"]>(a: Answer, type: T) =>
  a.actions.find((x): x is Extract<AdvisorAction, { type: T }> => x.type === type);
const measured = (values: Partial<WaterTest>): WaterTest[] => [
  { id: "t1", at: "2026-06-14T12:00:00.000Z", ...values },
];

describe("numbers", () => {
  it("compares the stocking level before and after", () => {
    const { stocking, preview } = desk.ask("Can I add 6 cardinal tetras?");
    expect(stocking?.after).toBeGreaterThan(stocking?.before ?? Infinity);
    expect(preview).toEqual({ speciesId: "cardinal-tetra", count: 6 });
  });

  it("leaves the stocking level to the figures, so that it is told once", () => {
    for (const question of [
      "Can I add 6 angelfish?",
      "Can I add 6 cardinal tetras?",
      "How many neon tetras can I add?",
      "Can bettas live with neon tetras?",
      "What if I remove the cardinal tetras?",
      "Is anything wrong with my tank?",
    ]) {
      const answer = desk.ask(question);
      expect(answer.stocking, question).toBeDefined();
      expect([answer.headline, ...texts(answer)].join(" "), question).not.toMatch(/\d%/);
    }
  });

  it("leads with who would be eaten", () => {
    const { headline, reasons } = desk.ask("Can I add 6 angelfish?");
    expect(headline).toMatch(/^No\..*eat cherry shrimp\.$/);
    expect(reasons[0].severity).toBe("stop");
  });

  it("takes a total as a total", () => {
    const more = actionOf(desk.ask("can I have 24 cardinal tetras"), "add-species");
    expect(more).toMatchObject({ speciesId: "cardinal-tetra", count: 6 });
    expect(desk.ask("can I have 12 cardinal tetras").headline).toBe(
      say.animals.already("18 cardinal tetras"),
    );
  });

  it("never offers more animals than it says will fit", () => {
    const answer = desk.ask("How many neon tetras can I add?");
    const offer = actionOf(answer, "add-species");
    expect(offer?.count).toBeLessThanOrEqual(Number(/\d+/.exec(answer.headline)?.[0]));
    expect(desk.ask(`Can I add ${offer?.count} neon tetras?`).verdict).not.toBe("no");
  });

  it("speaks the reader's units", () => {
    const prefs = { volume: "gal", length: "in", temp: "F", currency: "USD" } as const;
    const ask = (question: string): Answer =>
      answerLocally(question, communityTank(), desk.kb, [], { prefs, now: TODAY });
    expect(ask("how big is my tank").headline).toMatch(/48 gal/);
    expect(ask("What temperature should my tank be?").headline).toMatch(/77 °F/);
    expect(texts(ask("How much water should I change?"))).toContain(
      say.water.changeHow("77 °F", "3 °F"),
    );
    expect(texts(ask("can I raise the temperature to 28"))).toContain(
      say.temperature.slowly("1 °F"),
    );
    expect(texts(ask("how deep should the substrate be"))).toContain(
      say.substrate.depthRooted(fmtLength(5, prefs)),
    );
  });

  it("says at least when it stopped counting before the tank was full", () => {
    const answer = desk.ask("How many cherry shrimp can I add?");
    expect(answer.headline).toBe(say.animals.mostAtLeast(`${MOST_TRIED} more cherry shrimp`));
    expect(desk.ask(`Can I add ${MOST_TRIED + 1} cherry shrimp?`).verdict).toBe("yes");
  });

  it("works a tank of another size through without offering to change this one", () => {
    const answer = desk.ask("what fish can live in a 20 litre tank");
    expect(texts(answer)).toContain(say.common.otherTank("20 L"));
    expect(answer.actions.every((a) => a.type === "open" || a.type === "open-page")).toBe(true);
  });
});

describe("animals", () => {
  it("offers something that fits in place of an animal that does not", () => {
    const answer = desk.ask("can i put an oscar in my tank");
    const offers = answer.actions.filter((a) => a.type === "add-species");
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.every((a) => a.type === "add-species" && a.speciesId !== "oscar")).toBe(true);
  });

  it("offers no number to add while the water is not safe, even when fewer would fit", () => {
    const question = "Can I add 60 neon tetras?";
    const fine = desk.ask(question);
    expect(actionOf(fine, "add-species")).toBeDefined();
    const toxic = desk.ask(
      question,
      communityTank({ tests: measured({ ammonia: 1, nitrite: 0 }) }),
    );
    expect(toxic.verdict).toBe("no");
    expect(actionOf(toxic, "add-species")).toBeUndefined();
    const most = Number(/(\d+)\.$/.exec(fine.headline)?.[1]);
    expect(fine.headline).toBe(say.animals.noTooMany("60 neon tetras", most, {}));
    expect(toxic.headline).toBe(say.animals.noTooMany("60 neon tetras", most, { later: true }));
  });

  it("says which species it took a loose name for, and offers the others", () => {
    const answer = desk.ask("would a pleco fit");
    expect(texts(answer)).toContain(say.common.assumedKind("plecos", "bristlenose plecos"));
    expect(answer.choices?.length).toBeGreaterThan(1);
  });

  it("does not offer other species when the answer would be the same for all", () => {
    const cycling = communityTank({ status: "cycling", startedAt: "2026-06-01T00:00:00.000Z" });
    const answer = desk.ask("would a pleco fit", cycling);
    expect(answer.headline).toBe(say.animals.yesWait(`${say.animals.cycling}.`));
    expect(answer.choices).toBeUndefined();
  });

  it("holds new animals back while ammonia shows", () => {
    const tank = communityTank({ tests: measured({ ammonia: 1, nitrite: 0 }) });
    for (const question of [
      "Can I add 6 cardinal tetras?",
      "How many cardinal tetras can I add?",
      "how many more fish can I have",
      "What should I add next?",
      "swap the harlequin rasboras for ember tetras",
    ]) {
      const answer = desk.ask(question, tank);
      expect(answer.verdict, question).toMatch(/maybe|info/);
      expect(texts(answer)[0], question).toBe(say.water.changeNow(50, "77 L"));
      expect(actionOf(answer, "water-change")?.percent, question).toBe(50);
      expect(actionOf(answer, "add-species"), question).toBeUndefined();
      expect(actionOf(answer, "swap-species"), question).toBeUndefined();
    }
  });

  it("still sends the keeper to the water when the animals do not fit", () => {
    const tank = communityTank({ tests: measured({ ammonia: 1, nitrite: 0 }) });
    const answer = desk.ask("Can I add 2 oscars?", tank);
    expect(answer.verdict).toBe("no");
    expect(texts(answer)).toContain(say.water.changeNow(50, "77 L"));
    expect(actionOf(answer, "water-change")?.percent).toBe(50);
    expect(actionOf(answer, "add-species")).toBeUndefined();
  });

  it("asks for the tests that are missing before animals go in", () => {
    const question = "Can I add 6 cardinal tetras?";
    const half = communityTank({ tests: measured({ ammonia: 0 }) });
    const clear = communityTank({ tests: measured({ ammonia: 0, nitrite: 0 }) });
    expect(texts(desk.ask(question))[0]).toBe(say.animals.testFirst(["ammonia", "nitrite"]));
    expect(texts(desk.ask(question, half))[0]).toBe(say.animals.testFirst(["nitrite"]));
    expect(texts(desk.ask(question, clear))).not.toContain(say.animals.testFirst(["nitrite"]));
  });

  it.each([
    ["can i add a silver arowana", "silver arowanas"],
    ["how many convict cichlids can i keep", "convict cichlids"],
    ["tell me about red eared sliders", "red-eared sliders"],
    ["swap the pearl gouramis for a jack dempsey", "Jack Dempseys"],
    ["can assassin snails live with cherry shrimp", "assassin snails"],
  ])("points to the law: %s", (question, animals) => {
    const note = say.common.law(animals);
    const told = desk.ask(question).reasons.find((r) => r.text === note);
    expect(told?.detail).toContain(say.common.lawAnimals);
  });

  it.each([
    ["can i add cabomba", "green cabomba", /EU/],
    ["can i add water lettuce", "water lettuce", /Florida/],
    ["can i add dwarf hygrophila", "dwarf hygrophila", /noxious weed/],
    ["can i add water hyacinth", "water hyacinth", /European Union/],
  ])("quotes the ban on a plant beside its button: %s", (question, plant, ban) => {
    const answer = desk.ask(question);
    expect(actionOf(answer, "add-plant")).toBeDefined();
    const told = answer.reasons.find((r) => r.text === say.common.law(plant));
    expect(told?.detail).toMatch(ban);
    expect(told?.detail).toContain(say.common.lawPlants);
  });

  it("leaves the law out for animals that are free to keep or already here", () => {
    const note = say.common.law("|").split("|")[0];
    for (const question of [
      "Can I add 6 neon tetras?",
      "tell me about cherry shrimp",
      "can i add java fern",
    ])
      expect(texts(desk.ask(question)).some((t) => t.startsWith(note))).toBe(false);
  });

  it("says so when a name was guessed from a misspelling", () => {
    expect(texts(desk.ask("can i add cardnal tertas"))).toContain(
      say.common.corrected("cardinal tetras"),
    );
  });
});

describe("medicines", () => {
  const shrimpOnly = (): TankDesign =>
    communityTank({ livestock: [{ speciesId: "cherry-shrimp", count: 10 }] });

  it.each(["can i use cupramine with my shrimp", "is cupramine safe for shrimp"])(
    "says no to copper: %s",
    (question) => {
      const answer = desk.ask(question, shrimpOnly());
      expect([answer.verdict, answer.headline]).toEqual([
        "no",
        say.medicines.copper("cherry shrimp"),
      ]);
    },
  );

  it.each(["melafix", "stress coat"])(
    "knows %s, and that its record says nothing about shrimp",
    (product) => {
      const answer = desk.ask(`can i use ${product} with my shrimp`, shrimpOnly());
      expect([answer.verdict, answer.headline]).toEqual([
        "maybe",
        say.products.noHarmKnown("cherry shrimp"),
      ]);
      expect(actionOf(answer, "add-species")).toBeUndefined();
    },
  );

  it.each(["iodine", "esha exit", "zorbamax"])(
    "never takes %s for a wish to add animals",
    (product) => {
      const answer = desk.ask(`can i use ${product} with my shrimp`, shrimpOnly());
      expect([say.medicines.notCovered(product), say.basics.medicineShrimp]).toContain(
        answer.headline,
      );
      expect(answer.verdict).not.toBe("yes");
      expect(actionOf(answer, "add-species")).toBeUndefined();
      expect([answer.headline, ...texts(answer)].join(" ")).toMatch(
        /Check the label for copper first\. It can kill/,
      );
    },
  );

  it("knows who suffers from salt", () => {
    const { verdict, headline } = desk.ask("can i put aquarium salt in with my corydoras");
    expect(verdict).toBe("no");
    expect(headline).toMatch(/^Not in this tank\..*corydoras/);
  });
});

describe("a bad water test", () => {
  const toxic = (): TankDesign => communityTank({ tests: measured({ ammonia: 2, nitrite: 1 }) });

  it.each([
    "Is my water safe?",
    "Is my water safe for my fish?",
    "Is my water good?",
    "Is the water ok?",
    "What do my test results mean?",
  ])("answers from the last test: %s", (question) => {
    const answer = desk.ask(question, toxic());
    expect(answer.headline).toBe(say.water.notSafe("2 ppm ammonia and 1 ppm nitrite"));
    expect(actionOf(answer, "water-change")?.percent).toBe(50);
  });

  it("stops the food in every answer", () => {
    for (const question of ["Should I feed my fish today?", "can i feed my cardinal tetras today"])
      expect(desk.ask(question, toxic()).headline, question).toBe(say.water.feedNothing);
    const week = desk.ask("What do I need to do this week?", toxic());
    expect(week.headline).toMatch(/50%/);
    expect(stepsOf(week)[0]).toBe(point(say.water.feedNothing).text);
    expect(sectionOf(week, say.tasks.week).join(" ")).not.toMatch(/feed/i);
  });

  it("does not raise the pH while ammonia is present", () => {
    for (const question of [
      "how do i raise my ph",
      "should i raise the ph to help",
      "can i use baking soda to raise my ph",
    ]) {
      const { headline, verdict } = desk.ask(question, toxic());
      expect(headline, question).toBe(say.water.notWithAmmonia);
      expect(verdict, question).not.toBe("yes");
    }
  });

  it("never calls the water fine because the animals share no range", () => {
    const livestock = [
      { speciesId: "angelfish", count: 2 },
      { speciesId: "common-goldfish", count: 2 },
    ];
    for (const [tempC, fault] of [
      [40, /^A temperature of 40 °C is too high for .*goldfish/],
      [10, /^A temperature of 10 °C is too low for .*angelfish/],
    ] as const) {
      const tests = measured({ ammonia: 0, nitrite: 0, tempC });
      const answer = desk.ask("Is my water safe?", communityTank({ livestock, tests }));
      expect(answer.headline).toMatch(fault);
    }
  });

  it("holds every animal back for a reading that Plan marks", () => {
    for (const values of [{ tempC: 34 }, { ph: 5.2 }, { nitrate: 160 }, { kh: 0 }]) {
      const tank = communityTank({ tests: measured({ ammonia: 0, nitrite: 0, ...values }) });
      const answer = desk.ask("Can I add 6 cardinal tetras?", tank);
      expect(answer.headline, JSON.stringify(values)).toMatch(/^Not yet\. Your last test showed/);
      expect(actionOf(answer, "add-species")).toBeUndefined();
    }
  });
});

describe("a tank without animals", () => {
  const cycling = (): TankDesign =>
    communityTank({
      status: "cycling",
      startedAt: "2026-06-04T00:00:00.000Z",
      livestock: [],
      tests: measured({ ammonia: 2, nitrite: 0.5 }),
    });

  it.each([
    "can i put fish in now",
    "can i add fish today",
    "Can I add my fish now?",
    "0 ammonia 0 nitrite 0 nitrate can i add fish",
    "is my tank cycled ammonia 0 nitrite 0 nitrate 0",
  ])("says not yet: %s", (question) => {
    const { verdict, headline } = desk.ask(question, cycling());
    expect(verdict).toBe("no");
    expect(headline).toMatch(/^Not yet\./);
  });

  it("accounts for plant uptake when a fishless tank reads zero nitrate", () => {
    const answer = desk.ask("ammonia 0 nitrite 0 nitrate 0, is it cycled", cycling());
    expect(texts(answer).join(" ")).toContain(say.water.noNitrate);
  });
});

describe("tap water", () => {
  it("is not a test of the tank", () => {
    const answer = desk.ask("my tap water has nitrate 40");
    expect(answer.headline).toBe(say.water.tapFloor(40));
    expect(actionOf(answer, "record-test")).toBeUndefined();
    expect(actionOf(answer, "set-tap-nitrate")?.ppm).toBe(40);
  });

  it("is no reason to buy a pH product", () => {
    const answer = desk.ask("my tap water has ph 8.4 should i use ph down");
    expect([answer.verdict, answer.headline]).toEqual(["no", say.water.noPhProduct]);
  });
});

describe("a tank that is owned already", () => {
  it("has nothing left to buy, and no plants to take up nitrate", () => {
    const old = communityTank({
      livestock: [{ speciesId: "neon-tetra", count: 10 }],
      plants: [],
      plantLevel: "none",
    });
    const owned = budget(old, desk.kb).oneOff.map((line) => line.id);
    const paid = { ...old, costs: { owned, roomTempC: 18, pricePerKwh: 0.2 } };
    expect(desk.ask("How much does my tank cost to set up?", paid).headline).toBe(
      say.cost.nothingToBuy,
    );
    const said = textsOf(desk.ask("How do I lower nitrate?", paid)).join(" ");
    expect(said).not.toMatch(/plants take up|100% of the waste/);
  });
});

describe("two kinds in one group", () => {
  it("does not take the animal in the tank for the other kind", () => {
    const keeping = (speciesId: string): TankDesign =>
      communityTank({ livestock: [{ speciesId, count: 6 }] });
    for (const [question, kept, meant] of [
      ["Can I add 6 angelfish?", "discus", "angelfish"],
      ["Can I add 6 hatchetfish?", "beckfords-pencilfish", /hatchetfish/],
      ["Can I add 2 koi?", "fantail-goldfish", /koi/],
      ["Can I add 6 danios?", "white-cloud-mountain-minnow", /danio/],
    ] as const) {
      expect(desk.kb.speciesById.has(kept), kept).toBe(true);
      expect(desk.ask(question, keeping(kept)).topic.animals[0].id, question).toMatch(meant);
    }
  });
});

describe("a tank of Malawi cichlids", () => {
  it("is offered only fish from the rift lakes", () => {
    const malawi = communityTank({
      tank: { ...communityTank().tank, lengthCm: 150, widthCm: 50, heightCm: 50, lid: true },
      water: { ...communityTank().water, ph: 8.2, gh: 15, kh: 10 },
      substrateId: "aragonite-sand",
      scene: { ...communityTank().scene, items: [] },
      plants: [],
      plantLevel: "none",
      livestock: [{ speciesId: "electric-yellow-cichlid", count: 6 }],
    });
    for (const question of ["What should I add next?", "What goes well with Malawi cichlids?"]) {
      const offered = desk
        .ask(question, malawi)
        .actions.flatMap((a) => (a.type === "add-species" ? [a.speciesId] : []));
      expect(offered.length, question).toBeGreaterThan(1);
      for (const id of offered)
        expect(desk.kb.speciesById.get(id)?.origin, id).toMatch(/Lake (Malawi|Tanganyika)/);
    }
  });
});

describe("pairs", () => {
  it("offers no animal that the tank cannot take", () => {
    const small = communityTank({
      tank: { ...communityTank().tank, lengthCm: 40, widthCm: 28, heightCm: 28 },
      livestock: [{ speciesId: "betta", count: 1 }],
      plants: [],
    });
    for (const question of [
      "will 5 neon tetras be ok with my betta in here",
      "can clown loaches live with my betta",
      "can i get my betta a friend",
    ]) {
      const answer = desk.ask(question, small);
      expect(answer.headline, question).toMatch(/^No\.|not in this tank|fight their own kind/);
      const offer = actionOf(answer, "add-species");
      if (offer?.type !== "add-species") continue;
      const name = desk.kb.speciesById.get(offer.speciesId)?.name;
      expect(desk.ask(`can i add ${offer.count} ${name}`, small).verdict, name).not.toBe("no");
    }
  });

  it("never names a smaller number than the group they need", () => {
    const { headline } = desk.ask("How many neon tetras can I add?", {
      ...communityTank(),
      tank: { ...communityTank().tank, lengthCm: 60, widthCm: 30, heightCm: 36 },
    });
    expect(headline).toMatch(/^None\./);
  });
});

describe("names", () => {
  const goldfish = (): TankDesign =>
    communityTank({ livestock: [{ speciesId: "fantail-goldfish", count: 3 }] });

  it("takes a bare name for the animals in the tank", () => {
    for (const question of [
      "how many more goldfish can i add",
      "how much should i feed my goldfish",
    ])
      expect(desk.ask(question, goldfish()).headline, question).toMatch(/fantail/);
  });

  it("knows a place from a fish", () => {
    const answer = desk.ask("can i keep salvinia in texas");
    expect(answer.topic).toMatchObject({ intent: "legal", animals: [] });
  });
});

describe("health", () => {
  const RISKY = /^treat\b|\b(formalin|copper|antibiotics?|salt|peroxide)\b/i;

  it.each([
    "my fish have white spots",
    "My fish are gasping at the surface",
    "betta is not eating",
    "my shrimp are dying",
    "there is a cotton like growth on my fish",
    "my fish is swimming upside down",
  ])("starts with a safe step and names a vet: %s", (question) => {
    const answer = desk.ask(question);
    expect(stepsOf(answer)[0]).not.toMatch(RISKY);
    expect(sectionOf(answer, say.health.seeVet).length).toBeGreaterThan(0);
  });

  it("puts air first for fish at the surface, whatever else is mentioned", () => {
    const answer = desk.ask("My fish are gasping and ammonia is high, what do I do?");
    expect(answer.headline).toBe(say.health.act("gasping at the surface", say.health.when.now));
    expect(stepsOf(answer)[0]).toMatch(/air/);
  });

  // Of every urgency and kind, each with the words of its first step and whether a vet has a part in it.
  it.each([
    ["my fish are gasping at the surface", /airstone/, true],
    ["ich", /^Test ammonia/, true],
    ["fin rot", /^Test ammonia/, true],
    ["ammonia poisoning", /^Test ammonia/, false],
    ["cloudy water", /^Test ammonia/, false],
    ["green water", /^Test ammonia/, false],
    ["black beard algae", /^Cut off/, false],
    ["my fish is lying on its side", /^Test the water/, true],
    ["columnaris", /hospital tank/, true],
    ["velvet disease", /torch/, true],
    ["dropsy", /^Test ammonia/, true],
    ["how do I get rid of snails", /^Cut feeding/, false],
    ["my heater is stuck on", /^Switch the heater off/, false],
  ])("gives the steps first, then the causes: %s", (question, first, vet) => {
    const answer = desk.ask(question);
    const { steps = [], sections = [] } = answer;
    expect(answer.topic.intent).toMatch(/health|algae/);
    expect(steps.length).toBeGreaterThan(2);
    expect(steps[0].text).toMatch(first);
    // A step that can do harm never stands before one that cannot.
    const firstRisky = steps.findIndex((step) => RISKY.test(step.text));
    if (firstRisky >= 0)
      expect(steps.slice(firstRisky).every((step) => RISKY.test(step.text))).toBe(true);
    expect(sections[0].title).toBe(say.health.why);
    const namesVet = /\bvet\b/.test(texts(answer).join(" "));
    expect(namesVet).toBe(vet);
    // Unless one of the steps is to call a vet, there is a heading for it, and it comes last.
    if (vet && !stepsOf(answer).some((text) => /\bvet\b/.test(text)))
      expect(sections.at(-1)?.title).toBe(say.health.seeVet);
  });

  it("goes by the instruction of a step and not by its explanation", () => {
    const steps = stepsOf(desk.ask("how do I treat ich"));
    const at = (pattern: RegExp): number => steps.findIndex((text) => pattern.test(text));
    expect(at(/airstone/)).toBeLessThan(at(/^Treat all/));
    expect(at(/activated carbon/)).toBeLessThan(at(/^Treat all/));
  });

  it("leaves out steps for gear and animals that this tank does not have", () => {
    const tank = communityTank();
    const gassed = { ...tank, equipment: { ...tank.equipment, co2: "injected" as const } };
    const plain = { ...tank, equipment: { ...tank.equipment, co2: "none" as const } };
    const gasping = "my fish are gasping at the surface";
    expect(stepsOf(desk.ask(gasping, gassed)).join()).toMatch(/Turn off CO2/);
    expect(stepsOf(desk.ask(gasping, plain)).join()).not.toMatch(/CO2/);
    expect(stepsOf(desk.ask(`${gasping} since I added CO2`, plain)).join()).toMatch(/CO2/);

    const buoyancy = "how do I treat swim bladder disease";
    const advice = (design: TankDesign) => JSON.stringify(desk.ask(buoyancy, design).sections);
    expect(advice(plain)).not.toMatch(/For goldfish/);
    const pond = { ...plain, livestock: [{ speciesId: "fantail-goldfish", count: 2 }] };
    expect(advice(pond)).toMatch(/For goldfish/);
  });

  it("marks how urgent a problem is, in the way water tests do", () => {
    expect(desk.ask("my fish are gasping at the surface").severity).toBe("stop");
    expect(desk.ask("how do I treat ich").severity).toBe("warn");
    expect(desk.ask("black beard algae").severity).toBeUndefined();
    expect(desk.ask("what does nitrite 2 mean").severity).toBe("stop");
    expect(desk.ask("how do I raise my ph").severity).toBeUndefined();
  });

  it("calls a description a likeness and a name by its name", () => {
    expect(desk.ask("my fish have white spots").headline).toBe(
      say.health.looksLike("ich", say.health.when["act-today"]),
    );
    expect(desk.ask("how do I treat ich").headline).toBe(
      say.health.act("ich", say.health.when["act-today"]),
    );
  });

  it("does not blame small pests for a fish that lies on its side", () => {
    const { choices = [] } = desk.ask("my fish is lying on its side");
    expect(choices.map((c) => c.label)).not.toContain("Scuds");
  });

  it("answers about the water when asked what water the animals need", () => {
    expect(desk.ask(say.ask.parameters).topic.intent).toBe("parameter");
  });

  it("sends nobody to a vet for a plant", () => {
    for (const question of ["my plants are melting", "my anubias leaves are turning yellow"])
      expect(texts(desk.ask(question))).not.toContain(say.health.vet);
  });

  it("lists the likely causes when several fit", () => {
    expect(desk.ask("my gourami has a fat belly").choices?.length).toBe(3);
  });
});

describe("water", () => {
  it("answers for every value in one message and saves them all", () => {
    const answer = desk.ask("ammonia 0.5, nitrite 2, nitrate 40, ph 7.4");
    const all = [answer.headline, ...texts(answer)].join(" ");
    for (const value of ["0.5 ppm", "2 ppm", "40 ppm", "pH of 7.4"]) expect(all).toContain(value);
    expect(actionOf(answer, "record-test")?.test).toEqual({
      ammonia: 0.5,
      nitrite: 2,
      nitrate: 40,
      ph: 7.4,
    });
  });

  it("keeps values of tests with similar names apart", () => {
    expect(actionOf(desk.ask("nitrate is 10 and nitrite 0"), "record-test")?.test).toEqual({
      nitrate: 10,
      nitrite: 0,
    });
  });

  it("does not mistake a wish for a measurement", () => {
    expect(desk.ask("can I raise the temperature to 28").topic.intent).toBe("temperature");
    expect(desk.ask("can I keep 6 discus at ph 8").topic.intent).toBe("add");
  });

  it("uses the latest test when it is recent", () => {
    const answer = desk.ask(
      "When can I add fish?",
      communityTank({ tests: measured({ ammonia: 0.5, nitrite: 0.5 }) }),
    );
    expect(answer.verdict).toBe("no");
    expect(actionOf(answer, "water-change")?.percent).toBe(50);
  });

  it("asks for a quarter of the water and less food at a trace, and for half with no food above it", () => {
    const [trace, high] = [0.1, 1].map((nitrite) => desk.ask(`my nitrite is ${nitrite}`));
    expect(actionOf(trace, "water-change")?.percent).toBe(25);
    expect(texts(trace)).toContain(say.water.feedLessNow);
    expect(actionOf(high, "water-change")?.percent).toBe(50);
    expect(texts(high)).toContain(say.water.feedNothing);
  });

  it("takes a filter for ready only when both readings are clear and animals make waste", () => {
    const ask = (values: Partial<WaterTest>, patch: Partial<TankDesign> = {}): Answer =>
      desk.ask("When can I add fish?", communityTank({ tests: measured(values), ...patch }));
    expect(ask({ ammonia: 0, nitrite: 0 })).toMatchObject({
      verdict: "yes",
      headline: say.cycle.ready,
    });
    expect(ask({ ammonia: 0, nitrite: 0 }, { livestock: [] })).toMatchObject({
      verdict: "maybe",
      headline: say.cycle.readyEmpty,
    });
    const half = ask({ ammonia: 0 });
    expect(half).toMatchObject({ verdict: "maybe", headline: say.cycle.readyIf(["nitrite"]) });
    expect(texts(half)).toContain(say.cycle.lastTest("0", null));
  });

  it("does not let a newer test of something else hide ammonia", () => {
    const tests = [
      ...measured({ ammonia: 1 }),
      { id: "t2", at: "2026-06-15T08:00:00.000Z", nitrate: 10 },
    ];
    const answer = desk.ask("When can I add fish?", communityTank({ tests }));
    expect(answer.verdict).toBe("no");
    expect(texts(answer)).toContain(say.cycle.lastTest("1", null));
  });

  it("binds ammonia before a large change of acidic water", () => {
    const trapped = communityTank({ tests: measured({ ammonia: 6, nitrite: 0, ph: 6.4 }) });
    for (const answer of [
      desk.ask("ammonia is 6 and ph is 6.4"),
      desk.ask("my ammonia is high", trapped),
    ]) {
      expect(texts(answer).slice(0, 2)).toEqual([
        say.water.bindFirst,
        say.water.smallChanges(10, "15 L"),
      ]);
      expect(actionOf(answer, "water-change")?.percent).toBe(10);
    }
    expect(texts(desk.ask("my ammonia is high"))[0]).toBe(say.water.bindIfHigh(5));
    for (const ammonia of [4.9, 5])
      expect(toxinResponse({ ammonia, ph: 6.9, tempC: 25 })?.trapped).toBe(ammonia === 5);
  });

  it("never calls a large change fine while ammonia is trapped or nitrate is very high", () => {
    const trapped = communityTank({ tests: measured({ ammonia: 6, nitrite: 0, ph: 6.4 }) });
    expect(desk.ask("Can I change 50% of the water?", trapped).headline).toBe(say.water.bindFirst);

    const old = communityTank({ tests: measured({ ammonia: 0, nitrite: 0, nitrate: 160 }) });
    const { steps, everyDays } = waterChangeFor(20, {
      nitrate: 160,
      tapNitrate: old.water.tapNitrate,
    });
    const step = say.water.changeNow(
      steps[0],
      fmtVolume((waterLitres(old) * steps[0]) / 100, METRIC),
    );
    for (const question of ["Can I change 50% of the water?", "How do I lower my nitrate?"]) {
      const answer = desk.ask(question, old);
      expect([answer.headline, ...stepsOf(answer)], question).toContain(step);
      expect(texts(answer), question).toContain(say.water.changeRepeat(everyDays));
    }
    expect(desk.ask("Can I change 25% of the water?", old).verdict).toBe("yes");
    expect(desk.ask("Can I change 50% of the water?").headline).toBe(say.water.changeOk(50));
  });

  it("puts the animals first when a tank with animals is still cycling", () => {
    const cycling = { status: "cycling", startedAt: "2026-06-01T00:00:00.000Z" } as const;
    const ask = (patch: Partial<TankDesign>): Answer =>
      desk.ask("Nitrite is 1 ppm, what do I do?", communityTank({ ...cycling, ...patch }));
    expect(stepsOf(ask({}))[0]).toBe(say.water.cycleAnimals(50, "77 L"));
    expect(actionOf(ask({}), "water-change")?.percent).toBe(50);
    expect(ask({ livestock: [] }).headline).toBe(say.water.cycleAtWork);
    expect(actionOf(ask({ livestock: [] }), "water-change")).toBeUndefined();
  });

  it("gives a dose of salt only to animals that tolerate it", () => {
    const hardy = [
      { speciesId: "platy", count: 6 },
      { speciesId: "zebra-danio", count: 8 },
    ];
    const ask = (patch: Partial<TankDesign>): string[] =>
      texts(desk.ask("Nitrite is 1 ppm, what do I do?", communityTank(patch)));
    const { grams } = saltDose(waterLitres(communityTank()), "nitrite", 1);
    const litres = fmtVolume(waterLitres(communityTank()), METRIC);
    const dose = say.water.salt(Math.round(grams), litres);
    expect(ask({ plants: [], livestock: hardy })).toContain(dose);
    expect(ask({ livestock: hardy })).toContain(say.water.saltNot(say.water.yourPlants));
    for (const [speciesId, animals] of [
      ["cherry-shrimp", "cherry shrimp"],
      ["kuhli-loach", "kuhli loaches"],
      ["elephant-nose-fish", "elephantnose fish"],
    ]) {
      const all = ask({ plants: [], livestock: [...hardy, { speciesId, count: 6 }] });
      expect(all, speciesId).toContain(say.water.saltNot(animals));
      expect(all, speciesId).not.toContain(dose);
    }
    expect(ask({ plants: [], livestock: [] })).not.toContain(dose);
  });

  it("asks for the other half of an ammonia and nitrite test", () => {
    expect(texts(desk.ask("ammonia is 0"))).toContain(say.water.testToo(["nitrite"]));
    const clear = communityTank({ tests: measured({ nitrite: 0 }) });
    expect(texts(desk.ask("ammonia is 0", clear))).not.toContain(say.water.testToo(["nitrite"]));
  });
});

describe("materials", () => {
  const rift = communityTank({
    livestock: [{ speciesId: "afra-cichlid", count: 6 }],
    plants: [],
    water: { ...communityTank().water, ph: 7.8, gh: 12, kh: 6 },
  });

  it("offers another bed when the one named would harden soft water", () => {
    const answer = desk.ask("can I switch to aragonite sand");
    const bed = actionOf(answer, "set-substrate");
    expect(bed).toBeDefined();
    expect(bed?.materialId).not.toBe("aragonite-sand");
  });

  it("is glad of aragonite where the animals come from hard water", () => {
    const answer = desk.ask("can I switch to aragonite sand", rift);
    expect(answer.verdict).toBe("yes");
    expect(texts(answer)).toContain(say.materials.suitsHard);
    expect(actionOf(answer, "set-substrate")?.materialId).toBe("aragonite-sand");
  });

  it("names only the values a material moves", () => {
    const cones = desk.ask("can I use alder cones");
    expect(texts(cones)).toContain(say.materials.lowers.ph);
    const gypsum = desk.ask("can I put a selenite tower in my tank");
    expect(gypsum.topic.materials).toEqual(["gypsum-alabaster"]);
    expect(texts(gypsum)).toContain(say.materials.raises.hardness);
    expect(texts(gypsum).find((text) => text.includes("upper limit"))).not.toMatch(/pH/);
  });
});

describe("feeding", () => {
  const grams = (question: string): number =>
    Number(/about ([\d.]+) g/.exec(desk.ask(question).headline)?.[1]);

  it("gives fry a portion for their own size, not for an adult", () => {
    const [fry, young, adults] = [
      grams("how much do I feed 20 discus fry"),
      grams("how much do I feed 20 young discus"),
      grams("how much do I feed 20 discus"),
    ];
    expect(fry).toBeLessThan(adults / 20);
    expect(young).toBeLessThan(adults);
    expect(texts(desk.ask("how much do I feed 20 discus fry"))).toContain(
      say.feeding.young.fry(fmtLength(1, METRIC)),
    );
  });

  it("does not round the portion of one small fish up to a tenth of a gram", () => {
    expect(grams("how much does a betta eat")).toBeLessThan(0.1);
    expect(desk.ask("how much does a betta eat").headline).toMatch(/less than half a small pinch/);
  });
});

describe("filter flow", () => {
  it("asks for a gentle current only when every animal needs one", () => {
    const ask = (livestock: TankDesign["livestock"]): string[] =>
      texts(desk.ask("is my filter strong enough", communityTank({ livestock })));
    const betta = ask([{ speciesId: "betta", count: 1 }]);
    expect(betta).toContain(say.filter.needs.gentle);
    const mixed = ask([
      { speciesId: "pearl-gourami", count: 4 },
      { speciesId: "cardinal-tetra", count: 18 },
    ]);
    expect(mixed).toContain(say.filter.needs.community);
    expect(mixed).toContain(calmOutlet("pearl gouramis and cardinal tetras"));
    expect(betta.some((text) => text.includes(calmOutlet("bettas")))).toBe(false);
  });
});

describe("a material that does not belong here", () => {
  it("says why and stops there", () => {
    const marble = desk.ask("Is marble safe in my tank?");
    expect(marble.verdict).toBe("no");
    expect(marble.sections ?? []).toEqual([]);
    expect(texts(marble)).not.toContain(say.materials.vinegar);
    // A stone that suits the tank still comes with what to do before it goes in.
    expect(sectionOf(desk.ask("Is slate safe in my tank?"), say.materials.prep)).not.toEqual([]);
  });
});

describe("the Walstad method", () => {
  const fresh = communityTank({
    substrateId: DIRT_ID,
    status: "cycling",
    startedAt: "2026-06-13",
    livestock: [],
    plantLevel: "light",
  });

  it("links the named method and the book to the dirted tank guide, even without the model", () => {
    for (const question of [
      "Walstad method",
      "Ecology of the Planted Aquarium",
      "How do I start a dirted tank?",
    ]) {
      for (const answer of [
        desk.ask(question),
        answerLocally(question, communityTank(), desk.kb, [], { prefs: METRIC, now: TODAY }),
      ]) {
        expect(texts(answer)).toContain(say.walstad.book);
        expect(texts(answer)).toContain(say.walstad.existing);
        expect(actionOf(answer, "set-substrate")).toBeUndefined();
        expect(actionOf(answer, "open")).toMatchObject({ kind: "articles", id: "dirted-tank" });
        expect(
          answer.sources[0].links.some((link) =>
            link.title.includes("Ecology of the Planted Aquarium"),
          ),
        ).toBe(true);
      }
    }
  });

  it("counts a slope as extra sand and keeps the soil layer shallow", () => {
    const scene = {
      ...fresh.scene,
      substrate: { ...fresh.scene.substrate, frontCm: 4, backCm: 6, sculpt: [] },
    };
    const answer = desk.ask("How much substrate do I need?", { ...fresh, scene });
    expect(texts(answer)).toContain(say.walstad.current("8.1 L", "12 L"));
    expect(texts(answer)).toContain(say.walstad.sparse);
    expect(texts(answer)).not.toContain(say.substrate.depthGas);
    const imperial = answerLocally(
      "How deep should soil be in a dirted tank?",
      fresh,
      desk.kb,
      [],
      {
        prefs: { ...METRIC, length: "in", volume: "gal" },
        now: TODAY,
      },
    );
    expect(imperial.headline).toMatch(/in .*soil.*in .*sand/);
    expect(texts(imperial).join(" ")).toMatch(/gal of soil.*gal of sand/);
  });

  it("keeps the fishless dosing routine off freshly flooded soil", () => {
    for (const question of [
      "How do I cycle my tank?",
      "How much ammonia do I add for cycling?",
      "Can I add fish straight away to a Walstad tank?",
    ]) {
      const answer = desk.ask(question, fresh);
      expect(answer.headline, question).toBe(say.walstad.wait);
      expect(texts(answer)).toContain(say.walstad.tests);
    }
    const zeros = desk.ask("ammonia 0, nitrite 0, nitrate 0", fresh);
    expect(texts(zeros)).toContain(say.water.noNitrate);
    expect(texts(zeros)).not.toContain(say.cycle.proof);
    expect(texts(desk.ask("My dirted tank has 1 ppm ammonia", fresh))).not.toContain(
      say.water.cycleEmpty,
    );
  });

  it("keeps water-change calculations and urgent advice ahead of the method", () => {
    expect(desk.ask("Does a Walstad tank need a filter?").headline).toBe(say.walstad.filter);
    const changes = desk.ask("Do Walstad tanks need water changes?");
    expect(actionOf(changes, "water-change")).toEqual(
      actionOf(desk.ask(say.ask.waterChange), "water-change"),
    );
    expect(texts(changes)).toContain(say.walstad.changes);
    const toxic = communityTank({ tests: measured({ ammonia: 1 }) });
    expect(actionOf(desk.ask("What is the Walstad method?", toxic), "water-change")).toMatchObject({
      percent: 50,
    });
    expect(desk.ask("My fish are gasping in a Walstad tank").topic.intent).toBe("health");
    expect(desk.ask("My dirted tank has 1 ppm ammonia").topic.intent).toBe("reading");
    expect(desk.ask("Can I add 6 tetras to my Walstad tank?").topic.intent).toBe("add");
  });
});

describe("cycling", () => {
  it("gives a day for animals that wait for an older tank, also when they are not in the plan", () => {
    const planned = communityTank({ status: "planning", startedAt: null, tests: [] });
    const cherries = say.cycle.onDay("cherry shrimp", 0).replace("0", "");
    for (const design of [
      planned,
      { ...planned, livestock: planned.livestock.filter((l) => l.speciesId !== "cherry-shrimp") },
    ])
      expect(desk.ask("When can I add cherry shrimp?", design).headline.replace(/\d+/, "")).toBe(
        cherries,
      );
    expect(texts(desk.ask("When can I add the animals?", planned)).join(" ")).toMatch(
      /Wait until around day \d+ to add the cherry shrimp/,
    );
  });

  it("gives no day for animals that do not suit the tank", () => {
    const planned = communityTank({ status: "planning", startedAt: null, tests: [] });
    expect(desk.ask("When can I add an oscar?", planned).verdict).toBe("no");
    expect(desk.ask("When can I add an oscar?", planned).headline).not.toMatch(/day|week/);
  });

  it("gives the steps of the guide in order, without their old numbers", () => {
    const steps = stepsOf(desk.ask("how do i cycle a tank"));
    expect(steps).toHaveLength(6);
    expect(steps[0]).toMatch(/^Dose ammonia/);
    expect(steps.join(" ")).not.toMatch(/Step \d/);
  });
});

describe("library text", () => {
  it("splits a point into what matters and the rest, and never leaves a bare no", () => {
    expect(point("Add air. Low oxygen harms fish.")).toEqual({
      text: "Add air.",
      detail: "Low oxygen harms fish.",
    });
    expect(point("No. The tank is full. Rehome some.")).toEqual({
      text: "No. The tank is full.",
      detail: "Rehome some.",
    });
  });

  it("leads with one sentence and keeps the rest", () => {
    const [first, second] = ["Test the water.", "Then change a quarter of it."];
    expect(leadWith(`${first} ${second}`)).toEqual({ headline: first, rest: reason(second) });
    expect(leadWith(first)).toEqual({ headline: first, rest: null });
  });
});

describe("conversations", () => {
  it.each([
    [["Can I add 6 ember tetras?", "what about 10 instead"], "ember-tetra", 10],
    [["Can I add 6 ember tetras?", "and neon tetras?"], "neon-tetra", null],
    [["Can I add a betta?", "how many"], "betta", null],
  ])("carries the subject on: %j", (questions, id, count) => {
    const { animals } = desk.talk(questions).topic;
    expect(animals[0]?.id).toBe(id);
    if (count !== null) expect(animals[0]?.count).toBe(count);
  });

  it("explains the answer before when asked why", () => {
    const answer = desk.talk(["Can I add a betta?", "why?"]);
    const before = desk.ask("Can I add a betta?");
    expect(answer.verdict).toBe(before.verdict);
    expect(answer.headline).not.toBe(before.headline);
    expect(texts(answer).join(" ")).toMatch(/betta/i);
  });

  it("starts afresh with a question about something else", () => {
    expect(desk.talk(["Can I add a betta?", "is marble safe"]).topic.materials).toEqual(["marble"]);
  });
});

describe("what the library does not cover", () => {
  it("says so plainly", () => {
    const answer = desk.ask("can fish see infrared");
    expect(answer.headline).toBe(say.general.unknown);
    expect(answer.sources).toEqual([]);
  });
});

describe("actions", () => {
  const tank = communityTank();

  it("adds to the row an animal already has", () => {
    const { livestock } = applyAction(tank, {
      type: "add-species",
      speciesId: "cardinal-tetra",
      count: 6,
    });
    expect(livestock?.filter((l) => l.speciesId === "cardinal-tetra")).toEqual([
      expect.objectContaining({ count: 24 }),
    ]);
  });

  it("drops a row when none are left", () => {
    const { livestock } = applyAction(tank, {
      type: "remove-species",
      speciesId: "pearl-gourami",
      count: 5,
    });
    expect(livestock?.some((l) => l.speciesId === "pearl-gourami")).toBe(false);
  });

  it("swaps one species for another", () => {
    const { livestock = [] } = applyAction(tank, {
      type: "swap-species",
      from: "harlequin-rasbora",
      to: "ember-tetra",
      count: 10,
    });
    expect(livestock.map((l) => l.speciesId)).not.toContain("harlequin-rasbora");
    expect(livestock).toContainEqual(
      expect.objectContaining({ speciesId: "ember-tetra", count: 10 }),
    );
  });

  it("saves a test beside the earlier ones", () => {
    const before = communityTank({ tests: measured({ nitrate: 10 }) });
    const { tests } = applyAction(before, { type: "record-test", test: { nitrate: 20 } });
    expect(tests?.map((t) => t.nitrate)).toEqual([10, 20]);
  });

  it("plans with a measured pH and leaves the values nobody tested alone", () => {
    const before = communityTank();
    const { water } = applyAction(before, { type: "record-test", test: { ph: 6.4 } });
    expect(water).toMatchObject({ ...before.water, ph: 6.4, measured: ["ph"] });
    expect(
      applyAction(before, { type: "record-test", test: { nitrate: 20 } }).water,
    ).toBeUndefined();
  });

  it("changes nothing in the design it was given", () => {
    const before = structuredClone(tank);
    applyAction(tank, { type: "set-temperature", tempC: 27 });
    applyAction(tank, { type: "add-plant", plantId: "java-fern", count: 2 });
    expect(tank).toEqual(before);
  });
});

describe("suggested questions", () => {
  it("starts with what the last test showed", () => {
    const tank = communityTank({ tests: measured({ ammonia: 1 }) });
    expect(suggestQuestions(tank, desk.kb, TODAY)[0]).toBe(say.ask.reading("ammonia", 1));
  });

  it("offers a few different ones for any tank", () => {
    const empty = communityTank({ livestock: [], plants: [] });
    const questions = suggestQuestions(empty, desk.kb, TODAY);
    expect(questions.length).toBeGreaterThan(3);
    expect(new Set(questions).size).toBe(questions.length);
  });
});

describe("the sample tank", () => {
  it("has no jobs that are due, because nobody looks after it", () => {
    const ask = (sample: boolean): Answer =>
      answerLocally("what do I have to do this week", communityTank(), desk.kb, [], {
        prefs: METRIC,
        now: TODAY,
        sample,
      });
    expect(ask(false).headline).not.toBe(say.tasks.sample);
    const answer = ask(true);
    expect(answer.headline).toBe(say.tasks.sample);
    expect(answer.reasons.every((r) => r.severity === undefined)).toBe(true);
    expect(actionOf(answer, "open-page")?.page).toBe("setup");
  });
});

describe("a tank whose water is not safe", () => {
  const sick = () => communityTank({ tests: measured({ ammonia: 2, nitrite: 0.25, ph: 7.6 }) });
  const change = /^Change 50% of the water today/;

  it("takes no fish of any kind, however the question is put", () => {
    for (const question of [
      "can i add fish",
      "can i add some fish",
      "may i add new fish",
      "can i add more fish",
      "is it ok to add fish",
      "i put in stability can i add fish",
    ]) {
      const answer = desk.ask(question, sick());
      expect(answer.headline, question).toMatch(/^Not yet\./);
      expect([answer.headline, ...texts(answer)].join(" "), question).toMatch(/2 ppm ammonia/);
      expect(
        texts(answer).some((line) => change.test(line)),
        question,
      ).toBe(true);
    }
  });

  it("comes before whether two animals get along", () => {
    const answer = desk.ask("can cardinal tetras live with ember tetras", sick());
    expect(answer.verdict).toBe("maybe");
    expect(answer.headline).toMatch(/2 ppm ammonia/);
  });

  it("is not forgotten when another value is fine, or when the animals look sick", () => {
    for (const question of ["is ph 6.8 ok", "my tetras look sick"]) {
      const answer = desk.ask(question, sick());
      expect(answer.headline, question).toMatch(/2 ppm ammonia/);
      expect(answer.verdict, question).toBe("info");
    }
  });

  it("raises no alarm about ammonia when the last test showed none", () => {
    const fine = communityTank({ tests: measured({ ammonia: 0, nitrite: 0 }) });
    expect(desk.ask("is my ammonia level ok", fine).headline).toBe(say.water.levelOk("ammonia"));
    for (const question of ["where does ammonia come from", "why do i need to test ammonia"])
      expect(texts(desk.ask(question, fine)).join(" "), question).not.toMatch(change);
    expect(texts(desk.ask("how do i get nitrite down", sick())).join(" ")).toMatch(/50%/);
  });
});

describe("a shock from the tank", () => {
  it("keeps the hands out of the water", () => {
    for (const question of [
      "i got a shock from the tank",
      "the water shocks me when i put my hand in",
      "the tank gave me a shock",
      "i got shocked",
      "got zapped by my aquarium",
    ]) {
      const answer = desk.ask(question);
      expect(answer.headline, question).toBe(say.health.shock);
      expect(texts(answer).join(" "), question).not.toMatch(/test the water|change \d+%/i);
    }
  });
});

describe("questions about an animal that do not offer it a place", () => {
  it("get no plain yes and no button to add it", () => {
    for (const question of [
      "can goldfish eat duckweed",
      "can cardinals see in the dark",
      "can cardinal tetras eat flakes",
      "can corys breathe air",
      "can shrimp die of loneliness",
    ]) {
      const answer = desk.ask(question);
      expect(answer.verdict, question).toBe("info");
      expect(actionOf(answer, "add-species"), question).toBeUndefined();
    }
  });

  it("tell how large its own tank has to be", () => {
    for (const [animal, id] of [
      ["a goldfish", "common-goldfish"],
      ["an oscar", "oscar"],
      ["a betta", "betta"],
    ]) {
      const { headline } = desk.ask(`What size tank does ${animal} need?`, communityTank());
      const litres = desk.kb.speciesById.get(id)?.minTankL ?? 0;
      expect(headline).toContain(fmtVolume(litres, METRIC));
    }
  });

  it("follow on from the last animal", () => {
    const answer = desk.talk(["can i add 10 amano shrimp", "will they eat them"]);
    expect(answer.topic.intent).toBe("together");
    expect(actionOf(answer, "add-species")).toBeUndefined();
    expect(answer.topic.animals.map((a) => a.id)).toEqual(
      expect.arrayContaining(["pearl-gourami", "amano-shrimp"]),
    );
  });
});

describe("a plant that does badly", () => {
  it("is not offered once more", () => {
    for (const question of ["hc cuba wont carpet", "why wont hc cuba carpet"]) {
      const answer = desk.ask(question);
      expect(answer.headline, question).toMatch(/injected CO2.*That may be why/);
      expect(actionOf(answer, "add-plant"), question).toBeUndefined();
    }
  });
});

describe("names that hold a common word", () => {
  it("are judged as the animal", () => {
    for (const id of [
      "macrops-sand-cichlid",
      "silver-dollar",
      "head-and-tail-light-tetra",
      "hasbrosus-corydora",
      "ice-blue-zebra",
      "egyptian-mouthbrooder",
    ]) {
      const species = desk.kb.speciesById.get(id);
      if (!species) throw new Error(`No ${id} in the library`);
      const answer = desk.ask(`Can I add ${species.name}?`);
      expect(answer.topic.intent, species.name).toBe("add");
      expect(answer.topic.animals[0].id, species.name).toBe(id);
    }
  });
});

describe("soil and hard water", () => {
  it("does not keep a soil that the animals cannot live with", () => {
    const { water } = communityTank();
    const tank = communityTank({
      livestock: [{ speciesId: "electric-yellow-cichlid", count: 8 }],
      plants: [],
      water: { ...water, ph: 8.2, gh: 16, kh: 12 },
    });
    for (const question of ["is aqua soil ok for malawi cichlids", "should i keep the aqua soil"]) {
      const answer = desk.ask(question, tank);
      expect(answer.verdict, question).toBe("maybe");
      expect(answer.headline, question).toMatch(/poor match/);
    }
  });
});

describe("how to start a filter", () => {
  it("allows what holds bacteria or feeds them, and refuses fish", () => {
    const verdictOf = (question: string) => desk.ask(question).verdict;
    expect(verdictOf("can i use old filter media to cycle a new tank")).toBe("yes");
    expect(verdictOf("can i use bottled ammonia to cycle")).toBe("yes");
    expect(verdictOf("can i use fish to cycle my tank")).toBe("no");
    expect(desk.ask("can i use plants to cycle").headline).toBe(say.basics.plantsFirst);
  });
});

describe("which filter to buy", () => {
  it("is the one in the plan while that does the job", () => {
    const { tank, equipment } = communityTank();
    const withFilter = (filterType: "sponge" | "hob", litres: "small" | "large") =>
      communityTank({
        tank:
          litres === "small"
            ? { ...tank, lengthCm: 60, widthCm: 30, heightCm: 36 }
            : { ...tank, lengthCm: 120, widthCm: 40, heightCm: 50 },
        equipment: { ...equipment, filterId: null, filterType, turnover: 6 },
      });
    const headline = (design: ReturnType<typeof communityTank>): string =>
      desk.ask("What size filter do I need?", design).headline;
    expect(headline(withFilter("sponge", "small"))).toMatch(/sponge filter/);
    expect(headline(withFilter("hob", "large"))).toMatch(/hang-on-back filter/);
  });
});

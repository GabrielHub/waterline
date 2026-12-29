import { beforeAll, describe, expect, it } from "vite-plus/test";

import { advisorCopy as say } from "../copy/advisor";
import type { Kb } from "../data";
import type { TankDesign, WaterTest } from "../domain/types";
import { standingAlone } from "./alone";
import type { Ear } from "./ear";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import { writtenFor } from "./hear";
import { meaningOf, MEANINGS } from "./meanings";
import type { Meaning } from "./meanings";
import type { Answer } from "./types";

const base = communityTank();
const quiet: Partial<TankDesign> = { substrateId: "pool-filter-sand", plants: [] };
const box = (lengthCm: number, widthCm: number, heightCm: number): TankDesign["tank"] => ({
  ...base.tank,
  lengthCm,
  widthCm,
  heightCm,
  lid: true,
});
const of = (speciesId: string, count: number): TankDesign["livestock"] => [{ speciesId, count }];
const measured = (values: Partial<WaterTest>): WaterTest[] => [
  { id: "t1", at: "2026-06-14T12:00:00.000Z", ...values },
];

/** The tanks that people ask from, and the animal that they would ask about. */
const TANKS = {
  planned: {
    animal: "bettas",
    design: communityTank({
      ...quiet,
      tank: box(60, 30, 36),
      status: "planning",
      startedAt: null,
      livestock: [],
    }),
  },
  cycling: {
    animal: "neon tetras",
    design: communityTank({
      ...quiet,
      tank: box(80, 35, 40),
      status: "cycling",
      startedAt: "2026-06-08T12:00:00.000Z",
      livestock: [],
      tests: measured({ ammonia: 1, nitrite: 0 }),
    }),
  },
  community: { animal: "pearl gouramis", design: base },
  betta: {
    animal: "bettas",
    design: communityTank({ ...quiet, tank: box(40, 28, 25), livestock: of("betta", 1) }),
  },
  goldfish: {
    animal: "fantail goldfish",
    design: communityTank({
      ...quiet,
      tank: box(60, 30, 30),
      water: { ...base.water, tempC: 20, ph: 7.4, gh: 10 },
      equipment: { ...base.equipment, heater: false },
      livestock: of("fantail-goldfish", 2),
    }),
  },
  shrimp: {
    animal: "cherry shrimp",
    design: communityTank({ ...quiet, tank: box(36, 27, 26), livestock: of("cherry-shrimp", 15) }),
  },
  discus: {
    animal: "discus",
    design: communityTank({
      ...quiet,
      tank: box(150, 50, 60),
      water: { ...base.water, tempC: 29, ph: 6.5, gh: 4, kh: 2 },
      livestock: of("discus", 6),
    }),
  },
  toxic: {
    animal: "cardinal tetras",
    design: communityTank({ tests: measured({ ammonia: 2, nitrite: 0.5, nitrate: 10 }) }),
  },
} satisfies Record<string, { animal: string; design: TankDesign }>;
type Tank = keyof typeof TANKS;
const TANK_NAMES = Object.keys(TANKS) as Tank[];

/** An ear that is sure of what it is told. */
const hearing = (...guesses: [meaning: string, chance: number][]): Ear => ({
  hear: () => guesses.map(([meaning, chance]) => ({ meaning, chance })),
});
const DEAF: Ear = {
  hear: () => {
    throw new Error("The question should be known for certain");
  },
};

let kb: Kb;
let byHeart: Desk;
let desk: Desk;
beforeAll(async () => {
  byHeart = await openDesk({ ear: DEAF });
  desk = await openDesk();
  kb = byHeart.kb;
});
const told = async (
  question: string,
  tank: Tank,
  ...guesses: [string, number][]
): Promise<Answer> =>
  (await openDesk({ ear: hearing(...guesses) })).ask(question, TANKS[tank].design);

const asksOf = ({ ask, askAll, variants = [] }: Meaning): string[] =>
  [ask, askAll, ...variants.map((v) => v.ask)].filter((text) => text !== undefined);
const inTank = (text: string, tank: Tank): string =>
  text
    .replace("{animal}", TANKS[tank].animal)
    .replace("{other}", "guppies")
    .replace("{mine}", TANKS[tank].animal)
    .replace("{plant}", "Java fern")
    .replace("{material}", "marble")
    .replace("{problem}", "ich")
    .replace("{term}", "KH")
    .replace("{value}", "nitrate");

describe("the meanings", () => {
  it("have an id of their own", () => {
    expect(new Set(MEANINGS.map((m) => m.id)).size).toBe(MEANINGS.length);
  });

  it("stand for answers that exist", () => {
    const missing = MEANINGS.flatMap((m) =>
      [m, ...(m.variants ?? [])].flatMap(({ basic, problem }) => [
        ...(basic && !writtenFor(basic) ? [`${m.id}: ${basic}`] : []),
        ...(problem && !kb.problemsById.has(problem) ? [`${m.id}: ${problem}`] : []),
      ]),
    );
    expect(missing).toEqual([]);
    expect(MEANINGS.filter((m) => m.without && !meaningOf(m.without))).toEqual([]);
  });

  /** Two meanings may offer the same button, as long as it leads to the same answer. */
  it("have one answer for each question on a button", () => {
    const answers = new Map<string, Set<string>>();
    for (const meaning of MEANINGS)
      for (const { ask, basic, problem, as } of [meaning, ...(meaning.variants ?? [])])
        if (ask)
          answers.set(ask, (answers.get(ask) ?? new Set()).add(basic ?? problem ?? as ?? ask));
    expect([...answers].filter(([, to]) => to.size > 1).map(([ask]) => ask)).toEqual([]);
  });

  /** A guide in place of an answer. */
  const vague = [
    say.general.unknown,
    say.general.covered("|").split("|")[1],
    say.general.near("").split(". ")[0],
  ];
  const answered = MEANINGS.filter((m) => m.id !== "library").map((m) => [m.id, m] as const);
  it.each(answered)("get a direct answer in every tank: %s", (id, meaning) => {
    const wrong = asksOf(meaning).flatMap((text) =>
      TANK_NAMES.flatMap((tank) => {
        const question = inTank(text, tank);
        const answer = byHeart.ask(question, TANKS[tank].design);
        // A shock is answered before anything else is read.
        const heard = meaningOf(answer.topic.meaning ?? "");
        const isHeard =
          answer.topic.meaning === id ||
          id === "shock" ||
          (heard !== undefined && asksOf(heard).includes(text));
        return isHeard && !vague.some((words) => answer.headline.includes(words))
          ? []
          : [`${tank}: ${question} -> ${answer.headline} (${answer.topic.meaning})`];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

describe("a question put the other way round", () => {
  it.each([
    ["heater-needed", "community", "can they live without a heater", "This tank needs a heater."],
    ["fertiliser-safe", "community", "will plant food hurt my fish", say.alone.fertiliserSafe],
    ["tap-water", "planned", "is tap water bad for fish", say.alone.tapWater],
    ["change-fish-out", "betta", "can he stay in while i clean", "Catching fish stresses them"],
    [
      "filter-night",
      "betta",
      "does the filter have to run all the time",
      "Keep the filter running",
    ],
    ["light-night", "betta", "does he need it dark", "Switch the light off at night."],
    ["tank-big-enough", "betta", "is his tank too small", "Your tank is big enough for bettas."],
  ] as const)("gets no bare yes or no: %s", async (id, tank, question, headline) => {
    const answer = await told(question, tank, [id, 1]);
    expect(answer.headline).toContain(headline);
    expect(answer.verdict).toBe("info");
  });

  it("keeps the yes or no when it was put the same way", async () => {
    const answer = await told("can i use the tap water", "planned", ["tap-water", 1]);
    expect(answer.headline).toMatch(/^Yes, with conditioner/);
    expect(answer.verdict).toBe("yes");
  });

  it("has other words for every answer that would fall to pieces without its yes", () => {
    const leaning = Object.entries(say.basics).flatMap(([key, text]) =>
      typeof text === "string" && /^Yes, (with|for|in|while)\b/.test(text) ? [key] : [],
    );
    expect(leaning.filter((key) => !(key in say.alone))).toEqual([]);
    const alone = MEANINGS.flatMap((meaning) =>
      asksOf(meaning).flatMap((text) =>
        TANK_NAMES.map((tank) => {
          const { headline, verdict } = byHeart.ask(inTank(text, tank), TANKS[tank].design);
          return standingAlone({ headline, verdict }).headline;
        }),
      ),
    );
    expect(alone.filter((headline) => /^(Yes|No)[.,]|^[a-z]/.test(headline))).toEqual([]);
    // Every question is asked in every tank, which takes a while on a busy computer.
  }, 60_000);
});

describe("who is meant", () => {
  const subject = (answer: Answer): string[] => answer.topic.animals.map((a) => a.id);

  it.each([
    ["how long does he live", "betta", "betta"],
    ["how long do they live", "goldfish", "fantail-goldfish"],
    ["how long do these live", "shrimp", "cherry-shrimp"],
  ] as const)("is the only kind that lives here: %s", async (question, tank, id) => {
    expect(subject(await told(question, tank, ["lifespan", 1]))).toEqual([id]);
  });

  it("is the animal that was named, whoever lives here", async () => {
    const answer = await told("how long do guppies live", "betta", ["lifespan", 1]);
    expect(subject(answer)).toEqual(["guppy"]);
  });

  it("is the newcomer that was named before", async () => {
    const { ask } = await openDesk({ ear: hearing(["adult-size", 1]) });
    const { design } = TANKS.betta;
    const first = "how big do neon tetras get";
    const history = [{ question: first, answer: ask(first, design) }];
    expect(subject(ask("and how big do they get", design, history))).toEqual(["neon-tetra"]);
    expect(subject(ask("and how big does he get", design, history))).toEqual(["betta"]);
  });

  it("is asked when several kinds live here, and the name alone is an answer", async () => {
    const { design } = TANKS.community;
    const { ask } = await openDesk({ ear: hearing(["male-or-female", 1]) });
    const question = "is it a boy or a girl";
    const back = ask(question, design);
    expect(back.headline).toBe(say.replies.whichAnimal);
    expect(back.choices?.length).toBe(design.livestock.length);
    const [choice] = back.choices ?? [];
    expect(ask(choice.question, design).topic.animals).toHaveLength(1);
    const named = ask("the pearl gouramis", design, [{ question, answer: back }]);
    expect(named.topic).toMatchObject({
      meaning: "male-or-female",
      animals: [{ id: "pearl-gourami" }],
    });
  });
});

describe("when the ear is not sure", () => {
  it("asks back with the likeliest questions, and each of them is understood", async () => {
    const back = await told(
      "well then",
      "betta",
      ["adult-size", 0.4],
      ["tank-big-enough", 0.35],
      ["feed-how-much", 0.1],
      ["about", 0.02],
    );
    expect(back.headline).toBe(say.replies.unsure);
    expect(back.choices).toHaveLength(3);
    const heard = back.choices?.map(
      ({ question }) => byHeart.ask(question, TANKS.betta.design).topic.meaning,
    );
    expect(heard).toEqual(["adult-size", "tank-big-enough", "feed-how-much"]);
  });

  it("never passes over a likely sign of illness", async () => {
    const guesses = [
      ["sleep", 0.75],
      ["lies-on-bottom", 0.2],
    ] as const satisfies [string, number][];
    const back = await told("he takes it easy", "betta", ...guesses);
    expect(back.headline).toBe(say.replies.unsure);
    expect(back.choices?.[0].question).toBe(meaningOf("lies-on-bottom")?.ask);
    // Where the rules see the sign as well, there is nothing left to ask.
    const seen = await told("he is resting on the bottom a lot", "betta", ...guesses);
    expect(seen.topic.intent).toBe("health");
  });

  it("puts the water first when it is poisonous", async () => {
    const back = await told("what about this", "toxic", ["sleep", 0.4], ["about", 0.3]);
    expect(back.severity).toBe("warn");
    expect(back.actions.length).toBeGreaterThan(0);
    expect(back.choices?.length).toBeGreaterThan(0);
  });

  it("leaves what is like nothing it knows to the rules", async () => {
    const answer = await told("what is a refugium", "community", ["word", 0.05], ["about", 0.04]);
    expect(answer.choices ?? []).toEqual([]);
  });
});

describe("safety", () => {
  it.each(["what-next", "easy-fish", "fish-now", "add-these", "room-for-more"])(
    "offers no animal while the last test shows ammonia: %s",
    async (id) => {
      const answer = await told("can i get some neon tetras", "toxic", [id, 1]);
      expect(answer.actions.filter((a) => a.type === "add-species")).toEqual([]);
      expect(answer.verdict).not.toBe("yes");
    },
  );

  it("does not call a sign harmless in poisonous water", async () => {
    const answer = await told("why does my new fish hide", "toxic", ["new-fish-hides", 1]);
    expect(answer.topic.intent).toBe("health");
  });
});

describe("with the trained model", () => {
  /** Buttons that an answer offers. What they ask is fixed, so a new model has to hear the same. */
  it.each([
    ["holiday", "days-without-food"],
    ["whatNext", "what-next"],
    ["whatPlants", "plant-ideas"],
    ["algaeCrew", "clean-up-crew"],
    ["stocked", "overstocked"],
    ["status", "all-well"],
    ["waterChange", "water-change"],
    ["whenFish", "fish-now"],
    ["order", "add-first"],
    ["temperature", "right-temperature"],
    ["parameters", "right-water"],
    ["feedAll", "feed-how-much"],
    ["light", "light-hours"],
    ["co2", "co2-needed"],
    ["filter", "filter-enough"],
    ["heater", "heater-size"],
    ["substrate", "substrate-which"],
    ["cost", "cost-start"],
    ["running", "cost-run"],
    ["weight", "tank-weight"],
    ["tasks", "jobs"],
    ["algae", "algae"],
    ["lowerNitrate", "lower-value"],
    ["speedCycle", "cycle-faster"],
    ["acclimate", "introduce"],
    ["quarantine", "quarantine"],
  ] as const)("the button %s", (key, meaning) => {
    expect(desk.ask(say.ask[key], TANKS.community.design).topic.meaning).toBe(meaning);
  });

  it.each([
    ["betta", "is his tank too small", "tank-big-enough"],
    ["betta", "should i get him a friend", "company"],
    ["goldfish", "is it too many", "overstocked"],
    ["goldfish", "what can live with them", "mates"],
    ["shrimp", "how many can i have in here", "how-many-of"],
    ["shrimp", "why do they keep dying", "many-died"],
    ["planned", "how heavy is it", "tank-weight"],
    ["planned", "whats the easiest fish", "easy-fish"],
    ["planned", "something that looks like a jungle", "jungle-look"],
  ] as const)("a %s tank: %s", (tank, question, meaning) => {
    expect(desk.ask(question, TANKS[tank].design).topic.meaning).toBe(meaning);
  });
});

import { expect, test } from "vite-plus/test";
import { answerLocally } from "../advisor/engine";
import { loadKb } from "../data";
import { RECOMMEND_COPY } from "../copy/recommend";
import { forecast, staysClear } from "./chemistry";
import { checkTank } from "./compatibility";
import { defaultDesign } from "./defaults";
import { DEFAULT_ANSWERS, recommend } from "./recommend";
import type { Recommendation, SetupAnswers } from "./recommend";
import { stocking } from "./stocking";
import { tankSizeName } from "./tankSize";
import { CLEAR_PPM } from "./toxins";
import type { Preferences } from "./types";
import { METRIC } from "./units";

const SOFT: SetupAnswers["tap"] = { kind: "measured", ph: 6.6, gh: 4, kh: 2, nitrate: 10 };
const HARD: SetupAnswers["tap"] = { kind: "measured", ph: 7.8, gh: 16, kh: 9, nitrate: 10 };

/** Every mix of the answers that decide which animals come up. */
const MIXES: Partial<SetupAnswers>[] = (["new", "seasoned"] as const).flatMap((experience) =>
  [DEFAULT_ANSWERS.tap, HARD].flatMap((tap) =>
    [DEFAULT_ANSWERS.temperature, "unheated" as const].flatMap((temperature) =>
      [["shrimp" as const], ["shrimp" as const, "snails" as const], []].flatMap((invertebrates) =>
        [[], ["cardinal-tetra"], ["betta"], ["otocinclus"]].map((mustHave) => ({
          experience,
          tap,
          temperature,
          invertebrates,
          mustHave,
        })),
      ),
    ),
  ),
);

/** Other sizes, water and planting, in which nitrite once rose more than four weeks after the last group. */
const LATE: Partial<SetupAnswers>[] = [
  {
    start: "existing",
    size: { kind: "space", lengthCm: 200, widthCm: 70, heightCm: 70 },
    tap: { kind: "estimate", hardness: "soft" },
    light: "high",
    looks: ["tiny"],
    activity: 1,
    mustHave: ["betta"],
    invertebrates: ["shrimp"],
    experience: "some",
    minutesPerWeek: 90,
    budgetUsd: 250,
    style: "dutch",
  },
  {
    size: { kind: "space", lengthCm: 130, widthCm: 60, heightCm: 60 },
    tap: SOFT,
    plants: "heavy",
    light: "medium",
    looks: ["colourful"],
    activity: 1,
    mustHave: ["otocinclus"],
    invertebrates: ["snails"],
    budgetUsd: 1500,
    style: "dutch",
  },
  {
    size: { kind: "tank", lengthCm: 45, widthCm: 30, heightCm: 30 },
    tap: SOFT,
    tapTreatment: "none",
    light: "medium",
    looks: ["centrepiece"],
    activity: 1,
    mustHave: ["cherry-shrimp"],
    invertebrates: [],
    minutesPerWeek: 20,
    budgetUsd: 1500,
  },
];

test("no plan from the library shows ammonia or nitrite once animals live in it", async () => {
  const kb = await loadKb();
  const DAYS = 260;
  const high: string[] = [];
  const seen = new Set<string>();
  for (const answers of [...MIXES, ...LATE]) {
    const plans = recommend({ ...DEFAULT_ANSWERS, ...answers }, kb);
    expect(plans.length, JSON.stringify(answers)).toBeGreaterThan(0);
    for (const { design } of plans) {
      const { tank, water, plantLevel, livestock } = design;
      const key = JSON.stringify([tank, water, plantLevel, livestock]);
      if (seen.has(key)) continue;
      seen.add(key);
      const points = forecast({ ...design, status: "planning" }, kb, { days: DAYS });
      const lived = points.filter((p) => p.stocked > 0);
      const peak = Math.max(...lived.map((p) => Math.max(p.ammonia, p.nitrite)));
      const animals = livestock.map((l) => `${l.count} ${l.speciesId}`).join(", ");
      // Eight weeks after the last group, so that a slow rise is seen too.
      expect(points[DAYS].arrivals?.last, animals).toBeLessThanOrEqual(DAYS - 56);
      if (!(peak < CLEAR_PPM)) high.push(`${peak.toFixed(2)} ppm: ${animals}`);
    }
  }
  expect(seen.size).toBeGreaterThan(80);
  expect(high).toEqual([]);
}, 240_000);

const tankOf = (lengthCm: number, widthCm: number, heightCm: number): SetupAnswers["size"] => ({
  kind: "tank",
  lengthCm,
  widthCm,
  heightCm,
});

test("no plan starts with a problem that the pages would ask to fix", async () => {
  const kb = await loadKb();
  const faults: string[] = [];
  for (const size of [tankOf(45, 30, 30), tankOf(60, 30, 36), tankOf(120, 45, 60)])
    for (const temperature of ["unheated", "tropical"] as const)
      for (const hardness of ["soft", "medium", "hard"] as const)
        for (const mustHave of [[], ["betta"], ["serpae-tetra"], ["lionhead-goldfish"]]) {
          const tap = { kind: "estimate", hardness } as const;
          const answers = { ...DEFAULT_ANSWERS, size, temperature, tap, mustHave };
          for (const { design, cautions } of recommend(answers, kb)) {
            const all = [
              ...design.livestock.flatMap((l) => kb.speciesById.get(l.speciesId) ?? []),
              ...design.plants.flatMap((p) => kb.plantsById.get(p.plantId) ?? []),
            ];
            const name = `${JSON.stringify([size, temperature, hardness])} ${all.map((s) => s.id).join()}`;
            const { tempC } = design.water;
            // Without a heater the water falls to 18 degrees at night.
            const low = temperature === "unheated" ? 18 : tempC;
            if (all.some((s) => s.tempC[0] > low || s.tempC[1] < tempC))
              faults.push(`warmth ${name}`);
            for (const i of checkTank(design, kb))
              if (
                (i.severity !== "note" || /^(pushy|flow-mix|hybrids|territory):/.test(i.id)) &&
                !cautions.some((line) => line.text === i.title)
              )
                faults.push(`${i.id} ${name}`);
          }
        }
  expect(faults).toEqual([]);
}, 240_000);

test("names what no plan can be made around, and still plans without it", async () => {
  const kb = await loadKb();
  const size = tankOf(150, 60, 60);
  const plans = recommend({ ...DEFAULT_ANSWERS, size, mustHave: ["red-eared-slider"] }, kb);
  expect(plans.length).toBeGreaterThan(0);
  for (const { cautions } of plans)
    expect(cautions[0].text).toMatch(/^Red-eared sliders are left out because/);
});

test("plans for a cube below the size of any fish, and says why shrimp are missing", async () => {
  const kb = await loadKb();
  const cube = recommend({ ...DEFAULT_ANSWERS, size: tankOf(30, 30, 30) }, kb);
  expect(cube.length).toBeGreaterThan(0);
  const isShrimp = (id: string): boolean => kb.speciesById.get(id)?.kind === "shrimp";
  const plans = recommend(
    { ...DEFAULT_ANSWERS, size: tankOf(60, 30, 36), tap: HARD, invertebrates: ["shrimp"] },
    kb,
  );
  expect(plans.length).toBeGreaterThan(0);
  for (const { design, cautions } of plans)
    expect(cautions.some((line) => line.id === "noShrimp")).toBe(
      !design.livestock.some((l) => isShrimp(l.speciesId)),
    );
});

test("a larger budget still finds a plan within it", async () => {
  const kb = await loadKb();
  for (const budgetUsd of [500, 600, 700, 900]) {
    const over = recommend({ ...DEFAULT_ANSWERS, budgetUsd }, kb).map((r) => r.budget.setup.over);
    expect(Math.min(...over), `$${budgetUsd}`).toBeLessThan(1);
  }
});

test("no plan is within a budget of nothing", async () => {
  const kb = await loadKb();
  for (const { reasons, cautions, budget } of recommend({ ...DEFAULT_ANSWERS, budgetUsd: 0 }, kb)) {
    expect(budget.setup.over).toBeGreaterThan(0);
    expect(reasons.map((line) => line.id)).not.toContain("price");
    expect(cautions.map((line) => line.id)).toContain("overBudget");
  }
});

test("a plan with shrimp says when they can go in, and Ask gives the same day", async () => {
  const kb = await loadKb();
  const answers: SetupAnswers = {
    ...DEFAULT_ANSWERS,
    size: { kind: "tank", lengthCm: 45, widthCm: 30, heightCm: 20 },
    looks: ["tiny"],
    invertebrates: ["shrimp", "snails"],
    budgetUsd: 300,
  };
  const day = (text = ""): string | undefined => /around day (\d+)/i.exec(text)?.[1];
  const plans = recommend(answers, kb).filter(({ design }) =>
    design.livestock.some((l) => kb.speciesById.get(l.speciesId)?.kind === "shrimp"),
  );
  expect(plans.length).toBeGreaterThan(0);
  for (const { design, cautions } of plans) {
    const said = day(cautions.find((line) => line.id === "oldTank")?.text);
    expect(said).toBeDefined();
    const answer = answerLocally("When can I add the shrimp?", design, kb, [], { prefs: METRIC });
    expect(day(answer.headline)).toBe(said);
  }
});

const NEW: SetupAnswers = { ...DEFAULT_ANSWERS, experience: "new" };
const idsOf = ({ design }: Recommendation): string[] => design.livestock.map((l) => l.speciesId);
const countOf = ({ design }: Recommendation, id: string): number =>
  design.livestock.find((l) => l.speciesId === id)?.count ?? 0;

test("a first plan is made of animals that shops sell", async () => {
  const kb = await loadKb();
  const all: string[] = [];
  for (const size of [tankOf(60, 30, 36), tankOf(76, 30, 46), tankOf(120, 40, 50)])
    for (const hardness of ["soft", "medium"] as const)
      for (const looks of [[], ["colourful"], ["shoal"], ["centrepiece"]] as const) {
        const answers = { ...NEW, size, looks: [...looks], tap: { kind: "estimate", hardness } };
        all.push(...recommend(answers as SetupAnswers, kb).flatMap(idsOf));
      }
  const common = all.filter((id) => kb.speciesById.get(id)?.popular);
  expect(common.length / all.length).toBeGreaterThan(0.8);
  // Snails that arrive on plants, and those that eat other snails, are never part of a plan.
  for (const id of ["bladder-snail", "assassin-snail"]) expect(all).not.toContain(id);
});

test("corydoras and cherry shrimp are offered, but not rare animals with spines or a ban", async () => {
  const kb = await loadKb();
  const all = (["soft", "medium"] as const).flatMap((hardness) =>
    [tankOf(60, 30, 36), tankOf(90, 45, 45)].flatMap((size) =>
      recommend(
        // Enough money for a complete tank: with less, a plan leaves the third group of fish for later.
        {
          ...NEW,
          size,
          budgetUsd: 1500,
          invertebrates: ["shrimp"],
          tap: { kind: "estimate", hardness },
        },
        kb,
      ).flatMap(idsOf),
    ),
  );
  expect(all.some((id) => id.endsWith("corydoras"))).toBe(true);
  expect(all).toContain("cherry-shrimp");
  for (const id of all) {
    const s = kb.speciesById.get(id)!;
    if (s.flags.includes("venomous") || s.flags.includes("invasive-regulated"))
      expect(s.popular, id).toBe(true);
  }
});

test("a wish in slightly unsuitable water stays, with a word about it", async () => {
  const kb = await loadKb();
  // Honey gouramis take up to 15 dGH.
  const hard = { ...NEW, size: tankOf(76, 30, 46), mustHave: ["honey-gourami"] };
  const tap: SetupAnswers["tap"] = { kind: "measured", ph: 7.4, gh: 17, kh: 7, nitrate: 5 };
  const plans = recommend({ ...hard, tap }, kb);
  expect(plans.length).toBeGreaterThan(0);
  for (const plan of plans) {
    expect(idsOf(plan)).toContain("honey-gourami");
    expect(plan.cautions.some((l) => /too hard for honey gouramis/.test(l.text))).toBe(true);
  }
  // Far outside it, the plan gives both figures.
  const neon = recommend({ ...NEW, tap: HARD, mustHave: ["neon-tetra"] }, kb);
  expect(neon.length).toBeGreaterThan(0);
  for (const plan of neon)
    expect(textOf(plan, "unsuitable:neon-tetra")).toMatch(/need 1 to 12 dGH.* has 16 dGH/);
});

const textOf = ({ cautions }: Recommendation, id: string): string | undefined =>
  cautions.find((line) => line.id === id)?.text;

test("a small tank in hard water still gets a plan", async () => {
  const kb = await loadKb();
  for (const size of [tankOf(30, 30, 30), tankOf(35, 35, 40), tankOf(41, 20, 25)])
    for (const hardness of ["soft", "medium", "hard"] as const) {
      const tap = { kind: "estimate", hardness } as const;
      const plans = recommend({ ...NEW, size, tap, light: "low" }, kb);
      expect(plans.length, JSON.stringify([size, hardness])).toBeGreaterThan(0);
    }
});

test("a large cool tank gets a filter that is ready in time", async () => {
  const kb = await loadKb();
  const size = tankOf(121.9, 33, 53.3);
  const plans = recommend(
    { ...NEW, size, temperature: "unheated", plants: "none", budgetUsd: 150 },
    kb,
  );
  expect(plans.length).toBeGreaterThan(1);
  for (const { design } of plans) expect(staysClear(design, kb)).toBe(true);
});

test("a low budget does not leave a large tank nearly empty", async () => {
  const kb = await loadKb();
  const size = tankOf(121.9, 45.7, 53.3);
  for (const mustHave of [[], ["neon-tetra"]])
    for (const { design } of recommend({ ...NEW, size, budgetUsd: 150, mustHave }, kb))
      expect(Math.max(...design.livestock.map((l) => l.count))).toBeGreaterThanOrEqual(10);
});

test("a tank too small for a wish says what stands in the way of a larger one", async () => {
  const kb = await loadKb();
  const space = { kind: "space", lengthCm: 120, widthCm: 50, heightCm: 60 } as const;
  const wish = { ...NEW, mustHave: ["cardinal-tetra"] };
  for (const plan of recommend({ ...wish, size: { ...space, maxL: 46 } }, kb))
    expect(textOf(plan, "sizeLimit")).toBe(RECOMMEND_COPY.cautions.sizeWeight);
  // One plan keeps to a low budget and another shows what the wish takes. Nothing fits the budget here, so the wish leads.
  const cheap = recommend({ ...wish, size: space, budgetUsd: 300 }, kb);
  expect(idsOf(cheap[0])).toContain("cardinal-tetra");
  expect(cheap.map((plan) => textOf(plan, "sizeLimit"))).toContain(
    RECOMMEND_COPY.cautions.sizeBudget,
  );
});

test("a plan is named after the pair or the single fish that was asked for", async () => {
  const kb = await loadKb();
  const titles = (mustHave: string[], size: SetupAnswers["size"]) =>
    recommend({ ...NEW, looks: ["tiny"], mustHave, size }, kb).map((r) => r.title);
  const betta = titles(["betta"], tankOf(60, 30, 36));
  expect(betta.length).toBeGreaterThan(1);
  for (const title of betta) expect(title).toMatch(/betta/i);
  // Nothing about a goldfish is tiny, and no other fish are put beside it.
  for (const title of titles(["fantail-goldfish"], tankOf(100, 40, 50)))
    expect(title).toMatch(/^A tank for fantail/);
});

test("group sizes stay sensible in a large tank", async () => {
  const kb = await loadKb();
  const size = tankOf(120, 40, 50);
  for (const mustHave of [["pepper-corydoras"], ["honey-gourami"], []])
    for (const invertebrates of [["shrimp" as const], []])
      for (const { design } of recommend({ ...NEW, size, mustHave, invertebrates }, kb))
        for (const { speciesId, count } of design.livestock) {
          const s = kb.speciesById.get(speciesId);
          // Large shrimp that live on what the current brings, and gouramis, are not shoaling animals.
          if (s?.kind === "shrimp" && s.diet === "filter-feeder")
            expect(count, speciesId).toBeLessThanOrEqual(4);
          if (s?.group === "gourami")
            expect(count, speciesId).toBeLessThanOrEqual(Math.max(6, s.minGroup));
        }
});

test("as many wishes as work together stay, and a plan never names an animal it holds as left out", async () => {
  const kb = await loadKb();
  const mustHave = ["cherry-barb", "honey-gourami", "neon-tetra"];
  const plans = recommend(
    {
      ...NEW,
      size: tankOf(60, 30, 36),
      tap: SOFT,
      experience: "some",
      invertebrates: ["shrimp"],
      mustHave,
    },
    kb,
  );
  expect(plans.length).toBeGreaterThan(0);
  for (const plan of plans) {
    const held = mustHave.filter((id) => idsOf(plan).includes(id));
    expect(held.length).toBeGreaterThanOrEqual(2);
    const said = plan.cautions.map((l) => l.text).filter((text) => /left out|leaves/.test(text));
    const names: Record<string, RegExp> = {
      "cherry-barb": /cherry barbs/i,
      "honey-gourami": /honey gouramis/i,
      "neon-tetra": /neon tetras/i,
    };
    for (const id of mustHave)
      expect(
        said.some((text) => names[id].test(text)),
        id,
      ).toBe(!held.includes(id));
  }
});

test("shrimp that somebody asks for may live in slightly hard water", async () => {
  const kb = await loadKb();
  const tap = { kind: "estimate", hardness: "hard" } as const;
  const plans = recommend({ ...NEW, size: tankOf(30, 30, 30), tap, invertebrates: ["shrimp"] }, kb);
  const [plan] = plans.filter((r) => idsOf(r).includes("cherry-shrimp"));
  expect(plan.cautions.some((l) => /too hard for .*cherry shrimp/.test(l.text))).toBe(true);
});

test("a wish stays in a tank that is a little small for it, with a word about it", async () => {
  const kb = await loadKb();
  for (const id of ["molly", "rummy-nose-tetra", "pearl-gourami"]) {
    const tap: SetupAnswers["tap"] =
      id === "molly"
        ? { kind: "measured", ph: 7.8, gh: 17, kh: 9, nitrate: 5 }
        : { kind: "measured", ph: 6.8, gh: 6, kh: 4, nitrate: 5 };
    const plans = recommend({ ...NEW, size: tankOf(76.2, 30.5, 45.7), tap, mustHave: [id] }, kb);
    expect(plans.length, id).toBeGreaterThan(0);
    for (const plan of plans) {
      expect(idsOf(plan), id).toContain(id);
      expect(plan.cautions.some((l) => /a little small for/.test(l.text))).toBe(true);
    }
  }
});

test("plans in one list differ in more than a snail, and in their titles", async () => {
  const kb = await loadKb();
  for (const mustHave of [["nerite-snail"], ["betta"], ["betta", "cherry-shrimp"], ["neon-tetra"]])
    for (const size of [tankOf(40, 25, 25), tankOf(60, 30, 36)]) {
      const plans = recommend({ ...NEW, size, mustHave, invertebrates: ["snails"] }, kb);
      const titles = plans.map((r) => r.title);
      expect(new Set(titles).size, titles.join(" | ")).toBe(titles.length);
      const stock = plans.map((r) =>
        idsOf(r)
          .filter((id) => kb.speciesById.get(id)?.kind !== "snail")
          .sort()
          .join(),
      );
      expect(new Set(stock).size, stock.join(" | ")).toBe(stock.length);
    }
});

test("no plan pairs relatives that interbreed, or a fish with one it may chase, unasked", async () => {
  const kb = await loadKb();
  for (const mustHave of [["platy"], ["panda-corydoras", "honey-gourami"], ["zebra-danio"], []])
    for (const size of [tankOf(76, 30, 46), tankOf(120, 40, 50)])
      for (const plan of recommend({ ...NEW, size, mustHave }, kb))
        expect(
          plan.cautions.filter((l) => /^(hybrids|pushy|nipping-slow|territory):/.test(l.id)),
        ).toEqual([]);
});

test("the smallest group never overfills the smallest tank that its record names", async () => {
  const kb = await loadKb();
  for (const s of kb.species) {
    if (s.kind !== "fish") continue;
    const side = Math.sqrt((s.minTankL * 1000) / s.minTankLengthCm);
    const empty = defaultDesign();
    const design = {
      ...empty,
      tank: { ...empty.tank, lengthCm: s.minTankLengthCm, widthCm: side, heightCm: side },
      livestock: [{ speciesId: s.id, count: s.minGroup }],
      plants: [],
    };
    expect(stocking(design, kb).percent, s.id).toBeLessThanOrEqual(100);
  }
});

test("a betta comes without the shrimp that it may hunt, and the plan says so", async () => {
  const kb = await loadKb();
  const plans = recommend(
    {
      ...NEW,
      size: tankOf(30, 30, 30),
      tap: { kind: "measured", ph: 7, gh: 7, kh: 4, nitrate: 5 },
      mustHave: ["betta"],
      invertebrates: ["shrimp"],
    },
    kb,
  );
  expect(plans.length).toBeGreaterThan(0);
  for (const plan of plans) {
    expect(idsOf(plan).some((id) => kb.speciesById.get(id)?.kind === "shrimp")).toBe(false);
    expect(plan.cautions.map((l) => l.id)).toContain("noShrimp");
  }
});

test("fish that clean are helpers, not a shoal", async () => {
  const kb = await loadKb();
  const size = tankOf(122, 46, 53);
  for (const plan of recommend({ ...NEW, size, mustHave: ["siamese-algae-eater"] }, kb))
    expect(countOf(plan, "siamese-algae-eater")).toBeLessThanOrEqual(6);
});

test("one animal is named in the singular", async () => {
  const kb = await loadKb();
  const size = tankOf(122, 46, 53);
  for (const plan of recommend({ ...NEW, size, mustHave: ["bristlenose-pleco"] }, kb)) {
    if (countOf(plan, "bristlenose-pleco") !== 1) continue;
    const lines = [...plan.reasons, ...plan.cautions].map((l) => l.text).join(" ");
    expect(lines).toMatch(/bristlenose pleco/);
    expect(lines).not.toMatch(/bristlenose plecos/);
  }
});

test("fish from the rift lakes and goldfish keep to their own kind", async () => {
  const kb = await loadKb();
  const lake = /^(malawi|tanganyika)-cichlid$/;
  for (const mustHave of [["guppy"], ["platy"], ["electric-yellow-cichlid"], []])
    for (const size of [tankOf(60, 30, 36), tankOf(122, 46, 53)])
      for (const looks of [["unusual"], ["colourful"]] as const)
        for (const plan of recommend(
          { ...NEW, tap: HARD, size, mustHave, looks: [...looks] },
          kb,
        )) {
          const fish = idsOf(plan).flatMap((id) => {
            const s = kb.speciesById.get(id);
            return s?.kind === "fish" ? [s] : [];
          });
          const fromLake = fish.filter(
            (s) => lake.test(s.group) || /lake (malawi|tanganyika)/i.test(s.origin),
          );
          if (fish.some((s) => lake.test(s.group)))
            expect(fromLake, plan.title).toHaveLength(fish.length);
        }
});

test("fish from cool water rarely star in a tropical tank unless asked for", async () => {
  const kb = await loadKb();
  const hot = (plan: Recommendation): boolean =>
    idsOf(plan).some((id) => {
      const s = kb.speciesById.get(id);
      return (
        s?.kind === "fish" &&
        s.flags.includes("cool-water") &&
        plan.design.water.tempC > s.tempC[1] - 2
      );
    });
  const plans = [tankOf(76, 30, 30), tankOf(76, 30, 46), tankOf(91, 46, 41)].flatMap((size) =>
    [SOFT, HARD].flatMap((tap) => recommend({ ...NEW, tap, size }, kb)),
  );
  expect(plans.length).toBeGreaterThan(12);
  expect(plans.filter(hot).length / plans.length).toBeLessThan(0.2);
  const [first] = recommend(
    { ...NEW, tap: HARD, size: tankOf(91, 46, 41), mustHave: ["paradise-fish"] },
    kb,
  );
  expect(first && idsOf(first)).toContain("paradise-fish");
});

test("two kinds of fish that were asked for may fill a small tank on their own", async () => {
  const kb = await loadKb();
  const wishes = ["honey-gourami", "bronze-corydoras"];
  const plans = recommend(
    { ...NEW, size: tankOf(60, 30, 36), mustHave: wishes, looks: ["natural"], budgetUsd: 750 },
    kb,
  );
  expect(plans.some((plan) => wishes.every((id) => idsOf(plan).includes(id)))).toBe(true);
});

test("a single animal has its article in the title", async () => {
  const kb = await loadKb();
  const titles = [["bristlenose-pleco", "betta"], ["betta", "cherry-barb"], ["dwarf-gourami"]]
    .flatMap((mustHave) =>
      recommend(
        { ...NEW, size: tankOf(76, 30, 46), mustHave, looks: ["centrepiece", "colourful"] },
        kb,
      ),
    )
    .map((plan) => plan.title);
  expect(titles.length).toBeGreaterThan(4);
  for (const title of titles)
    expect(title).not.toMatch(/ (with|above|and) (betta|bristlenose pleco|dwarf gourami)$/);
});

test("a tank that the planner picks is large enough for the animals asked for", async () => {
  const kb = await loadKb();
  const space: SetupAnswers["size"] = { kind: "space", lengthCm: 100, widthCm: 45, heightCm: 60 };
  const cases: [string[], SetupAnswers["tap"]][] = [
    [["german-blue-ram", "cardinal-tetra"], SOFT],
    [["guppy"], HARD],
    [["pepper-corydoras"], SOFT],
  ];
  for (const [mustHave, tap] of cases)
    for (const budgetUsd of [150, 400, 700, 1200])
      for (const plan of recommend({ ...NEW, tap, size: space, mustHave, budgetUsd }, kb))
        expect(
          plan.cautions.filter((line) => line.id.startsWith("tank-size")),
          `${plan.title} for ${budgetUsd}`,
        ).toEqual([]);
});

test("a plan over the budget is not far dearer than the wishes take", async () => {
  const kb = await loadKb();
  const mustHave = ["german-blue-ram", "cardinal-tetra"];
  const plans = recommend(
    {
      ...NEW,
      temperature: "any",
      tap: SOFT,
      size: { kind: "space", lengthCm: 100, widthCm: 45, heightCm: 60 },
      mustHave,
      budgetUsd: 700,
    },
    kb,
  );
  expect(mustHave.every((id) => plans[0] && idsOf(plans[0]).includes(id))).toBe(true);
  expect(plans[0]?.budget.setup.mid).toBeLessThan(900);
});

const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };

test("a reader who counts in gallons gets a tank that shops there sell by name", async () => {
  const kb = await loadKb();
  const cases: [space: [number, number, number], mustHave: string[], budgetUsd: number][] = [
    [[60, 35, 45], [], 400],
    [[90, 45, 50], ["neon-tetra"], 400],
    [[90, 45, 50], [], 1500],
    [[130, 60, 60], ["angelfish"], 1500],
  ];
  for (const [[lengthCm, widthCm, heightCm], mustHave, budgetUsd] of cases) {
    const size = { kind: "space", lengthCm, widthCm, heightCm } as const;
    const plans = recommend({ ...NEW, size, mustHave, budgetUsd }, kb, { prefs: US });
    expect(plans.length).toBeGreaterThan(0);
    for (const { design, title } of plans)
      expect(tankSizeName(design.tank, US), title).toMatch(/gallon/);
  }
  // A space below the smallest shop tank still gets a tank, which is made to measure.
  const nook = { kind: "space", lengthCm: 38, widthCm: 30, heightCm: 35 } as const;
  for (const { design } of recommend({ ...NEW, size: nook }, kb, { prefs: US }))
    expect(design.tank.lengthCm).toBeLessThanOrEqual(38);
});

test("the animal that was asked for leads the title, whatever theme the plan came from", async () => {
  const kb = await loadKb();
  const names: [string, RegExp][] = [
    ["tiger-barb", /^(lively |a (large )?shoal of )?tiger barbs/i],
    ["discus", /^(a (large )?shoal of |a tank for )?discus/i],
    ["kuhli-loach", /^kuhli loaches/i],
    ["bronze-corydoras", /^bronze corydoras/i],
  ];
  for (const [id, name] of names) {
    const wish: SetupAnswers = { ...NEW, temperature: "any", mustHave: [id], budgetUsd: 2000 };
    const plans = recommend({ ...wish, tap: SOFT, size: tankOf(183, 46, 53) }, kb).filter((plan) =>
      idsOf(plan).includes(id),
    );
    expect(plans.length, id).toBeGreaterThan(0);
    for (const plan of plans) {
      expect(plan.title).toMatch(name);
      expect(plan.leadId).toBe(id);
    }
  }
});

test("a tank that takes care holds one group of the wish and no other fish", async () => {
  const kb = await loadKb();
  const ten = { ...NEW, size: tankOf(50.8, 25.4, 30.5), tap: SOFT };
  const fish = (plan: Recommendation): string[] =>
    idsOf(plan).filter((id) => kb.speciesById.get(id)?.kind === "fish");
  const plans = recommend({ ...ten, mustHave: ["neon-tetra"] }, kb);
  expect(plans.length).toBeGreaterThan(0);
  for (const plan of plans) {
    expect(fish(plan)).toEqual(["neon-tetra"]);
    expect(countOf(plan, "neon-tetra")).toBe(8);
    expect(textOf(plan, "tank-size:neon-tetra")).toMatch(/is small for/);
  }
  const both = recommend({ ...ten, mustHave: ["neon-tetra", "honey-gourami"] }, kb);
  for (const plan of both) {
    expect(fish(plan)).toHaveLength(1);
    expect(plan.cautions.some((line) => line.id.startsWith("oneGroup:"))).toBe(true);
  }
  // Nobody asked for them, so they are not in the plan of such a tank.
  for (const plan of recommend(ten, kb)) expect(idsOf(plan)).not.toContain("neon-tetra");
});

test("a new keeper finds the whole first plan in a shop nearby", async () => {
  const kb = await loadKb();
  for (const hardness of ["soft", "medium", "hard"] as const) {
    const [plan] = recommend({ ...NEW, tap: { kind: "estimate", hardness } }, kb);
    for (const id of idsOf(plan)) expect(kb.speciesById.get(id)?.soldAt, id).toBe("chain");
  }
});

import { describe, expect, it } from "vite-plus/test";
import { FILTER_READY } from "../copy/chemistry";
import { loadKb } from "../data";
import { fixtureKb } from "../data/fixtures";
import type { Kb } from "../data/kb";
import type { Species } from "../data/schema";
import { checkAddition, checkTank, pairIssues, parameterWindow } from "./compatibility";
import { defaultDesign } from "./defaults";
import { stocking } from "./stocking";
import { fixtureTank } from "./testing";
import type { Issue, Preferences, TankDesign } from "./types";
import { METRIC } from "./units";

const kb = fixtureKb();
const IMPERIAL: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };
const stock = (counts: Record<string, number>) =>
  Object.entries(counts).map(([speciesId, count]) => ({ speciesId, count }));
/** Large enough that size rules stay quiet unless a test asks for them. */
const roomy = { lengthCm: 200, widthCm: 60, heightCm: 60 };
const tank = (
  counts: Record<string, number>,
  rest: Parameters<typeof fixtureTank>[0] = {},
): TankDesign =>
  fixtureTank({ livestock: stock(counts), ...rest, tank: { ...roomy, ...rest.tank } });
const rule = (issues: readonly Issue[], name: string): Issue | undefined =>
  issues.find((i) => i.id.split(":")[0] === name);
const find = (id: string): Species => {
  const s = kb.speciesById.get(id);
  if (!s) throw new Error(`no fixture ${id}`);
  return s;
};

describe("a sensible tank", () => {
  it("has nothing to stop or warn about", () => {
    const d = tank({ "neon-tetra": 12, "bronze-corydoras": 8 }, { plantLevel: "heavy" });
    expect(checkTank(d, kb).filter((i) => i.severity !== "note")).toEqual([]);
  });

  it("has nothing to say when it is empty, and ignores unknown ids", () => {
    expect(checkTank(tank({}), kb)).toEqual([]);
    expect(checkTank(tank({ "retired-id": 5 }), kb)).toEqual([]);
  });

  it("keeps the sample tank free of stops", () => {
    expect(checkTank(defaultDesign(), kb).filter((i) => i.severity === "stop")).toEqual([]);
  });
});

describe("shared water", () => {
  it("finds the common window and who sets each edge", () => {
    const w = parameterWindow(tank({ "neon-tetra": 8, "pearl-gourami": 2 }), kb);
    expect(w.tempC).toEqual({
      low: 24,
      high: 26,
      overlaps: true,
      lowFrom: "pearl-gourami",
      highFrom: "neon-tetra",
    });
    expect(parameterWindow(tank({ "neon-tetra": 8, discus: 5 }), kb).tempC?.overlaps).toBe(false);
    expect(parameterWindow(tank({}), kb)).toEqual({ tempC: null, ph: null, gh: null });
  });

  it("includes plants", () => {
    const d = tank({ "common-goldfish": 1 }, { plants: [{ plantId: "java-fern", count: 1 }] });
    expect(parameterWindow(d, kb).tempC?.lowFrom).toBe("java-fern");
  });

  it("names the odd one out instead of every pair", () => {
    const mixed = tank({
      "white-cloud-mountain-minnow": 8,
      "cardinal-tetra": 10,
      "neon-tetra": 10,
    });
    const i = rule(checkTank(mixed, kb), "temp-overlap");
    expect(i?.title).toBe(
      "White Cloud Mountain minnows need a different temperature from cardinal tetras",
    );
    expect(i?.detail).toContain("14 to 22 °C");
    // They live here, so they move out. Before they are bought they stay in the shop.
    expect(i?.fix).toBe(
      "Move White Cloud Mountain minnows to another tank, or ask a shop or a local club to take them. Never release them. Everything else is comfortable at 23 to 26 °C.",
    );
    const planned = rule(checkTank({ ...mixed, status: "planning" }, kb), "temp-overlap");
    expect(planned?.fix).toBe(
      "Leave out White Cloud Mountain minnows. Everything else is comfortable at 23 to 26 °C.",
    );
  });

  it("reports pH and hardness together when they share a cause", () => {
    const issues = checkTank(
      tank(
        { "endlers-livebearer": 6, "marbled-hatchetfish": 8, "cardinal-tetra": 10 },
        { water: { ph: 7, gh: 9 } },
      ),
      kb,
    );
    expect(issues.filter((i) => i.id.includes("overlap"))).toHaveLength(1);
  });

  it("compares animals with the user's own water and softens estimates", () => {
    const measured = tank({ "yellow-lab": 8 }, { water: { ph: 6, gh: 3 } });
    const i = rule(checkTank(measured, kb), "water-soft-gh-ph");
    expect(i?.severity).toBe("stop");
    expect(i?.title).toBe("The water is too soft and too acidic for electric yellow cichlids");
    const estimated = { ...measured, water: { ...measured.water, source: "estimated" as const } };
    const soft = rule(checkTank(estimated, kb), "water-soft-gh-ph");
    expect(soft?.severity).toBe("warn");
    expect(soft?.fix).toContain("test your water");
  });

  it("talks about the hardness that is off, not the other one", () => {
    const fix = (
      stocked: Record<string, number>,
      water: Partial<TankDesign["water"]>,
      id: string,
    ) => rule(checkTank(tank(stocked, { water: { source: "measured", ...water } }), kb), id)?.fix;
    const soft = fix({ guppy: 6 }, { ph: 7.4, gh: 2 }, "water-soft-gh");
    expect(soft).toContain("general hardness (GH)");
    expect(soft).not.toContain("KH");
    const acidic = fix({ guppy: 6 }, { ph: 6, gh: 12 }, "water-soft-ph");
    expect(acidic).toContain("carbonate hardness (KH)");
    expect(acidic).not.toContain("GH");
  });

  it("says when the tank is too cool and what to aim for", () => {
    const i = rule(checkTank(tank({ discus: 6 }, { water: { ph: 6.5, gh: 4 } }), kb), "temp-low");
    expect(i?.fix).toBe("Set the heater to keep the water at 28 to 31 °C.");
  });

  it("does not talk about a heater that is not there", () => {
    const fix = (counts: Record<string, number>, tempC: number, heater: boolean) =>
      checkTank(tank(counts, { water: { tempC }, equipment: { heater } }), kb).find(
        (i) => i.topic === "temperature",
      )?.fix;
    expect(fix({ discus: 6 }, 25, false)).toBe(
      "Add a heater and set it to keep the water at 28 to 31 °C.",
    );
    expect(fix({ "neon-tetra": 10 }, 31, true)).toMatch(/^Turn the heater down first/);
    expect(fix({ "neon-tetra": 10 }, 31, false)).toMatch(/^Aim for .* use a fan or chiller.$/);
    const narrow = [{ ...find("neon-tetra"), id: "warm", tempC: [25.5, 28] as [number, number] }];
    const both = {
      ...kb,
      speciesById: new Map([...kb.speciesById, ...narrow.map((s) => [s.id, s] as const)]),
    };
    for (const heater of [true, false]) {
      const d = tank(
        { warm: 10, "neon-tetra": 10 },
        { water: { tempC: 26 }, equipment: { heater } },
      );
      const text = rule(checkTank(d, both), "temp-narrow");
      expect(text?.fix?.startsWith("Set the heater")).toBe(heater);
    }
  });

  it("doubts only the value that was not measured", () => {
    const check = (measured: ("ph" | "gh")[]) =>
      rule(
        checkTank(
          tank({ guppy: 6 }, { water: { ph: 5.2, gh: 2, source: "estimated", measured } }),
          kb,
        ),
        "water-soft-gh-ph",
      );
    expect(check([])).toMatchObject({
      severity: "warn",
      fix: expect.stringMatching(/^These are estimates/),
    });
    // The measured pH alone is reason enough to stop.
    expect(check(["ph"])).toMatchObject({
      severity: "stop",
      fix: expect.stringMatching(/^The hardness is an estimate/),
    });
    expect(check(["gh"])?.fix).toMatch(/^The pH is an estimate/);
    expect(check(["ph", "gh"])?.fix).toMatch(/^Choose animals/);
  });

  it("writes in the reader's units", () => {
    const us = { volume: "gal", length: "in", temp: "F", currency: "USD" } as const;
    const issues = checkTank(tank({ discus: 6 }), kb, us);
    expect(rule(issues, "temp-low")?.detail).toContain("82 to 88 °F");
  });
});

describe("space and numbers", () => {
  it("lists every species a small tank fails in one issue per severity", () => {
    const small = tank(
      { oscar: 1, "common-goldfish": 1 },
      { tank: { lengthCm: 60, widthCm: 30, heightCm: 40 } },
    );
    const issues = checkTank(small, kb).filter((i) => i.topic === "space");
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe("stop");
    expect(issues[0].speciesIds).toEqual(expect.arrayContaining(["oscar", "common-goldfish"]));
  });

  it("asks for the missing animals only when they fit", () => {
    const fits = rule(checkTank(tank({ "neon-tetra": 5 }), kb), "group-size");
    expect(fits?.fix).toBe("Add 3 neon tetras.");
    const full = tank({ "neon-tetra": 5, oscar: 5 });
    expect(rule(checkTank(full, kb), "group-size")?.fix).toContain("no room");
  });

  it("treats a small group of fin nippers as more serious", () => {
    expect(rule(checkTank(tank({ "tiger-barb": 5 }), kb), "group-size")?.severity).toBe("warn");
    expect(rule(checkTank(tank({ "neon-tetra": 6 }), kb), "group-size")?.severity).toBe("note");
  });

  it("reports overstocking by level", () => {
    const at = (count: number) =>
      rule(
        checkTank(
          tank({ "neon-tetra": count }, { tank: { lengthCm: 60, widthCm: 30, heightCm: 40 } }),
          kb,
        ),
        "bioload",
      );
    expect(at(20)).toBeUndefined();
    expect(at(32)?.severity).toBe("note");
    // As red as the level itself, from the first percent above 100.
    expect(at(50)?.severity).toBe("stop");
    expect(at(90)?.title).toMatch(/severely/);
  });

  it("suggests one male for species that need it", () => {
    expect(rule(checkTank(tank({ "yellow-lab": 8 }), kb), "male-ratio")?.detail).toContain(
      "only 1 should be male",
    );
  });

  it("leaves no room for a male in a pair of livebearers", () => {
    const ratio = (stocked: Record<string, number>) =>
      rule(checkTank(tank(stocked), kb), "male-ratio")?.detail;
    expect(ratio({ guppy: 2 })).toContain("should both be female");
    expect(ratio({ guppy: 6 })).toContain("no more than 2 should be male");
  });
});

describe("animals together", () => {
  it("separates certain predation from a risk", () => {
    const oscar = rule(checkTank(tank({ oscar: 1, "neon-tetra": 10 }), kb), "predation");
    expect(oscar).toMatchObject({ severity: "stop", title: "Oscars will eat neon tetras" });
    const angel = rule(checkTank(tank({ angelfish: 2, "neon-tetra": 10 }), kb), "predation");
    expect(angel).toMatchObject({ severity: "warn", title: "Angelfish may eat neon tetras" });
    expect(
      rule(checkTank(tank({ "bristlenose-pleco": 1, "neon-tetra": 10 }), kb), "predation"),
    ).toBeUndefined();
  });

  it("does not call every size difference predation", () => {
    const calm = checkTank(tank({ angelfish: 2, "bronze-corydoras": 8 }), kb);
    expect(rule(calm, "predation")).toBeUndefined();
    expect(
      rule(checkTank(tank({ "pearl-gourami": 2, "neon-tetra": 10 }), kb), "predation"),
    ).toBeUndefined();
  });

  it("merges one hunter's victims and does not repeat them as bullying", () => {
    const issues = checkTank(tank({ oscar: 1, "neon-tetra": 10, "bronze-corydoras": 6 }), kb);
    expect(issues.filter((i) => i.topic === "predation")).toHaveLength(1);
    expect(rule(issues, "bullying")).toBeUndefined();
  });

  it("covers bettas with gouramis, showy fish and each other", () => {
    const issues = checkTank(tank({ betta: 2, "pearl-gourami": 2, guppy: 6 }), kb);
    expect(rule(issues, "labyrinth")).toMatchObject({
      severity: "stop",
      title: "Bettas are likely to fight with pearl gouramis",
    });
    expect(rule(issues, "mistaken-rival")?.speciesIds).toEqual(["betta", "guppy"]);
    expect(rule(issues, "conspecific")?.fix).toBe("Keep only one.");
    expect(rule(issues, "conspecific")?.severity).toBe("stop");
  });

  it("allows a pair of cichlids but not a crowd", () => {
    const severity = (count: number) =>
      rule(checkTank(tank({ oscar: count }, { tank: { lengthCm: 150 } }), kb), "conspecific")
        ?.severity;
    expect(severity(1)).toBeUndefined();
    expect(severity(2)).toBe("note");
    expect(severity(3)).toBe("stop");
  });

  it("warns about fin nippers and long fins", () => {
    const issues = checkTank(tank({ "tiger-barb": 10, angelfish: 2, betta: 1 }), kb);
    const nips = issues.filter((i) => i.topic === "nipping");
    expect(nips.map((i) => [i.severity, i.speciesIds[1]])).toEqual([
      ["stop", "betta"],
      ["warn", "angelfish"],
    ]);
  });

  it("explains goldfish with tropical fish once", () => {
    const issues = checkTank(
      tank({ "common-goldfish": 2, "neon-tetra": 10, "cardinal-tetra": 10 }),
      kb,
    );
    expect(rule(issues, "goldfish-tropical")?.severity).toBe("stop");
    expect(rule(issues, "temp-overlap")).toBeUndefined();
    expect(rule(issues, "predation")).toBeUndefined();
  });

  it("keeps Rift Lake cichlids away from soft-water ones", () => {
    const issues = checkTank(tank({ "yellow-lab": 8, brichardi: 2, discus: 6 }), kb).filter((i) =>
      i.id.startsWith("cichlid-mix"),
    );
    expect(issues.map((i) => i.severity)).toEqual(["stop", "warn"]);
    expect(issues[0].speciesIds).toEqual(
      expect.arrayContaining(["yellow-lab", "brichardi", "discus"]),
    );
    expect(issues[0].detail).toContain("African Rift Lakes");
  });

  it("keeps loners alone and mentions salt separately", () => {
    const issues = checkTank(tank({ "green-spotted-puffer": 1, guppy: 6 }), kb);
    expect(rule(issues, "species-only")?.severity).toBe("stop");
    expect(rule(issues, "brackish")?.severity).toBe("note");
    expect(rule(issues, "nipping")).toBeUndefined();
  });

  it("protects shrimp and snails", () => {
    const issues = checkTank(
      tank({ "yoyo-loach": 6, "cherry-shrimp": 20, "nerite-snail": 3, betta: 1 }),
      kb,
    );
    expect(rule(issues, "shrimp-eaten")).toMatchObject({
      severity: "stop",
      speciesIds: ["yoyo-loach", "cherry-shrimp"],
    });
    expect(rule(issues, "shrimp-risk")).toMatchObject({
      severity: "note",
      speciesIds: ["betta", "cherry-shrimp"],
    });
    expect(rule(issues, "snails-eaten")?.speciesIds).toEqual(["yoyo-loach", "nerite-snail"]);
    expect(rule(issues, "medicine")?.detail).toContain("Copper kills");
  });

  it("knows who eats crabs, crayfish and snails without being called a snail eater", async () => {
    const real = await loadKb();
    const verdict = (hunter: string, prey: string) => {
      const found = checkTank(tank({ [hunter]: 1, [prey]: 3 }), real).filter(({ id }) =>
        /^(crustaceans-eaten|snails-eaten|snail-risk):?/.test(id),
      );
      return found.map((i) => `${i.id.split(":")[0]} ${i.severity}`);
    };
    // Prey of a much larger hunter, and in danger after a moult when the hunter is not so much larger.
    expect(verdict("jaguar-cichlid", "cajun-dwarf-crayfish")).toEqual(["crustaceans-eaten stop"]);
    expect(verdict("angelfish", "mexican-dwarf-orange-crayfish")).toEqual([
      "crustaceans-eaten warn",
    ]);
    expect(verdict("common-goldfish", "pom-pom-crab")).toEqual(["crustaceans-eaten warn"]);
    // One centimetre and unarmed: no better off than a shrimp.
    expect(verdict("tiger-barb", "thai-micro-crab")).toEqual(["crustaceans-eaten stop"]);
    expect(verdict("betta", "thai-micro-crab")).toEqual(["crustaceans-eaten warn"]);
    // A known snail eater is certain, a large hunter likely, and cichlids and goldfish bite.
    expect(verdict("oscar", "nerite-snail")).toEqual(["snails-eaten stop"]);
    expect(verdict("clown-loach", "nerite-snail")).toEqual(["snails-eaten warn"]);
    expect(verdict("assassin-snail", "ramshorn-snail")).toEqual(["snails-eaten warn"]);
    expect(verdict("silver-arowana", "nerite-snail")).toEqual(["snail-risk warn"]);
    expect(verdict("common-goldfish", "mystery-snail")).toEqual(["snail-risk note"]);
    // The knowledge base calls these good company.
    for (const [a, b] of [
      ["ember-tetra", "mexican-dwarf-orange-crayfish"],
      ["least-killifish", "cajun-dwarf-crayfish"],
      ["cherry-shrimp", "thai-micro-crab"],
      ["betta", "nerite-snail"],
      ["discus", "nerite-snail"],
    ])
      expect(verdict(a, b), `${a} with ${b}`).toEqual([]);
  });

  it("keeps small fish from mouths that are wider than their length suggests", async () => {
    const real = await loadKb();
    const eaten = (hunter: string, prey: string) =>
      checkTank(tank({ [hunter]: 2, [prey]: 10 }), real).find(
        (i) =>
          i.speciesIds.includes(hunter) && i.speciesIds.includes(prey) && i.severity !== "note",
      )?.severity;
    // Goldfish swallow what fits.
    expect(eaten("common-goldfish", "medaka")).toBe("stop");
    expect(eaten("common-goldfish", "white-cloud-mountain-minnow")).toBe("stop");
    // Killifish and leaf fish take prey that a tetra of their size could not.
    expect(eaten("golden-wonder-panchax", "guppy")).toBe("stop");
    expect(eaten("golden-wonder-panchax", "bronze-corydoras")).toBeUndefined();
  });

  it("warns about small fish beside cichlids and gouramis of a hand's length", async () => {
    const real = await loadKb();
    const eaten = (hunter: string, prey: string) =>
      pairIssues(real.speciesById.get(hunter)!, real.speciesById.get(prey)!, tank({})).find((i) =>
        i.id.startsWith("predation"),
      )?.severity;
    expect(eaten("blue-acara", "medaka")).toBe("warn");
    expect(eaten("electric-blue-acara", "neon-tetra")).toBe("warn");
    expect(eaten("electric-blue-acara", "lambchop-rasbora")).toBe("warn");
    // Grown angelfish take neons, not fish that are a little longer or deeper.
    expect(eaten("angelfish", "neon-tetra")).toBe("stop");
    expect(eaten("angelfish", "cardinal-tetra")).toBe("warn");
    expect(eaten("angelfish", "rummy-nose-tetra")).toBeUndefined();
    expect(eaten("angelfish", "harlequin-rasbora")).toBeUndefined();
    expect(eaten("moonlight-gourami", "neon-tetra")).toBe("warn");
    // Their records name these as good company.
    expect(eaten("pearl-gourami", "neon-tetra")).toBeUndefined();
    expect(eaten("discus", "cardinal-tetra")).toBeUndefined();
    expect(eaten("redhead-tapajos-eartheater", "rummy-nose-tetra")).toBeUndefined();
    expect(eaten("blue-acara", "congo-tetra")).toBeUndefined();
  });

  it("is easy on a gourami or ram without its own kind, and strict about a lone tetra", async () => {
    const real = await loadKb();
    const group = (id: string, count: number) =>
      rule(checkTank(tank({ [id]: count }), real), "group-size")?.severity;
    expect(group("honey-gourami", 1)).toBe("note");
    expect(group("bolivian-ram", 1) ?? "note").toBe("note");
    expect(group("neon-tetra", 1)).toBe("warn");
    expect(group("neon-tetra", 6)).toBe("note");
    expect(group("bronze-corydoras", 2)).toBe("warn");
  });

  it("names a cichlid that shares the floor with corydoras", async () => {
    const real = await loadKb();
    const pushy = (counts: Record<string, number>) =>
      rule(checkTank(tank(counts), real), "pushy")?.severity;
    expect(pushy({ kribensis: 2, "bronze-corydoras": 6 })).toBe("note");
  });

  it("follows the records that rule out some company", async () => {
    const real = await loadKb();
    const groups = new Set(real.species.map((s) => s.group as string));
    for (const s of real.species)
      for (const name of s.notWith ?? [])
        expect(groups.has(name) || real.speciesById.has(name), `${s.id}: ${name}`).toBe(true);
    const worst = (a: string, b: string) =>
      pairIssues(real.speciesById.get(a)!, real.speciesById.get(b)!, tank({}))[0]?.severity;
    expect(worst("serpae-tetra", "banded-gourami")).toBe("warn");
    expect(worst("tiger-barb", "honey-gourami")).toBe("warn");
    expect(["warn", "stop"]).toContain(worst("odessa-barb", "guppy"));
    expect(["warn", "stop"]).toContain(worst("chinese-algae-eater", "angelfish"));
  });

  it("keeps slow goldfish to other round-bodied goldfish", async () => {
    const real = await loadKb();
    const company = (id: string) =>
      rule(
        pairIssues(
          real.speciesById.get("lionhead-goldfish")!,
          real.speciesById.get(id)!,
          tank({}),
        ).filter((i) => i.severity !== "note"),
        "slow-goldfish",
      )?.severity;
    for (const id of ["paradise-fish", "gold-barb", "american-flagfish", "common-goldfish"])
      expect(company(id), id).toBe("warn");
    for (const id of ["lionhead-goldfish", "celestial-eye-goldfish", "oranda-goldfish"])
      expect(company(id), id).toBeUndefined();
  });

  it("uses one tolerance for tap water, without rounding errors", () => {
    // 7.4 - 7.2 is a little more than 0.2 in binary.
    const neon = { ...find("neon-tetra"), ph: [5.5, 7.2] as [number, number] };
    const own = { ...kb, speciesById: new Map([[neon.id, neon]]) };
    const at = (ph: number) =>
      checkTank(tank({ "neon-tetra": 10 }, { water: { ph } }), own).some((i) => i.topic === "ph");
    expect(at(7.4)).toBe(false);
    expect(at(7.5)).toBe(true);
  });

  it("keeps Malawi cichlids to company that can take it", async () => {
    const real = await loadKb();
    const bullied = (victim: string, count = 6) =>
      rule(
        checkTank(tank({ "electric-yellow-cichlid": 8, [victim]: count }), real),
        "malawi-company",
      )?.severity;
    for (const victim of ["guppy", "platy", "bronze-corydoras", "paradise-fish"])
      expect(bullied(victim), victim).toBe("stop");
    expect(bullied("mexican-dwarf-orange-crayfish", 1)).toBe("stop");
    expect(bullied("three-spot-gourami", 1)).toBe("warn");
    expect(bullied("yellow-tail-acei")).toBeUndefined();
    expect(bullied("synodontis-petricola", 4)).toBeUndefined();
    expect(bullied("bristlenose-pleco", 1)).toBeUndefined();
  });

  it("keeps fighting fish apart, and only warns about others with a patch each", async () => {
    const real = await loadKb();
    const rivals = (id: string, count: number, d = {}) =>
      rule(checkTank(tank({ [id]: count }, d), real), "conspecific")?.severity;
    const small = { tank: { lengthCm: 40, widthCm: 25, heightCm: 25 } };
    expect(rivals("betta", 2, small)).toBe("stop");
    expect(rivals("betta", 1, small)).toBeUndefined();
    expect(rivals("betta", 2)).toBe("stop");
    const large = { tank: { lengthCm: 300, widthCm: 80, heightCm: 80 } };
    expect(rivals("rainbow-shark", 2, small)).toBe("stop");
    expect(rivals("rainbow-shark", 2, large)).toBe("warn");
  });

  it("notes hybrids only between close relatives", () => {
    expect(
      rule(checkTank(tank({ guppy: 6, "endlers-livebearer": 6 }), kb), "hybrids"),
    ).toBeDefined();
    expect(rule(checkTank(tank({ guppy: 6, "cherry-shrimp": 20 }), kb), "hybrids")).toBeUndefined();
  });
});

describe("the tank itself", () => {
  const has = (name: string, d: TankDesign): boolean => rule(checkTank(d, kb), name) !== undefined;

  it("checks the lid, heater, filter and current", () => {
    expect(has("jumpers", tank({ "marbled-hatchetfish": 8 }, { tank: { lid: false } }))).toBe(true);
    expect(has("jumpers", tank({ "marbled-hatchetfish": 8 }))).toBe(false);
    const cold = tank({ "neon-tetra": 10 }, { equipment: { heater: false } });
    expect(rule(checkTank(cold, kb), "no-heater")?.severity).toBe("warn");
    expect(
      has(
        "no-heater",
        tank({ "white-cloud-mountain-minnow": 10 }, { equipment: { heater: false } }),
      ),
    ).toBe(false);
    // A room gets down to about 18 °C, so an animal whose range starts above that needs a heater too.
    const range = (tempC: [number, number]): Kb => ({
      ...kb,
      speciesById: new Map(
        [...kb.speciesById].map(([id, s]) => [id, id === "neon-tetra" ? { ...s, tempC } : s]),
      ),
    });
    expect(rule(checkTank(cold, range([19, 25])), "no-heater")).toBeDefined();
    expect(rule(checkTank(cold, range([18, 25])), "no-heater")).toBeUndefined();
    expect(
      has("no-filter", tank({ "neon-tetra": 10 }, { equipment: { filterType: "none" } })),
    ).toBe(true);
    expect(has("flow-strong", tank({ betta: 1 }, { equipment: { turnover: 12 } }))).toBe(true);
    expect(has("flow-weak", tank({ "zebra-pleco": 4 }, { equipment: { turnover: 3 } }))).toBe(true);
    expect(has("flow-mix", tank({ "zebra-pleco": 4, betta: 1 }))).toBe(true);
    const stuffy = tank(
      { "zebra-pleco": 4 },
      { equipment: { airStone: false, turnover: 6 }, water: { tempC: 28 } },
    );
    expect(rule(checkTank(stuffy, kb), "oxygen")?.severity).toBe("warn");
  });

  it("checks the substrate for barbels and the water", () => {
    const sharp = tank({ "bronze-corydoras": 8 }, { substrateId: "crushed-quartz-gravel" });
    expect(rule(checkTank(sharp, kb), "substrate-grain")).toMatchObject({
      severity: "warn",
      topic: "substrate",
    });
    expect(has("substrate-grain", tank({ "bronze-corydoras": 8 }))).toBe(false);
    const soil = tank(
      { guppy: 9 },
      { substrateId: "aqua-soil", water: { kh: 12, gh: 14, ph: 7.6 } },
    );
    expect(has("soil-hard-water", soil)).toBe(true);
    expect(has("soil-hard-fish", soil)).toBe(true);
  });

  it("says that a soil softens the water only when it does", () => {
    const active = [...kb.materialsById.values()].find(
      (m) => m.type === "substrate" && m.ph === "lowers" && m.hardness === "lowers",
    );
    if (!active) throw new Error("no fixture soil");
    const potting = { ...active, id: "potting-soil", hardness: "neutral" as const };
    const more = { ...kb, materialsById: new Map([...kb.materialsById, [potting.id, potting]]) };
    const on = (substrateId: string) =>
      checkTank(tank({ guppy: 9 }, { substrateId, water: { kh: 12, gh: 14, ph: 7.6 } }), more);
    expect(rule(on(active.id), "soil-hard-fish")).toMatchObject({
      topic: "hardness",
      detail: expect.stringContaining("softens"),
    });
    expect(rule(on(potting.id), "soil-hard-fish")).toMatchObject({
      topic: "ph",
      detail: expect.not.stringContaining("softens"),
    });
    // Hard water cannot use up what the soil does not have.
    expect(rule(on(potting.id), "soil-hard-water")).toBeUndefined();
  });

  it("gives the depth of sand in the reader's units", () => {
    const burrower = { ...find("bronze-corydoras"), id: "digger", flags: ["burrower" as const] };
    const more = { ...kb, speciesById: new Map([...kb.speciesById, [burrower.id, burrower]]) };
    const d = tank({ digger: 6 });
    d.scene.substrate = { ...d.scene.substrate, frontCm: 2, backCm: 2 };
    const fix = (prefs: Preferences) => rule(checkTank(d, more, prefs), "substrate-depth")?.fix;
    expect(fix(METRIC)).toContain("about 5 cm of fine sand");
    expect(fix(IMPERIAL)).toContain("about 2 in of fine sand");
  });

  it("reads wood and rock from the scene", () => {
    const piece = {
      id: "a",
      kind: "hardscape" as const,
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      tiltX: 0,
      tiltZ: 0,
      scale: 1,
      seed: 1,
    };
    const scene = {
      ...defaultDesign().scene,
      items: [
        { ...piece, asset: "spider-wood-a" },
        { ...piece, asset: "seiryu-b" },
      ],
    };
    const withScene = (d: TankDesign): TankDesign => ({ ...d, scene });
    expect(has("wood-hard-fish", withScene(tank({ "yellow-lab": 8 })))).toBe(true);
    expect(has("rock-soft-fish", withScene(tank({ "cardinal-tetra": 10 })))).toBe(true);
    expect(has("wood-eaters", tank({ "bristlenose-pleco": 1 }))).toBe(true);
    expect(has("wood-eaters", withScene(tank({ "bristlenose-pleco": 1 })))).toBe(false);
  });

  it("judges an ornament by what it is made of, not by what it looks like", async () => {
    const real = await loadKb();
    const hardens = (asset: string): boolean => {
      const { scene, ...rest } = tank({ "cardinal-tetra": 10 });
      const item = { id: "o", kind: "decor", x: 0, z: 0, rotY: 0, scale: 1, seed: 1 } as const;
      const items = [{ ...item, asset, y: 0, tiltX: 0, tiltZ: 0 }];
      const design = { ...rest, scene: { ...scene, items } };
      return rule(checkTank(design, real), "rock-soft-fish") !== undefined;
    };
    expect(hardens("texas-holey-rock")).toBe(true);
    // Resin that is painted as marble leaves the water alone.
    expect(hardens("broken-marble-column")).toBe(false);
    expect(hardens("amphora-whole")).toBe(false);
  });

  it("matches plants with what eats, digs up or outlasts them", () => {
    const plants = [
      { plantId: "java-fern", count: 2 },
      { plantId: "rotala-rotundifolia", count: 3 },
    ];
    const eaten = rule(checkTank(tank({ oscar: 1 }, { plants }), kb), "plants-eaten");
    expect(eaten?.title).toBe("Oscars will eat Rotala rotundifolia");
    expect(eaten?.fix).toContain("Java fern can stay");
    expect(has("plants-dug", tank({ "yellow-lab": 8 }, { plants }))).toBe(true);
    expect(has("plants-eaten", tank({ oscar: 1 }, { plants: plants.slice(0, 1) }))).toBe(false);
    const hot = tank({}, { plants, water: { tempC: 31 } });
    expect(rule(checkTank(hot, kb), "plant-water")?.detail).toContain("31 °C");
  });

  it("follows the cycle and the latest test", () => {
    expect(
      rule(checkTank(tank({ "neon-tetra": 10 }, { status: "planning" }), kb), "cycle-plan")
        ?.severity,
    ).toBe("note");
    expect(
      rule(checkTank(tank({ "neon-tetra": 10 }, { status: "cycling" }), kb), "not-cycled")
        ?.severity,
    ).toBe("warn");
    const tests = [
      { id: "new", at: "2026-02-02", ammonia: 1, nitrite: 0.3 },
      { id: "old", at: "2026-01-01", ammonia: 0 },
    ];
    const i = rule(checkTank(tank({ "neon-tetra": 10 }, { tests }), kb), "toxins");
    expect(i).toMatchObject({
      severity: "stop",
      title: expect.stringMatching(/^Change 50% of the water today, about \d+ L$/),
      detail: expect.stringContaining("ammonia at 1 ppm and nitrite at 0.3 ppm"),
    });
  });

  it("does not let a test of one toxin hide the other", () => {
    const tests = [
      { id: "a", at: "2026-02-01", ammonia: 0, nitrite: 2 },
      { id: "b", at: "2026-02-02", ammonia: 0 },
      { id: "c", at: "2026-02-03", ph: 7.2 },
    ];
    const i = rule(checkTank(tank({ "neon-tetra": 10 }, { tests }), kb), "toxins");
    expect(i?.severity).toBe("stop");
    expect(i?.detail).toContain("nitrite at 2 ppm");
    expect(i?.detail).not.toContain("ammonia at");
    const cleared = [...tests, { id: "d", at: "2026-02-04", nitrite: 0 }];
    expect(has("toxins", tank({ "neon-tetra": 10 }, { tests: cleared }))).toBe(false);
  });

  it("sends nobody shopping while the water is toxic", () => {
    const fix = (ammonia: number, status: TankDesign["status"] = "running") =>
      rule(
        checkTank(
          tank({ "neon-tetra": 3 }, { status, tests: [{ id: "a", at: "2026-02-01", ammonia }] }),
          kb,
        ),
        "group-size",
      )?.fix;
    expect(fix(0)).toMatch(/^Add \d+ neon tetras.$/);
    expect(fix(1)).toMatch(/^Wait until ammonia and nitrite both read 0 ppm. Then add \d+ neon/);
    expect(fix(1, "planning")).toMatch(/^Add/);
  });

  describe("a test with ammonia or nitrite in it", () => {
    const toxins = (
      test: Partial<TankDesign["tests"][number]>,
      over: Parameters<typeof tank>[1] = {},
      prefs = METRIC,
    ) =>
      rule(
        checkTank(
          tank(
            { "neon-tetra": 10 },
            { ...over, tests: [{ id: "t", at: "2026-02-02", ph: 7.4, ...test }] },
          ),
          kb,
          prefs,
        ),
        "toxins",
      );

    it("names a smaller change for a trace, in the reader's units", () => {
      expect(toxins({ ammonia: 0, nitrite: 0 })).toBeUndefined();
      expect(toxins({ ammonia: 0.1, nitrite: 0 })).toMatchObject({
        severity: "stop",
        title: expect.stringContaining("25%"),
        fix: expect.stringContaining("Feed less. Test again tomorrow."),
      });
      const low = toxins({ nitrite: 0.25 }, {}, IMPERIAL);
      expect(low?.severity).toBe("stop");
      expect(low?.title).toMatch(/^Change 25% of the water today, about [\d.]+ gal$/);
      // At pH 8.6 the same ammonia is already at the level that damages gills.
      expect(toxins({ ammonia: 0.3, ph: 8.6 })?.title).toContain("50%");
    });

    it("asks for more when the water makes even a trace toxic", () => {
      const i = toxins({ ammonia: 0.24, nitrite: 0, ph: 8.7, tempC: 27 });
      expect(i).toMatchObject({ severity: "stop", title: expect.stringContaining("50%") });
      expect(i?.detail).toContain("ammonia at 0.24 ppm. In warm, alkaline water");
    });

    it("suggests a conditioner that binds ammonia only when there is ammonia", () => {
      expect(toxins({ ammonia: 0.5 })?.fix).toContain("binds ammonia");
      const nitrite = toxins({ ammonia: 0, nitrite: 1 })?.fix;
      expect(nitrite).not.toContain("binds ammonia");
      expect(nitrite).toContain("air stone");
    });

    it("avoids one large change when acidic water holds a lot of ammonia", () => {
      const i = toxins({ ammonia: 6, ph: 6.4 });
      expect(i?.severity).toBe("stop");
      expect(i?.title).not.toMatch(/50%/);
      expect(i?.fix).toMatch(/^Add a conditioner that binds ammonia. Then change 10% \(\d+ L\)/);
      expect(toxins({ ammonia: 6, ph: 7.4 })?.title).toContain("50%");
    });

    it("covers both kinds of new tank while the filter matures", () => {
      const i = toxins({ ammonia: 2 }, { status: "cycling" });
      expect(i?.title).toBe("Do not add animals until ammonia and nitrite both read 0");
      expect(i?.detail).toContain("normal");
      expect(i?.fix).toMatch(
        /^If animals are already in the tank, change 50%.*Never add ammonia.$/,
      );
    });
  });

  it("speaks plainly once animals are known to be in a new tank", () => {
    const d = tank({}, { status: "cycling" });
    d.livestock = [{ speciesId: "neon-tetra", count: 10, addedAt: "2026-02-01" }];
    const calm = rule(checkTank(d, kb), "not-cycled");
    expect(calm?.fix).toMatch(
      /^Test every day.*Never add ammonia.*Until then, add no more animals.$/,
    );
    const toxic = { ...d, tests: [{ id: "a", at: "2026-02-02", ammonia: 1 }] };
    expect(rule(checkTank(toxic, kb), "toxins")?.title).toMatch(/^Change 50% of the water today/);
  });

  it("gives one answer to when a filter is ready", () => {
    const fix = (status: TankDesign["status"], name: string) =>
      rule(checkTank(tank({ "neon-tetra": 10 }, { status }), kb), name)?.fix;
    for (const text of [fix("planning", "cycle-plan"), fix("cycling", "not-cycled")]) {
      expect(text).toContain(FILTER_READY);
      expect(text).toMatch(/never add ammonia/i);
    }
  });

  it("notices a crowded level", () => {
    const d = tank(
      { "neon-tetra": 20, "cardinal-tetra": 12 },
      { tank: { lengthCm: 60, widthCm: 30, heightCm: 45 } },
    );
    expect(rule(checkTank(d, kb), "level-crowding")?.title).toBe(
      "Your fish use the middle of the tank most",
    );
  });
});

describe("ordering and wording", () => {
  const messy = tank(
    {
      oscar: 1,
      betta: 2,
      "neon-tetra": 4,
      "cherry-shrimp": 5,
      "yellow-lab": 3,
      "common-goldfish": 1,
    },
    { tank: { lengthCm: 60, widthCm: 30, heightCm: 40, lid: false }, status: "cycling" },
  );
  const issues = checkTank(messy, kb);

  it("puts the most serious first and keeps the list readable", () => {
    const order = issues.map((i) => ["stop", "warn", "note"].indexOf(i.severity));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(issues.length).toBeLessThanOrEqual(22);
    expect(new Set(issues.map((i) => i.id)).size).toBe(issues.length);
  });

  it("follows the house style", () => {
    for (const { title, detail, fix } of issues) {
      expect(fix).toBeTruthy();
      const text = `${title} ${detail} ${fix}`;
      expect(text).not.toMatch(/[!\u2014\u2192]|undefined|NaN|\$\{|\s{2}/);
      expect(title).toMatch(/^[A-Z]/);
      expect(title).not.toMatch(/\.$/);
      expect(detail).toMatch(/\.$/);
    }
  });
});

describe("checkAddition", () => {
  const d = tank({ "neon-tetra": 10, "bronze-corydoras": 6 }, { tank: { lid: false } });

  it("returns nothing for a good addition", () => {
    expect(checkAddition(d, kb, stock({ "harlequin-rasbora": 8 }))).toEqual([]);
  });

  it("reports only what the newcomer brings", () => {
    const before = tank({ betta: 1, guppy: 6 });
    const ids = checkAddition(before, kb, stock({ oscar: 1 })).map((i) => i.id.split(":")[0]);
    expect(ids).toContain("predation");
    expect(ids).not.toContain("mistaken-rival");
    expect(ids).not.toContain("male-ratio");
  });

  it("reports a known problem again when it reaches the new animal or gets worse", () => {
    const open = tank({ "marbled-hatchetfish": 8 }, { tank: { lid: false } });
    expect(rule(checkAddition(open, kb, stock({ betta: 1 })), "jumpers")?.speciesIds).toContain(
      "betta",
    );
    const full = tank({ "neon-tetra": 50 }, { tank: { lengthCm: 60, widthCm: 30, heightCm: 40 } });
    expect(rule(checkAddition(full, kb, stock({ "neon-tetra": 10 })), "bioload")).toBeDefined();
  });

  it("accepts plants", () => {
    const issues = checkAddition(tank({ oscar: 1 }), kb, [
      { plantId: "rotala-rotundifolia", count: 3 },
    ]);
    expect(issues.map((i) => i.topic)).toEqual(["plants"]);
  });
});

describe("animals that live in the tank already", () => {
  const running = (counts: Record<string, number>, size = {}) =>
    tank(counts, { status: "running", tank: size });
  const tiny = { lengthCm: 60, widthCm: 30, heightCm: 40 };
  const fixes = (issues: readonly Issue[]): string =>
    issues
      .filter((i) => i.severity === "stop")
      .map((i) => i.fix)
      .join(" ");

  it("are moved or given away, and never released or swapped in a shop", () => {
    const lives = fixes(checkTank(running({ oscar: 1, "neon-tetra": 10 }, tiny), kb));
    expect(lives).toContain("Move them to a larger tank");
    expect(lives).toContain("Change some of the water today");
    expect(lives).toContain("Never release them");
    expect(lives).not.toMatch(/[Cc]hoose/);
    const planned = fixes(
      checkTank(tank({ oscar: 1, "neon-tetra": 10 }, { tank: tiny, status: "planning" }), kb),
    );
    expect(planned).toContain("Choose a larger tank or smaller species");
    expect(planned).not.toMatch(/release|today/);
  });

  it("leave the advice about a newcomer as it is before anybody buys one", () => {
    const [worst] = checkAddition(running({ "neon-tetra": 10 }, tiny), kb, stock({ oscar: 1 }));
    expect(worst.severity).toBe("stop");
    expect(worst.fix).not.toMatch(/release/);
  });
});

describe("pairIssues", () => {
  const d = tank({});

  it("is empty for good neighbours and the same either way round", () => {
    expect(pairIssues(find("neon-tetra"), find("bronze-corydoras"), d)).toEqual([]);
    const ab = pairIssues(find("oscar"), find("neon-tetra"), d);
    const ba = pairIssues(find("neon-tetra"), find("oscar"), d);
    expect(ab[0].severity).toBe("stop");
    expect(ba.map((i) => i.id).sort()).toEqual(ab.map((i) => i.id).sort());
  });

  it("tests a species against its own kind", () => {
    expect(pairIssues(find("betta"), find("betta"), d).map((i) => i.id)).toEqual([
      "conspecific:betta",
    ]);
    expect(pairIssues(find("neon-tetra"), find("neon-tetra"), d)).toEqual([]);
  });
});

describe("room and ground, with the real library", () => {
  const at = (
    lengthCm: number,
    widthCm: number,
    heightCm: number,
    animals: Record<string, number>,
  ) => tank(animals, { tank: { lengthCm, widthCm, heightCm } });

  it("leaves a pleco and a peaceful cichlid to share the floor", async () => {
    const real = await loadKb();
    const territory = (animals: Record<string, number>) =>
      rule(checkTank(at(91, 46, 41, animals), real), "territory");
    expect(territory({ "bolivian-ram": 2, "bristlenose-pleco": 1 })?.severity).toBe("note");
    expect(territory({ "bolivian-ram": 2, "bristlenose-pleco": 1 })?.title).toMatch(/ may compete/);
    expect(territory({ angelfish: 1, "pearl-gourami": 3 })?.severity).toBe("warn");
  });

  it("tells tanks that are a little small from those that are too small, as the list does", async () => {
    const real = await loadKb();
    const size = (design: TankDesign) => {
      const severity = rule(checkTank(design, real), "tank-size")?.severity;
      expect(stocking(design, real).perSpecies[0].fits).toBe(severity !== "stop");
      return severity;
    };
    // A 10 US gallon tank for neons, a 29 for mollies and rummy-noses, a 75 and a 55 for one oscar.
    expect(size(at(51, 25, 30, { "neon-tetra": 8 }))).toBe("warn");
    expect(size(at(51, 25, 30, { "zebra-danio": 8 }))).toBe("stop");
    expect(size(at(122, 33, 53, { oscar: 1 }))).toBe("stop");
    expect(size(at(76, 30, 30, { "common-goldfish": 1 }))).toBe("stop");
    expect(size(at(76, 30, 46, { molly: 4 }))).toBe("note");
    expect(size(at(76, 30, 46, { "rummy-nose-tetra": 10 }))).toBe("note");
    expect(size(at(122, 46, 53, { oscar: 1 }))).toBe("stop");
    expect(size(at(60, 30, 36, { "common-pleco": 1 }))).toBe("stop");
    expect(size(at(41, 20, 25, { "mystery-snail": 1 }))).toBe("stop");
    expect(size(at(91, 46, 41, { "common-goldfish": 2 }))).toBe("stop");
    expect(size(at(30, 30, 30, { betta: 1 }))).toBeUndefined();
  });

  it("knows which bettas fight and which only chase", async () => {
    const real = await loadKb();
    const rivals = (a: string, b: string) =>
      rule(checkTank(at(180, 60, 60, { [a]: 1, [b]: 1 }), real), "labyrinth");
    // One that guards a nest at the surface fights every betta and gourami, and is named first.
    for (const [a, b] of [
      ["betta", "betta-edithae"],
      ["betta", "pearl-gourami"],
      ["crescent-betta", "honey-gourami"],
      ["dwarf-gourami", "betta-coccina"],
      ["three-spot-gourami", "betta-pugnax"],
      ["betta-coccina", "betta-tussyae"],
    ])
      expect(rivals(b, a), `${a} and ${b}`).toMatchObject({
        severity: "stop",
        speciesIds: [a, b],
      });
    expect(rivals("betta-coccina", "honey-gourami")).toMatchObject({
      severity: "warn",
      title: "Wine red bettas may chase honey gouramis",
    });
    // Mouthbrooders are calm.
    expect(rivals("betta-edithae", "pearl-gourami")).toBeUndefined();
    expect(rivals("betta-edithae", "betta-picta")).toBeUndefined();
    expect(rivals("dwarf-gourami", "pearl-gourami")).toBeUndefined();
  });

  it("repeats what the records advise about company", async () => {
    const real = await loadKb();
    const serious = (a: string, b: string): string[] => {
      const animals = [a, b].map((id) => [id, real.speciesById.get(id)?.minGroup ?? 1]);
      return checkTank(at(180, 60, 60, Object.fromEntries(animals)), real)
        .filter((i) => i.severity !== "note" && i.speciesIds.length === 2)
        .map((i) => i.id);
    };
    for (const [a, b] of [
      ["serpae-tetra", "angelfish"],
      ["rainbow-shark", "siamese-algae-eater"],
      ["discus", "angelfish"],
      ["african-dwarf-frog", "betta"],
      ["black-phantom-tetra", "black-skirt-tetra"],
      ["kribensis", "guppy"],
      ["angelfish", "betta"],
    ])
      expect(serious(a, b), `${a} and ${b}`).not.toEqual([]);
    for (const [a, b] of [
      ["kribensis", "congo-tetra"],
      ["rainbow-shark", "tiger-barb"],
      ["angelfish", "bronze-corydoras"],
      ["pearl-gourami", "neon-tetra"],
      ["angelfish", "emperor-tetra"],
    ])
      expect(serious(a, b), `${a} and ${b}`).toEqual([]);
  });

  it("lets four angelfish share a tank that has room for them, but not two pairs of rivals", async () => {
    const real = await loadKb();
    const rivals = (lengthCm: number, animals: Record<string, number>) =>
      rule(checkTank(at(lengthCm, 45, 55, animals), real), "conspecific")?.severity;
    expect(rivals(120, { angelfish: 6 })).toBe("note");
    expect(rivals(120, { angelfish: 3 })).toBe("warn");
    expect(rivals(60, { angelfish: 4 })).toBe("warn");
  });

  it("gives one instruction about the males of a fish whose males fight", async () => {
    const real = await loadKb();
    const trio = checkTank(at(122, 46, 53, { "dwarf-gourami": 3 }), real);
    const about = trio.filter(({ id }) => /^(one-male|conspecific|male-ratio):/.test(id));
    expect(about.map((i) => i.id)).toEqual(["one-male:dwarf-gourami"]);
    expect(about[0].fix).toMatch(/other 2 are female/);
    // A fish that fights its own kind whatever the sex stays alone.
    const bettas = checkTank(at(122, 46, 53, { betta: 2 }), real);
    expect(rule(bettas, "one-male")).toBeUndefined();
    expect(rule(bettas, "conspecific")).toMatchObject({ severity: "stop", fix: "Keep only one." });
  });

  it("notes that a racing shoal leaves too little for a slow feeder, and only then", async () => {
    const real = await loadKb();
    const outfed = (slow: string, quick: string) => {
      const group = (id: string) => real.speciesById.get(id)?.minGroup ?? 1;
      const animals = { [slow]: group(slow), [quick]: group(quick) };
      return rule(checkTank(at(180, 60, 60, animals), real), "outfed");
    };
    expect(outfed("discus", "boesemans-rainbowfish")).toMatchObject({
      severity: "note",
      speciesIds: ["boesemans-rainbowfish", "discus"],
    });
    for (const calm of ["cardinal-tetra", "rummy-nose-tetra", "bronze-corydoras"])
      expect(outfed("discus", calm), calm).toBeUndefined();
    expect(outfed("angelfish", "boesemans-rainbowfish")).toBeUndefined();
  });

  it("gives each pair of cichlids ground of its own", async () => {
    const real = await loadKb();
    const pairs = (lengthCm: number, animals: Record<string, number>) =>
      rule(checkTank(at(lengthCm, 45, 45, animals), real), "pair-room")?.severity;
    expect(pairs(76, { kribensis: 6 })).toBe("warn");
    expect(pairs(76, { kribensis: 2 })).toBeUndefined();
    expect(pairs(76, { "german-blue-ram": 8 })).toBe("note");
    expect(pairs(150, { "german-blue-ram": 6 })).toBeUndefined();
    expect(pairs(76, { "cockatoo-dwarf-cichlid": 4 })).toBeUndefined();
  });

  it("only notes a shoal that is one or two short", async () => {
    const real = await loadKb();
    const group = (animals: Record<string, number>) =>
      rule(checkTank(at(120, 45, 50, animals), real), "group-size")?.severity;
    expect(group({ "celestial-pearl-danio": 8 })).toBe("note");
    expect(group({ discus: 5 })).toBe("note");
    expect(group({ "rosy-barb": 6 })).toBe("note");
    expect(group({ "tiger-barb": 4 })).toBe("warn");
    expect(group({ "neon-tetra": 2 })).toBe("warn");
  });
});

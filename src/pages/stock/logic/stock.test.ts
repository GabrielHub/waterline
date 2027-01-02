import { describe, expect, it } from "vite-plus/test";
import { stockCopy } from "../../../copy/stock";
import { loadKb } from "../../../data";
import { fixtureKb as sampleKb, makeSpecies } from "../../../data/fixtures";
import { createKb, emptyKbData } from "../../../data/kb";
import type { Material, Species } from "../../../data/schema";
import { judgeAdditions } from "../../../domain/additions";
import { checkTank } from "../../../domain/compatibility";
import { appeal, rankHits } from "../../../domain/findAnimals";
import { grossLitres } from "../../../domain/geometry";
import { countName, lowerName, pluralName } from "../../../domain/names";
import { notReady } from "../../../domain/readings";
import { headroom, litresEach, stocking } from "../../../domain/stocking";
import { fixtureTank } from "../../../domain/testing";
import type { TankDesign, WaterTest } from "../../../domain/types";
import { fmtLength, fmtTemp, fmtVolume, L_PER_US_GAL, METRIC } from "../../../domain/units";
import { assess, assessAll, fightsItsOwn } from "./assess";
import type { Assessment } from "./assess";
import { withKnownBed } from "./bed";
import { activeFilters, groupByFit, matches, namedBy, NO_FILTERS } from "./filters";
import { fixesFor, sharedTemperature, temperatureFix } from "./fixes";
import { codeFrom } from "../../../domain/share";
import { stopAbove } from "./stop";
import { suggest, whyNone } from "./suggest";
import { currentQuickSize, dimsForVolume, litresOf, QUICK_SIZES, resizeTank } from "./tankSize";
import { amountText, displayName } from "./text";

const shoal = makeSpecies({ id: "small-tetra", name: "Small Tetra", minGroup: 8 });
const surface = makeSpecies({
  id: "surface-fish",
  name: "Surface Fish",
  group: "pencilfish-hatchetfish",
  levels: ["top"],
  minGroup: 6,
});
const sifter = makeSpecies({
  id: "sand-cory",
  name: "Sand Cory",
  group: "corydoras",
  levels: ["bottom"],
  minGroup: 6,
  flags: ["fine-sand"],
});
const giant = makeSpecies({
  id: "giant",
  name: "Giant Cichlid",
  group: "american-cichlid",
  sizeCm: 32,
  bodyShape: "deep",
  minTankL: 500,
  minTankLengthCm: 150,
  temperament: "aggressive",
  flags: ["predator"],
});
const hunter = makeSpecies({
  id: "hunter",
  name: "Hunter Fish",
  group: "oddball",
  sizeCm: 16,
  temperament: "semi-aggressive",
  diet: "carnivore",
  flags: ["predator"],
});
const hard = makeSpecies({
  id: "hard-fish",
  name: "Hard Fish",
  group: "livebearer",
  ph: [8.3, 9],
  gh: [12, 25],
});
const warm = makeSpecies({ id: "warm-fish", name: "Warm Fish", group: "gourami", tempC: [27, 30] });
const jumper = makeSpecies({
  id: "jumper",
  name: "Jumping Fish",
  group: "killifish",
  flags: ["jumper"],
});

const all: Species[] = [shoal, surface, sifter, giant, hunter, hard, warm, jumper];
const kb = createKb({
  ...emptyKbData(),
  species: all,
  materials: sampleKb().materials,
});
const tank = (over: Parameters<typeof fixtureTank>[0] = {}): TankDesign => fixtureTank(over);
const judge = (design: TankDesign): ReadonlyMap<string, Assessment> => {
  const result = assessAll(design, kb, all, METRIC).run(Infinity);
  if (!result) throw new Error("The job should finish in one go");
  return result;
};

describe("tank size", () => {
  it("offers six sizes in each unit that match their labels", () => {
    for (const unit of ["gal", "L"] as const) {
      expect(QUICK_SIZES[unit]).toHaveLength(6);
      for (const size of QUICK_SIZES[unit])
        // Shops round: the usual "10 gallon" tank of 20 x 10 x 12 in holds 10.4.
        expect(Math.abs(litresOf(size) / size.litres - 1)).toBeLessThan(0.04);
    }
    const labels = [10, 25, 50, 100, 200, 300];
    expect(QUICK_SIZES.gal.map((s) => Math.round(s.litres / 3.785411784))).toEqual(labels);
    expect(QUICK_SIZES.L.map((s) => s.litres)).toEqual(labels);
  });

  it("scales to a volume and keeps the proportions", () => {
    const next = dimsForVolume({ lengthCm: 90, widthCm: 45, heightCm: 45 }, 100);
    expect(litresOf(next)).toBeCloseTo(100, 0);
    expect(next.lengthCm / next.widthCm).toBeCloseTo(2, 1);
  });

  it("moves the contents with the glass and limits the bed", () => {
    const design = tank();
    design.scene.items = [
      {
        id: "a",
        kind: "plant",
        asset: "java-fern",
        x: 0.4,
        y: 0,
        z: -0.2,
        rotY: 0,
        tiltX: 0,
        tiltZ: 0,
        scale: 1,
        seed: 1,
      },
    ];
    design.scene.substrate = { asset: "sand", frontCm: 4, backCm: 14, sculpt: [] };
    const next = resizeTank(design, { lengthCm: 45, widthCm: 22.5, heightCm: 30 });
    expect(next.scene.items[0].x).toBeCloseTo(0.2);
    expect(next.scene.items[0].z).toBeCloseTo(-0.1);
    expect(next.scene.substrate.backCm).toBe(10);
    expect(next.scene.substrate.frontCm).toBe(4);
  });

  it("recognises a quick size that is in use", () => {
    const [size] = QUICK_SIZES.L;
    const design = { ...tank(), ...resizeTank(tank(), size) };
    expect(grossLitres(design.tank)).toBeCloseTo(size.litres);
    expect(currentQuickSize(design, "L")?.id).toBe(size.id);
    expect(currentQuickSize(tank(), "L")).toBeUndefined();
  });
});

describe("water that is not ready", () => {
  const reading = (day: number, values: Partial<WaterTest>): WaterTest => ({
    id: String(day),
    at: new Date(Date.now() - day * 86_400_000).toISOString(),
    ...values,
  });
  const row = { speciesId: shoal.id, count: 8 };

  it("remembers ammonia that a newer test leaves out", () => {
    const split = tank({
      status: "running",
      livestock: [row],
      tests: [reading(2, { ammonia: 1, nitrite: 0 }), reading(1, { nitrite: 0 })],
    });
    expect(notReady(split, kb)).toBe("unsafe");
    expect(judgeAdditions(split, kb, [row], METRIC).water?.id).toBe("toxins");
    const cleared = { ...split, tests: [...split.tests, reading(0, { ammonia: 0 })] };
    expect(notReady(cleared, kb)).toBeNull();
  });

  it("waits for the filter in a tank that is starting up", () => {
    expect(notReady(tank({ status: "cycling", livestock: [] }), kb)).toBe("cycling");
  });
});

describe("assessment", () => {
  it("shows room for one of a species that attacks its own kind", () => {
    const loner = makeSpecies({
      id: "loner",
      name: "Loner Fish",
      minGroup: 1,
      temperament: "aggressive",
      flags: ["conspecific-aggression"],
    });
    const withLoner = createKb({ ...emptyKbData(), species: [...all, loner] });
    const big = tank({ livestock: [] });
    expect(fightsItsOwn(loner, big, withLoner, METRIC)).toBe(true);
    expect(fightsItsOwn(shoal, big, withLoner, METRIC)).toBe(false);
    expect(assess(loner, big, withLoner, METRIC)).toMatchObject({
      fit: "fits",
      reason: stockCopy.fit.room(1),
    });
  });

  it("does not hold a fish that lives alone against itself", () => {
    const loner = makeSpecies({
      id: "loner",
      name: "Loner Fish",
      minGroup: 1,
      temperament: "aggressive",
      flags: ["conspecific-aggression"],
    });
    const withLoner = createKb({ ...emptyKbData(), species: [...all, loner] });
    const one = tank({ livestock: [{ speciesId: loner.id, count: 1 }] });
    expect(assess(loner, one, withLoner, METRIC)).toMatchObject({
      fit: "fits",
      reason: stockCopy.fit.onlyOne,
    });
  });

  const stocked = tank({ livestock: [{ speciesId: shoal.id, count: 8 }] });

  it("says which animals suit the tank", () => {
    const found = judge(stocked);
    expect(found.get(surface.id)).toMatchObject({ fit: "fits", group: 6 });
    expect(found.get(giant.id)).toMatchObject({ fit: "no", obstacle: "size", room: 0 });
    expect(found.get(giant.id)?.reason).toContain(fmtVolume(giant.minTankL, METRIC));
    expect(found.get(hunter.id)).toMatchObject({ fit: "no", obstacle: "company" });
    expect(found.get(hunter.id)?.reason).toContain(pluralName(shoal.name));
    expect(found.get(hard.id)?.fit).toBe("no");
    expect(found.get(warm.id)?.fit).toBe("care");
  });

  it("names the obstacle", () => {
    const found = judge(tank());
    expect(found.get(surface.id)?.obstacle).toBeNull();
    expect(found.get(hard.id)?.obstacle).toBe("water");
  });

  it("asks for what is missing from a group that is already there", () => {
    const few = tank({ livestock: [{ speciesId: shoal.id, count: 5 }] });
    expect(assess(shoal, few, kb, METRIC).group).toBe(3);
    expect(assess(shoal, stocked, kb, METRIC).group).toBe(1);
  });

  it("does not call a full tank a fit", () => {
    const full = tank({ livestock: [{ speciesId: shoal.id, count: 200 }] });
    expect(assess(surface, full, kb, METRIC)).toMatchObject({
      fit: "no",
      obstacle: "room",
      room: 0,
    });
  });

  it("works in slices and gives the same answer", () => {
    const job = assessAll(stocked, kb, all, METRIC);
    let result = job.run(0);
    expect(result).toBeNull();
    while (!result) result = job.run(0);
    expect([...result.values()].map((a) => a.fit)).toEqual(
      [...judge(stocked).values()].map((a) => a.fit),
    );
  });
});

describe("filters", () => {
  it("counts filters but not the order", () => {
    expect(activeFilters(NO_FILTERS)).toBe(0);
    expect(activeFilters({ ...NO_FILTERS, sort: "name", level: "top", fitsOnly: true })).toBe(2);
  });

  it("filters by height, temper and family", () => {
    const only = (f: Partial<typeof NO_FILTERS>): string[] =>
      all.filter((s) => matches(s, { ...NO_FILTERS, ...f })).map((s) => s.id);
    expect(only({ level: "bottom" })).toEqual([sifter.id]);
    expect(only({ temperament: "peaceful" })).not.toContain(giant.id);
    expect(only({ temperament: "semi-aggressive" })).toContain(hunter.id);
    expect(only({ group: "gourami" })).toEqual([warm.id]);
    expect(only({ kind: "shrimp" })).toEqual([]);
  });

  it("puts what suits the tank first", () => {
    const design = tank({ livestock: [{ speciesId: shoal.id, count: 8 }] });
    const groups = groupByFit(all, judge(design), NO_FILTERS, false);
    expect(groups.map((g) => g.fit)).toEqual(["fits", "care", "no"]);
    const fits = groupByFit(all, judge(design), { ...NO_FILTERS, fitsOnly: true }, false);
    expect(fits.map((g) => g.fit)).toEqual(["fits"]);
  });

  it("drops weak search results and puts well known animals first", () => {
    const hit = (item: Species, score: number) => ({
      kind: "species" as const,
      id: item.id,
      title: item.name,
      subtitle: item.scientific,
      item,
      score,
    });
    const rare = { ...surface, id: "rare", difficulty: "advanced" as const };
    const found = [hit(rare, 60), hit(shoal, 55), hit(warm, 2)];
    expect(rankHits(found, "fish")).toEqual([shoal, rare]);
    expect(rankHits([hit(rare, 100), hit(shoal, 40)], "fish")[0]).toBe(rare);
    expect(rankHits([], "fish")).toEqual([]);
    // The third one is a gourami, whatever its name says.
    expect(rankHits(found, "gouramis")).toContain(warm);
  });

  it("knows when a search names one animal", () => {
    expect(namedBy("giant cichlids", kb)).toBe(giant);
    expect(namedBy("Giant Cichlid", kb)).toBe(giant);
    // A kind, a slip and nothing at all name nobody for certain.
    for (const query of ["gourami", "gaint cichlid", ""]) expect(namedBy(query, kb)).toBeNull();
  });

  it("does not promote snails that arrive by themselves", () => {
    const snail = makeSpecies({
      id: "snail",
      name: "Snail",
      kind: "snail",
      group: "snail",
      priceUsd: [3, 6],
    });
    expect(appeal({ ...snail, priceUsd: [0, 1] })).toBeLessThan(appeal(snail));
    // Some cheap snails are sold on purpose.
    expect(appeal({ ...snail, priceUsd: [0, 1], popular: true })).toBeGreaterThan(
      appeal({ ...snail, priceUsd: [0, 1] }),
    );
  });

  it("keeps the order of a search and sorts on request", () => {
    const found = judge(tank());
    const ids = (sort: typeof NO_FILTERS.sort, searching: boolean): string[] =>
      groupByFit([surface, shoal], found, { ...NO_FILTERS, sort }, searching).flatMap((g) =>
        g.items.map((a) => a.species.id),
      );
    expect(ids("best", true)).toEqual([surface.id, shoal.id]);
    expect(ids("name", true)).toEqual([shoal.id, surface.id]);
  });
});

describe("the bed", () => {
  const [sand] = kb.materials.filter((m) => m.id === "pool-filter-sand");
  const soil: Material = { ...sand, id: "best-aqua-soil", name: "Best Soil", aliases: [] };
  const shop = createKb({ ...emptyKbData(), materials: [sand, soil] });

  it("finds the product behind an everyday name", () => {
    expect(withKnownBed(tank({ substrateId: "aqua-soil" }), shop).substrateId).toBe(soil.id);
  });

  it("leaves a known bed and an unknown one as they are", () => {
    for (const substrateId of [sand.id, "moon-dust"]) {
      const design = tank({ substrateId });
      expect(withKnownBed(design, shop)).toBe(design);
    }
  });
});

describe("suggestions", () => {
  it("fills the empty part of the tank first and causes no warnings", () => {
    const design = tank({ livestock: [{ speciesId: shoal.id, count: 10 }] });
    const found = suggest(design, kb, judge(design), METRIC);
    const ids = found.map((s) => s.species.id);
    expect(ids).toContain(surface.id);
    expect(ids).not.toContain(shoal.id);
    expect(ids).not.toContain(giant.id);
    const top = found.find((s) => s.species.id === surface.id);
    expect(top?.reason).toBe("top");
    expect(top?.percent).toBeGreaterThan(stocking(design, kb).percent);
  });

  it("leaves out relatives that would breed with the ones in the tank", () => {
    const shrimp = (id: string): Species =>
      makeSpecies({ id, name: id, kind: "shrimp", group: "shrimp", flags: ["hybridises"] });
    const [red, white] = [shrimp("red"), shrimp("white")];
    const only = createKb({ ...emptyKbData(), species: [red, white] });
    const kept = tank({ livestock: [{ speciesId: white.id, count: 10 }] });
    const found = new Map([[red.id, assess(red, kept, only, METRIC)]]);
    expect(found.get(red.id)).toMatchObject({ fit: "care", obstacle: "company" });
    expect(suggest(kept, only, found, METRIC)).toEqual([]);
    expect(assess(red, tank(), only, METRIC).fit).toBe("fits");
  });

  it("leaves out snails that arrive by themselves or eat other snails", () => {
    const snail = (id: string, over: Partial<Species>): Species =>
      makeSpecies({ id, name: id, kind: "snail", group: "snail", priceUsd: [3, 6], ...over });
    const grazer = snail("grazer", { diet: "herbivore" });
    const pest = snail("pest", { diet: "herbivore", priceUsd: [0, 1] });
    const killer = snail("killer", { diet: "carnivore" });
    const of = (species: Species): string[] => {
      const only = createKb({ ...emptyKbData(), species: [species] });
      const found = assessAll(tank(), only, [species], METRIC).run(Infinity) ?? new Map();
      return suggest(tank(), only, found, METRIC).map((s) => s.species.id);
    };
    expect(of(grazer)).toEqual(["grazer"]);
    expect(of(pest)).toEqual([]);
    expect(of(killer)).toEqual([]);
  });

  it("promises an easy or peaceful animal only when it is one", () => {
    const reasonFor = (over: Partial<Species>, design = tank()) => {
      const one = makeSpecies({ id: "one", name: "One", minGroup: 6, ...over });
      const own = createKb({ ...emptyKbData(), species: [shoal, one] });
      const found = assessAll(design, own, [one], METRIC).run(Infinity) ?? new Map();
      return suggest(design, own, found, METRIC)[0]?.reason;
    };
    expect(reasonFor({})).toBe("firstShoal");
    expect(reasonFor({ difficulty: "advanced" })).toBe("suits");
    expect(reasonFor({ temperament: "semi-aggressive" })).toBe("suits");
    expect(reasonFor({ minGroup: 1 })).toBe("firstEasy");
    expect(reasonFor({ minGroup: 1, difficulty: "moderate" })).toBe("suits");
    const stocked = tank({ livestock: [{ speciesId: shoal.id, count: 8 }] });
    expect(reasonFor({}, stocked)).toBe("shoal");
    expect(reasonFor({ temperament: "semi-aggressive" }, stocked)).toBe("suits");
  });

  it("offers goldfish no tropical company, and a betta nobody to watch", async () => {
    const real = await loadKb();
    const offersFor = (design: TankDesign): ReturnType<typeof suggest> => {
      const found = assessAll(design, real, real.species, METRIC).run(Infinity);
      return found ? suggest(design, real, found, METRIC) : [];
    };
    const goldfish = tank({
      tank: { lengthCm: 120, widthCm: 50, heightCm: 60 },
      water: { tempC: 21 },
      livestock: [{ speciesId: "fantail-goldfish", count: 2 }],
    });
    for (const { species } of offersFor(goldfish))
      if (species.kind === "fish") expect(species.scientific).toMatch(/^Carassius/);
    const betta = tank({
      tank: { lengthCm: 60, widthCm: 30, heightCm: 36 },
      livestock: [{ speciesId: "betta", count: 1 }],
    });
    const offers = offersFor(betta);
    expect(offers.length).toBeGreaterThan(0);
    for (const { species, count } of offers) {
      const livestock = [...betta.livestock, { speciesId: species.id, count }];
      const found = checkTank({ ...betta, livestock }, real, METRIC).map((issue) => issue.id);
      expect(found.join(" "), species.id).not.toMatch(/pushy|territory|nipping|tank-size/);
    }
  });

  it("puts animals from a shop nearby first for someone new, and leaves the rest as it was", () => {
    const pair = (over: Partial<Species>[]): Species[] =>
      over.map((o, i) => makeSpecies({ id: `fish-${i}`, name: `Fish ${i}`, minGroup: 6, ...o }));
    const first = (over: Partial<Species>[], experience: "new" | "seasoned") => {
      const species = pair(over);
      const own = createKb({ ...emptyKbData(), species });
      const plain = tank();
      const design = { ...plain, goals: { ...plain.goals, experience } };
      const found = assessAll(design, own, species, METRIC).run(Infinity) ?? new Map();
      return suggest(design, own, found, METRIC)[0]?.species.id;
    };
    const usual = first([{}, {}], "new");
    const other = usual === "fish-0" ? "fish-1" : "fish-0";
    const soldAt = (id: string, at: Species["soldAt"]) =>
      ["fish-0", "fish-1"].map((fish) => (fish === id ? { soldAt: at } : {}));
    expect(first(soldAt(other, "chain"), "new")).toBe(other);
    expect(first(soldAt(usual!, "order"), "new")).toBe(other);
    expect(first(soldAt(other, "chain"), "seasoned")).toBe(usual);
  });

  it("offers no other fish where the tank is small for the ones in it", async () => {
    const real = await loadKb();
    const offers = (speciesId: string, count: number) => {
      const size = { lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5 };
      const design = tank({ tank: size, livestock: [{ speciesId, count }] });
      const found = assessAll(design, real, real.species, METRIC).run(Infinity) ?? new Map();
      return suggest(design, real, found, METRIC).map(({ species }) => species.kind);
    };
    expect(offers("neon-tetra", 8)).not.toContain("fish");
    expect(offers("ember-tetra", 8)).toContain("fish");
  });

  describe("when there are none", () => {
    const none = (design: TankDesign) => {
      expect(suggest(design, kb, judge(design), METRIC)).toEqual([]);
      return whyNone(design, kb, judge(design));
    };
    const livestock = [{ speciesId: shoal.id, count: 8 }];
    const tests = [{ id: "test", at: "2026-01-01", ammonia: 1 }];

    it("tells a full tank from a small one", () => {
      expect(none(tank({ livestock: [{ speciesId: shoal.id, count: 200 }] }))).toBe("full");
      expect(none(tank({ tank: { lengthCm: 20, widthCm: 20, heightCm: 20 } }))).toBe("small");
    });

    it("does not blame the size for unsuitable water", () => {
      expect(none(tank({ water: { tempC: 12 } }))).toBe("water");
    });

    it("asks to wait for the filter, with or without animals", () => {
      expect(none(tank({ status: "cycling" }))).toBe("cycling");
      expect(none(tank({ status: "cycling", livestock }))).toBe("cycling");
    });

    it("adds nothing to water with ammonia in it", () => {
      expect(none(tank({ tests }))).toBe("unsafe");
      expect(none(tank({ tests, livestock }))).toBe("unsafe");
    });
  });
});

describe("fixes", () => {
  const fixFor = (design: TankDesign, rule: string) => {
    const issue = checkTank(design, kb).find((i) => i.id.startsWith(rule));
    if (!issue) throw new Error(`No ${rule} issue`);
    return fixesFor(issue, design, kb, METRIC);
  };
  const after = (design: TankDesign, patch: Partial<TankDesign>) =>
    checkTank({ ...design, ...patch }, kb).map((i) => i.id.split(":")[0]);

  it("completes a group", () => {
    const design = tank({ livestock: [{ speciesId: shoal.id, count: 3 }] });
    const [fix] = fixFor(design, "group-size");
    expect(fix.label).toBe(stockCopy.fixes.add(countName(shoal, 5)).label);
    expect(after(design, fix.patch)).not.toContain("group-size");
  });

  it("marks a button that says the same as the advice", () => {
    const one = tank({ livestock: [{ speciesId: shoal.id, count: 3 }] });
    expect(fixFor(one, "group-size").map((f) => f.isAdvice)).toEqual([true]);
    const two = tank({
      livestock: [
        { speciesId: shoal.id, count: 3 },
        { speciesId: surface.id, count: 2 },
      ],
    });
    expect(fixFor(two, "group-size").map((f) => f.isAdvice)).toEqual([false, false]);
  });

  it("adds no animals to water with ammonia in it", () => {
    const design = tank({
      tests: [{ id: "test", at: "2026-01-01", ammonia: 1 }],
      livestock: [{ speciesId: shoal.id, count: 3 }],
    });
    expect(fixFor(design, "group-size")).toEqual([]);
  });

  it("does not complete a group that the tank has no room for", () => {
    const design = tank({
      livestock: [
        { speciesId: surface.id, count: 2 },
        { speciesId: shoal.id, count: 8 },
      ],
    });
    const room = headroom(design, kb, shoal);
    design.livestock[1].count += room;
    expect(headroom(design, kb, surface)).toBeLessThan(surface.minGroup - 2);
    expect(fixFor(design, "group-size")).toEqual([]);
  });

  it("thins out an overstocked tank without breaking up the group", () => {
    const design = tank({ livestock: [{ speciesId: shoal.id, count: 120 }] });
    const [fix] = fixFor(design, "bioload");
    const next = { ...design, ...fix.patch };
    expect(stocking(next, kb).percent).toBeLessThanOrEqual(100);
    expect(next.livestock[0].count).toBeGreaterThanOrEqual(shoal.minGroup);
  });

  it("removes the hunter before the shoal", () => {
    const design = tank({
      livestock: [
        { speciesId: shoal.id, count: 10 },
        { speciesId: hunter.id, count: 1 },
      ],
    });
    const fixes = fixFor(design, "predation");
    expect(fixes.map((f) => f.label)).toEqual([
      stockCopy.fixes.rehomed(`the ${lowerName(hunter.name)}`).label,
      stockCopy.fixes.rehomed(`the ${lowerName(pluralName(shoal.name))}`).label,
    ]);
    // In a plan nobody has to move out yet.
    expect(fixFor({ ...design, status: "planning" }, "predation").map((f) => f.label)).toEqual([
      stockCopy.fixes.removeOne(lowerName(hunter.name)).label,
      stockCopy.fixes.removeAll(pluralName(shoal.name)).label,
    ]);
  });

  it("names a problem before the level, unless it is the level", () => {
    const stopOf = (livestock: TankDesign["livestock"]) =>
      stopAbove(checkTank(tank({ livestock, status: "planning" }), kb));
    expect(stopOf([{ speciesId: shoal.id, count: 8 }])).toBeNull();
    expect(stopOf([{ speciesId: shoal.id, count: 200 }])).toBeNull();
    const company = [
      { speciesId: shoal.id, count: 8 },
      { speciesId: hunter.id, count: 1 },
    ];
    expect(stopOf(company)?.topic).toBe("predation");
  });

  it("keeps one male instead of one fish where only the males fight", () => {
    const rival = makeSpecies({
      id: "rival",
      name: "Rival Fish",
      group: "gourami",
      minGroup: 1,
      flags: ["conspecific-aggression", "one-male"],
    });
    const own = createKb({ ...emptyKbData(), species: [rival], materials: sampleKb().materials });
    const design = tank({ livestock: [{ speciesId: rival.id, count: 3 }] });
    const issue = checkTank(design, own).find((i) => i.id.startsWith("one-male"));
    expect(issue && fixesFor(issue, design, own, METRIC)[0].patch.livestock).toEqual([
      { speciesId: rival.id, count: 1 },
    ]);
  });

  it("sets the heater to a temperature that suits everyone", () => {
    const design = tank({
      water: { tempC: 21 },
      livestock: [{ speciesId: shoal.id, count: 8 }],
    });
    const [fix] = fixFor(design, "temp-low");
    expect(fix.patch.water?.tempC).toBe(sharedTemperature(design, kb));
    expect(after(design, fix.patch)).not.toContain("temp-low");
  });

  it("speaks of the heater only when there is one", () => {
    const fixWith = (heater: boolean) => {
      const design = tank({
        water: { tempC: 21 },
        equipment: { heater },
        livestock: [{ speciesId: shoal.id, count: 8 }],
      });
      const temp = fmtTemp(sharedTemperature(design, kb) ?? NaN, METRIC);
      return { temp, label: temperatureFix({ design, kb, prefs: METRIC })?.label };
    };
    const heated = fixWith(true);
    const unheated = fixWith(false);
    expect(heated.label).toBe(stockCopy.fixes.heaterTo(heated.temp).label);
    expect(unheated.label).toBe(stockCopy.fixes.temperatureTo(unheated.temp).label);
    expect(temperatureFix({ design: tank(), kb, prefs: METRIC })).toBeNull();
  });

  it("adds a lid and changes the sand", () => {
    const open = tank({ tank: { lid: false }, livestock: [{ speciesId: jumper.id, count: 1 }] });
    expect(fixFor(open, "jumpers")[0].patch.tank?.lid).toBe(true);
    const rough = tank({
      substrateId: "aqua-soil",
      livestock: [{ speciesId: sifter.id, count: 6 }],
    });
    const issue = checkTank(rough, kb).find((i) => i.id.startsWith("substrate-grain"));
    if (issue)
      expect(fixesFor(issue, rough, kb, METRIC)[0].patch.substrateId).not.toBe("aqua-soil");
  });

  it("offers nothing for advice that no change can settle", () => {
    const design = tank({ status: "planning", livestock: [{ speciesId: shoal.id, count: 8 }] });
    expect(fixFor(design, "cycle-plan")).toEqual([]);
  });
});

describe("text", () => {
  it("shows names in sentence case and keeps trade codes", () => {
    expect(displayName("Cardinal tetra")).toBe("Cardinal tetra");
    expect(displayName("Zebra Pleco (L046)")).toBe("Zebra pleco (L046)");
  });

  it("counts a single year as one", () => {
    const { years } = stockCopy.species;
    expect(years(1, 1)).not.toBe(years(2, 2).replace("2", "1"));
    expect(years(1, 2)).toContain("2");
  });

  it("compares the length rules the way they are worked out", () => {
    // stockCopy.level.methodText says how much more fish the metric rule allows.
    const more = litresEach(shoal, "inch-per-gallon") / litresEach(shoal, "cm-per-litre");
    expect(more).toBeCloseTo(1.5, 1);
  });

  it("gives a length rule its amounts as a length of fish", () => {
    const inches = { ...METRIC, length: "in" } as const;
    const each = litresEach(shoal, "inch-per-gallon");
    expect(amountText(each * 10, "inch-per-gallon", METRIC)).toBe(
      fmtLength(shoal.sizeCm * 10, METRIC),
    );
    expect(amountText(L_PER_US_GAL * 50, "inch-per-gallon", inches)).toBe("50 in");
    expect(amountText(120, "cm-per-litre", METRIC)).toBe("120 cm");
    expect(amountText(120, "bioload", METRIC)).toBe("120 L");
  });

  it("starts the label of the button for an unsuitable animal with the words on it", () => {
    const { addAnyway, addAnywayLabel } = stockCopy.finder;
    expect(addAnywayLabel(3, "oscar").startsWith(addAnyway(3))).toBe(true);
    expect(addAnywayLabel(3, "oscar")).toContain("oscar");
  });

  it("finds the code in whatever was pasted", () => {
    expect(codeFrom(" https://example.test/s/abc-_9?x=1 ")).toBe("abc-_9");
    expect(codeFrom("Look: http://localhost:1/s/QQ and more")).toBe("QQ");
    expect(codeFrom(" abc-_9 ")).toBe("abc-_9");
  });
});

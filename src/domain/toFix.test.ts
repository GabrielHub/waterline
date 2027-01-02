import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import { checkTank, isCaution } from "./compatibility";
import { fixtureTank } from "./testing";
import { canWatch, keepAndWatch, mixLine, sortIssues, stopWatching, toFix } from "./toFix";
import type { Issue, Livestock, TankDesign } from "./types";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});
const DAY = 86_400_000;
const running = {
  status: "running",
  startedAt: new Date(Date.now() - 200 * DAY).toISOString(),
} as const;
const tank = (livestock: Livestock[], over: Partial<TankDesign> = {}): TankDesign =>
  fixtureTank({ livestock, ...running, ...over });
const neons: Livestock = { speciesId: "neon-tetra", count: 10 };
const company: Livestock[] = [
  { speciesId: "betta", count: 1 },
  { speciesId: "cherry-barb", count: 8 },
];

describe("toFix", () => {
  it("counts problems and cautions about the mix, and keeps advice apart", () => {
    const { items, count, notes } = toFix(tank(company), kb);
    expect(count).toBe(items.length);
    expect(items.map((i) => i.title)).toContain("Bettas may chase cherry barbs");
    // A caution is an item, so it carries the caution mark.
    expect(items.every((i) => i.severity !== "note")).toBe(true);
    expect(notes.some(isCaution)).toBe(false);
  });

  it("loses nothing that the check found", () => {
    const design = tank([...company, neons], { status: "planning", startedAt: null });
    const { items, notes, wait } = toFix(design, kb);
    const all = [...items, ...notes, ...(wait ? [wait] : [])].map((i) => i.id).sort();
    expect(all).toEqual(
      checkTank(design, kb)
        .map((i) => i.id)
        .sort(),
    );
  });

  it("does not count the weeks that the filter needs, but says so in one line", () => {
    const plan = tank([neons], { status: "planning", startedAt: null });
    const fix = toFix(plan, kb);
    expect(fix.wait).not.toBeNull();
    expect(fix.items).not.toContain(fix.wait);
    expect(mixLine(plan, { ...fix, count: 0 })).toBe(
      "This mix fits. Do not buy animals yet. Your filter needs 4 to 8 weeks first.",
    );
    expect(mixLine(plan, { ...fix, count: 2 })).toBe(
      "Do not buy animals yet. Your filter needs 4 to 8 weeks first.",
    );
    const ready = tank([neons]);
    expect(mixLine(ready, toFix(ready, kb))).toBeNull();
    // Ammonia in the water takes the place of that note, and the filter still needs its weeks.
    const toxic = tank([neons], {
      status: "cycling",
      tests: [{ id: "t", at: new Date().toISOString(), ammonia: 1.5 }],
    });
    expect(mixLine(toxic, toFix(toxic, kb))).toBe(
      "Do not buy animals yet. Your filter needs 4 to 8 weeks first.",
    );
  });

  describe("a caution that the owner watches", () => {
    const chase = "Bettas may chase cherry barbs";
    const titles = (issues: Issue[]): string[] => issues.map((i) => i.title);
    const watch = (design: TankDesign): TankDesign => {
      const found = toFix(design, kb).items.find((i) => i.title === chase);
      if (!found) throw new Error("the caution is missing");
      expect(canWatch(found)).toBe(true);
      return { ...design, ...keepAndWatch(design, kb, found) };
    };

    it("goes from the count to the notes, and back", () => {
      const plain = tank(company);
      const design = watch(plain);
      const fix = toFix(design, kb);
      expect(fix.count).toBe(toFix(plain, kb).count - 1);
      expect(titles(fix.items)).not.toContain(chase);
      const note = fix.notes.find((i) => fix.watched.has(i.id));
      expect(note).toMatchObject({ title: chase, severity: "note" });
      expect(note?.detail).toMatch(/^You are watching this\. /);
      expect(toFix({ ...design, ...stopWatching(design, note!) }, kb)).toEqual(toFix(plain, kb));
    });

    it("counts again when it gets worse or reaches another animal", () => {
      const watching = [{ id: "pushy:betta:cherry-barb", severity: "note" as const }];
      const [found] = toFix(tank(company), kb).items;
      const count = (over: Partial<Issue>): number =>
        sortIssues([{ ...found, ...watching[0], ...over }], watching).count;
      expect(count({})).toBe(0);
      expect(count({ severity: "warn" })).toBe(1);
      expect(count({ id: "pushy:betta:cherry-barb:ember-tetra" })).toBe(1);
      // Fewer of the animals are fine, and so is another rule about the same ones not.
      expect(count({ id: "pushy:betta" })).toBe(0);
      expect(count({ id: "nipping-slow:betta:cherry-barb" })).toBe(1);
    });

    it("can be that only one is male, or that a slow fish eats", () => {
      const large = { tank: { ...tank([]).tank, lengthCm: 180, widthCm: 60, heightCm: 60 } };
      const kept = tank(
        [
          { speciesId: "dwarf-gourami", count: 3 },
          { speciesId: "discus", count: 6 },
          { speciesId: "boesemans-rainbowfish", count: 6 },
        ],
        large,
      );
      const found = toFix(kept, kb).items;
      for (const rule of ["one-male", "outfed"]) {
        const caution = found.find((i) => i.id.startsWith(`${rule}:`));
        expect(caution && canWatch(caution), rule).toBe(true);
      }
    });

    it("is not offered for what is sure to go wrong", () => {
      const eaten = toFix(
        tank([
          { speciesId: "oscar", count: 1 },
          { speciesId: "neon-tetra", count: 10 },
        ]),
        kb,
      );
      const predation = eaten.items.find((i) => i.topic === "predation");
      expect(predation && canWatch(predation)).toBe(false);
    });
  });
});

import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import type { Species } from "../data/schema";
import { judgeAdditions } from "./additions";
import { answerFor, firstCount, livesAlone } from "./answer";
import type { AnimalAnswer } from "./answer";
import { fixtureTank } from "./testing";
import type { Livestock, TankDesign } from "./types";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});
const now = new Date();
const daysAgo = (n: number): string => new Date(now.getTime() - n * 86_400_000).toISOString();
const species = (id: string): Species => {
  const found = kb.speciesById.get(id);
  if (!found) throw new Error(`${id} is not in the library.`);
  return found;
};
/** Running for long, with a clean test from yesterday. */
const tank = (livestock: Livestock[], over: Parameters<typeof fixtureTank>[0] = {}): TankDesign =>
  fixtureTank({
    livestock,
    status: "running",
    startedAt: daysAgo(200),
    tests: [{ id: "t", at: daysAgo(1), ammonia: 0, nitrite: 0, nitrate: 10 }],
    ...over,
  });
const ask = (design: TankDesign, id: string, count: number): AnimalAnswer =>
  answerFor(design, kb, species(id), count, undefined, now);
const barbs: Livestock = { speciesId: "cherry-barb", count: 8 };
const betta: Livestock = { speciesId: "betta", count: 1 };
const small = { tank: { lengthCm: 76, widthCm: 30, heightCm: 30 } };

describe("the one answer about an animal", () => {
  it("is a plain yes only without a problem, a caution or a wait", () => {
    expect(ask(tank([]), "neon-tetra", 10)).toMatchObject({ kind: "yes", reason: null, add: 10 });
  });

  it("says a caution between a resident and a newcomer before either is added", () => {
    const text = "Possible with care. Bettas may chase cherry barbs.";
    expect(ask(tank([barbs]), "betta", 1)).toMatchObject({ kind: "maybe", text });
    expect(ask(tank([betta]), "cherry-barb", 8)).toMatchObject({ kind: "maybe", text });
  });

  it("puts the reason that lasts before the one that passes", () => {
    const toxic = tank([betta], { tests: [{ id: "t", at: daysAgo(0), ammonia: 1, nitrite: 0 }] });
    expect(ask(toxic, "alien-betta", 1)).toMatchObject({
      kind: "no",
      reason: "Alien bettas are likely to fight with bettas.",
    });
    const { text, forNow } = ask(toxic, "alien-betta", 1);
    expect(forNow).not.toBeNull();
    expect(text.endsWith(forNow ?? "-")).toBe(true);
    // Without a lasting reason the wait is the answer, and never a yes.
    expect(ask(toxic, "bronze-corydoras", 6).kind).toBe("wait");
  });

  it("says no to an animal that the tank is too small for", () => {
    const answer = ask(tank([], small), "oscar", 1);
    expect(answer).toMatchObject({ kind: "no", headline: "No." });
    expect(answer.reason).toMatch(/too small/);
  });

  it("asks for the whole group when the number is below the minimum", () => {
    expect(ask(tank([]), "neon-tetra", 1)).toMatchObject({
      kind: "maybe",
      add: 8,
      text: "Yes, but add 8. Neon tetras need a group of 8 or more.",
    });
    // Six more complete the group of two.
    expect(ask(tank([{ speciesId: "neon-tetra", count: 2 }]), "neon-tetra", 1).add).toBe(6);
  });

  it("does not hold a fish that lives alone against itself", () => {
    const kept = tank([betta]);
    expect(livesAlone(species("betta"), kept)).toBe(true);
    expect(firstCount(species("betta"), kept)).toBe(0);
    expect(ask(kept, "betta", 0)).toMatchObject({
      kind: "kept",
      text: "In your tank. Keep only one.",
    });
    expect(ask(kept, "betta", 1).kind).toBe("no");
  });

  it("takes care in a tank that is small for one group, and names the most to keep", () => {
    const ten = tank([], { tank: { lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5 } });
    const text = "Possible with care. Your tank is small for neon tetras.";
    expect(ask(ten, "neon-tetra", 8)).toMatchObject({ kind: "maybe", add: 8, text });
    expect(ask(ten, "neon-tetra", 12).text).toBe(`${text} Keep no more than 8.`);
    const kept = { ...ten, livestock: [{ speciesId: "neon-tetra", count: 8 }] };
    expect(ask(kept, "neon-tetra", 2).text).toContain("Keep no more than 8.");
  });

  it("speaks of one male where only the males fight", () => {
    const large = { tank: { lengthCm: 122, widthCm: 46, heightCm: 53 } };
    const kept = tank([{ speciesId: "dwarf-gourami", count: 1 }], large);
    expect(ask(kept, "dwarf-gourami", 0).text).toBe("In your tank. Keep only one male.");
  });

  it("never says yes where the counter does not", () => {
    const design = tank([barbs, betta]);
    for (const s of kb.species.slice(0, 300)) {
      const { kind, add } = answerFor(design, kb, s, Math.max(1, s.minGroup), undefined, now);
      if (kind !== "yes") continue;
      const { verdict } = judgeAdditions(design, kb, [{ speciesId: s.id, count: add }]);
      expect(verdict, s.id).toBe("yes");
    }
  });
});

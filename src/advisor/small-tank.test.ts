import { beforeAll, describe, expect, it } from "vite-plus/test";
import { adviceFrom, forecast } from "../domain/chemistry";
import { stockingOrder } from "../domain/order";
import type { Preferences } from "../domain/types";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";

/* What somebody asks who plans a 10-gallon tank for a betta and a few neon tetras. */

const US: Preferences = { volume: "gal", length: "in", temp: "F", currency: "USD" };

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk({ prefs: US });
});

const base = communityTank();
const plan = communityTank({
  status: "planning",
  startedAt: null,
  tank: { ...base.tank, lengthCm: 50.8, widthCm: 25.4, heightCm: 30.5, waterGapCm: 2.5, lid: true },
  substrateId: "pool-filter-sand",
  equipment: { ...base.equipment, filterType: "hob", turnover: 5, lightLevel: "low" },
  livestock: [
    { speciesId: "neon-tetra", count: 8 },
    { speciesId: "betta", count: 1 },
  ],
});

describe("a plan for a small tank", () => {
  it("judges animals that are in the plan by the size of the tank", () => {
    const neons = desk.ask("can I keep 8 neon tetras", plan);
    expect(neons.verdict).toBe("maybe");
    expect(neons.headline).toMatch(/small for neon tetras/i);
    expect(desk.ask("can i keep neon tetras", plan).headline).toBe(neons.headline);
    expect(desk.ask("can I keep a betta in a 10 gallon", plan).verdict).toBe("yes");
  });

  it.each(["is a 10 gallon too small for neon tetras", "is 10 gallons too small for neons"])(
    "“%s” is answered by the size",
    (question) => expect(desk.ask(question, plan).headline).toMatch(/small for neon tetras/i),
  );

  it("judges two kinds from the plan together, and never counts to zero", () => {
    const both = desk.ask("can i keep neon tetras and a betta in my 10 gallon", plan);
    expect(both.headline).toMatch(/small for neon tetras/i);
    const mixed = desk.ask("can i keep a betta and 3 nerite snails", plan);
    expect(JSON.stringify([both, mixed])).not.toMatch(/\b0 (more )?(neon|betta)/);
    expect(mixed.headline).toMatch(/nerite/);
  });

  it("does not take a shopping question for one about the animals of the last answer", () => {
    const answer = desk.talk(["can I keep 8 neon tetras", "what do I need to buy first"], plan);
    expect(answer.headline).not.toMatch(/neon/i);
  });

  it.each(["can I keep 6 guppies", "can i have six guppies", "should I get 6 guppies"])(
    "“%s” asks about that many",
    (question) => expect(desk.ask(question, plan).headline).toMatch(/room for 6 guppies/),
  );

  it("does not take a question about adding ammonia for a test result", () => {
    const answer = desk.ask("how do i put ammonia in the tank", plan);
    expect(answer.headline).toMatch(/2 ppm/);
  });

  it("takes a plastic castle for an ornament", () => {
    const answer = desk.ask("is a plastic castle safe for my fish", plan);
    expect(JSON.stringify(answer)).not.toMatch(/plastic plants/i);
  });

  it("expects the same nitrate as the plan", () => {
    const line = adviceFrom(forecast(plan, desk.kb, { days: 84, method: "fishless" })).find(
      (a) => a.id === "nitrate-settles",
    );
    expect(line).toBeTruthy();
    expect(JSON.stringify(desk.ask("how much water should I change", plan))).toContain(line?.text);
  });
});

describe("a tank that is starting up", () => {
  const growing = communityTank({
    status: "cycling",
    startedAt: "2026-05-01",
    tasksDone: {},
  });
  const first = { ...growing, tasksDone: { "setup-animals-1": "2026-06-10" } };

  it("gives no test with ammonia once the first animals are in", () => {
    for (const question of ["how do i know my tank is ready", "can i add more fish now"]) {
      expect(JSON.stringify(desk.ask(question, growing)), question).toMatch(/2 ppm dose/);
      const later = JSON.stringify(desk.ask(question, first));
      expect(later, question).toMatch(/two weeks/);
      expect(later, question).not.toMatch(/2 ppm dose/);
    }
  });

  it("feeds only the animals that are in", () => {
    const grams = (design: typeof growing) =>
      Number(
        /([\d.]+) g of dry food/.exec(desk.ask("how much do i feed them", design).headline)?.[1],
      );
    expect(grams(first)).toBeLessThan(grams(growing));
  });

  it("names the day for an animal that the plan keeps for later", () => {
    const { animals } = stockingOrder(first, desk.kb).at(-1) ?? { animals: [] };
    const name = desk.kb.speciesById.get(animals[0].speciesId)?.name ?? "";
    expect(desk.ask(`can i add the ${name} now`, first).headline).toMatch(/^Around day \d+ for/);
  });
});

it.each(["hollow log", "betta log", "treasure chest", "anchor", "bridge"])(
  "a %s is an ornament like a castle",
  (shape) =>
    expect(desk.ask(`can i put a ${shape} in my tank`, plan).headline).toBe(
      desk.ask("can i put a castle in my tank", plan).headline,
    ),
);

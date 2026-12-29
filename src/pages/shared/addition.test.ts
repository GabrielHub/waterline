import { beforeAll, describe, expect, test } from "vite-plus/test";
import { answerLocally } from "../../advisor/engine";
import { communityTank, TODAY } from "../../advisor/fixtures";
import { loadKb } from "../../data";
import type { Kb } from "../../data";
import { answerFor, livesAlone } from "../../domain/answer";
import { countName, pluralName } from "../../domain/names";
import { notReady } from "../../domain/readings";
import type { TankDesign, WaterTest } from "../../domain/types";
import { METRIC } from "../../domain/units";
import { assess } from "../stock/logic/assess";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

const base = communityTank();
const reading = (at: string, values: Partial<WaterTest>): WaterTest => ({ id: at, at, ...values });
const clean = [reading("2026-06-14T12:00:00.000Z", { ammonia: 0, nitrite: 0 })];
const lidded = { ...base.tank, lid: true };
const TANKS: Record<string, TankDesign> = {
  "with clean water": communityTank({ tests: clean }),
  "with hard water": communityTank({
    tests: clean,
    tank: lidded,
    water: { ...base.water, ph: 8, gh: 18, kh: 10, source: "measured" },
    livestock: [{ speciesId: "guppy", count: 6 }],
  }),
  "that is short": communityTank({
    tests: clean,
    tank: { ...lidded, lengthCm: 60, widthCm: 30, heightCm: 36 },
    livestock: [{ speciesId: "betta", count: 1 }],
  }),
  "that is empty": communityTank({ tests: clean, livestock: [] }),
  "with a hunter in it": communityTank({
    tests: clean,
    tank: { ...lidded, lengthCm: 200, widthCm: 70, heightCm: 70 },
    livestock: [
      { speciesId: "cardinal-tetra", count: 8 },
      { speciesId: "oscar", count: 1 },
    ],
  }),
  "without a filter": communityTank({
    tests: clean,
    equipment: { ...base.equipment, filterType: "none", turnover: 0 },
  }),
  "with a trace of nitrite": communityTank({
    tests: [reading("2026-06-14T12:00:00.000Z", { ammonia: 0, nitrite: 0.1 })],
  }),
  "that is cycling": communityTank({ status: "cycling", startedAt: "2026-06-01T00:00:00.000Z" }),
  "with ammonia before the last test": communityTank({
    tests: [
      reading("2026-06-13T12:00:00.000Z", { ammonia: 1, nitrite: 0 }),
      reading("2026-06-14T12:00:00.000Z", { nitrite: 0 }),
    ],
  }),
};
const SPECIES = [
  "cardinal-tetra",
  "guppy",
  "betta",
  "bronze-corydoras",
  "sterbas-corydoras",
  "cherry-shrimp",
  "nerite-snail",
  "oscar",
  "kuhli-loach",
  "clown-loach",
  "discus",
  "marbled-hatchetfish",
];
const VERDICT = { fits: "yes", care: "maybe", no: "no" } as const;

describe("can I add these", () => {
  test.each(Object.keys(TANKS))(
    "every page and the advisor agree about a tank %s",
    (name) => {
      const design = TANKS[name];
      const wait = notReady(design, kb) !== null;
      for (const id of SPECIES) {
        const species = kb.speciesById.get(id);
        if (!species) throw new Error(`${id} is not in the library.`);
        const { fit, group } = assess(species, design, kb, METRIC);
        const more = design.livestock.some((l) => l.speciesId === id);
        const what = more ? `${group} more ${pluralName(species.name)}` : countName(species, group);
        const said = answerLocally(`Can I add ${what}?`, design, kb, [], {
          prefs: METRIC,
          now: TODAY,
        });
        expect(said.preview, what).toMatchObject({ speciesId: id, count: group });
        const stock = VERDICT[fit];
        // The counter speaks about the one that is there when a second would be attacked.
        if (!(more && livesAlone(species, design)))
          expect(wait && stock === "yes" ? "maybe" : stock, `${what} on the stock page`).toBe(
            said.verdict,
          );
        const { kind } = answerFor(design, kb, species, group, METRIC, TODAY);
        expect(kind === "wait" ? "maybe" : kind, `${what} in the one answer`).toBe(said.verdict);
      }
      // Every animal is worked through three times, which takes a while on a busy computer.
    },
    30_000,
  );
});

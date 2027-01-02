import { beforeAll, describe, expect, it } from "vite-plus/test";
import { diaryCopy } from "../../../copy/diary";
import { loadKb } from "../../../data";
import type { Kb } from "../../../data";
import { defaultDesign } from "../../../domain/defaults";
import type { DiaryMonth } from "../../../domain/diary";
import { schedule } from "../../../domain/schedule";
import { WALSTAD_BED } from "../../../domain/substrate";
import type { TankDesign } from "../../../domain/types";
import { fmtMonth } from "../shared/dates";
import { jobDone, splitMonths } from "./diary";

let kb: Kb;
beforeAll(async () => {
  kb = await loadKb();
});

/** Tanks that between them have every job there is. */
function tanks(): TankDesign[] {
  const sample = defaultDesign();
  const { equipment, scene, tank } = sample;
  const shrimp = [{ speciesId: "cherry-shrimp", count: 10 }];
  return [
    sample,
    { ...sample, livestock: shrimp, tank: { ...tank, lid: false } },
    { ...sample, equipment: { ...equipment, co2: "injected" } },
    { ...sample, equipment: { ...equipment, co2: "liquid" } },
    {
      ...sample,
      substrateId: WALSTAD_BED.id,
      scene: { ...scene, substrate: { ...scene.substrate, ...WALSTAD_BED, sculpt: [] } },
    },
    { ...sample, substrateId: "quartz-sand", plants: [{ plantId: "amazon-sword", count: 2 }] },
    { ...sample, tests: [{ id: "t", at: "2026-06-02", ammonia: 1, nitrite: 0 }] },
  ];
}

describe("a finished job", () => {
  it("has words of its own, whatever the schedule holds", () => {
    const seen = new Set<string>();
    for (const tank of tanks())
      for (const status of ["planning", "cycling", "running"] as const)
        for (const { id } of schedule({ ...tank, status, startedAt: "2026-06-01" }, kb)) {
          seen.add(id);
          expect(jobDone(id), id).not.toBe(diaryCopy.otherJob);
        }
    // No words are left over from a job that is gone.
    expect(Object.keys(diaryCopy.jobs).filter((id) => !seen.has(id))).toEqual([]);
  });

  it("names the group of animals, and stays calm about a job it does not know", () => {
    expect(jobDone("setup-animals-2")).toBe("Animals added, group 2");
    expect(jobDone("toString")).toBe(diaryCopy.otherJob);
  });
});

describe("months", () => {
  const month = (name: string, n: number): DiaryMonth => ({
    month: name,
    entries: Array.from({ length: n }, (_, i) => ({
      type: "job",
      id: `${name}:${i}`,
      at: `${name}-01`,
      job: "glass",
    })),
  });
  const names = (months: readonly DiaryMonth[]) => months.map(({ month: name }) => name);

  it("stay whole, and the older ones are folded away", () => {
    const { recent, older } = splitMonths([
      month("2026-06", 5),
      month("2026-05", 9),
      month("2026-04", 1),
    ]);
    expect(names(recent)).toEqual(["2026-06", "2026-05"]);
    expect(names(older)).toEqual(["2026-04"]);
  });

  it("are all shown while there are few entries", () => {
    const { recent, older } = splitMonths([month("2026-06", 2), month("2026-05", 2)]);
    expect(names(recent)).toEqual(["2026-06", "2026-05"]);
    expect(older).toEqual([]);
    expect(splitMonths([])).toEqual({ recent: [], older: [] });
  });

  it("have a name with their year", () => {
    expect(fmtMonth("2026-05")).toBe("May 2026");
  });
});

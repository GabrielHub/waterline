import { describe, expect, it } from "vite-plus/test";
import { ask as copy } from "../../copy/ask";
import { withAdditions } from "../../domain/compatibility";
import { fixtureKb, PARAMETERS, runningTank } from "../../domain/planning.fixtures";
import { METRIC } from "../../domain/units";
import { compareTanks, worthComparing } from "./compare";

const kb = fixtureKb(PARAMETERS);
const tank = runningTank();
const row = (rows: ReturnType<typeof compareTanks>, id: string) => rows.find((r) => r.id === id);

describe("numbers before and after", () => {
  it("says nothing when nothing changes", () => {
    expect(compareTanks(tank, { ...tank, name: "Other" }, kb, METRIC)).toEqual([]);
  });

  it("leaves the stocking level to the line beside the drawing", () => {
    const after = withAdditions(tank, [{ speciesId: "cardinal-tetra", count: 10 }]);
    const rows = compareTanks(tank, after, kb, METRIC);
    expect(rows.length).toBeGreaterThan(0);
    expect(row(rows, "stocking")).toBeUndefined();
    expect(rows.some((r) => r.after.includes("%"))).toBe(false);
  });

  it("makes a table only of several rows, for a tank the reader could have", () => {
    const after = withAdditions(tank, [{ speciesId: "cardinal-tetra", count: 10 }]);
    const rows = compareTanks(tank, after, kb, METRIC);
    expect(worthComparing(rows, "yes")).toBe(rows.length > 1);
    expect(worthComparing(rows.slice(0, 1), "yes")).toBe(false);
    expect(worthComparing([...rows, ...rows], "no")).toBe(false);
  });

  it("reports a temperature change in the units of the reader", () => {
    const after = { ...tank, water: { ...tank.water, tempC: 27 } };
    const rows = compareTanks(tank, after, kb, { ...METRIC, temp: "F" });
    expect(row(rows, "temperature")).toMatchObject({ before: "77 °F", after: "81 °F" });
  });

  it("marks a shared range that no longer exists", () => {
    const cold = { ...kb.species[0], id: "cold-fish", tempC: [10, 16] as [number, number] };
    const speciesById = new Map(kb.speciesById).set(cold.id, cold);
    const after = withAdditions(tank, [{ speciesId: cold.id, count: 1 }]);
    const rows = compareTanks(tank, after, { ...kb, speciesById }, METRIC);
    expect(row(rows, "tempC")).toMatchObject({
      after: copy.numbers.noOverlap,
      tone: "cardinal",
    });
  });
});

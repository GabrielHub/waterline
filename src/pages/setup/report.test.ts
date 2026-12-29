import { describe, expect, test } from "vite-plus/test";
import { setupCopy } from "../../copy/setup";
import { nitrateChange } from "../../domain/chemistry";
import { waterLitres } from "../../domain/geometry";
import { fixtureKb } from "../../domain/planning.fixtures";
import { fmtVolume, METRIC } from "../../domain/units";
import { existingDesign } from "./finish";
import { EMPTY_FORM } from "./form";
import type { SetupForm } from "./form";
import { healthReport } from "./report";
import type { Report } from "./report";
import type { Line } from "./result/Lines";

const copy = setupCopy.report;
const kb = fixtureKb();
const ids = (lines: readonly Line[]): string[] => lines.map((line) => line.id);
const textOf = (lines: readonly Line[], id: string): string | undefined =>
  lines.find((line) => line.id === id)?.text;
const own = (over: Partial<SetupForm> = {}): SetupForm => ({
  ...EMPTY_FORM,
  start: "existing",
  tank: { lengthCm: 90, widthCm: 45, heightCm: 45 },
  tempC: 25,
  age: "year",
  filter: "canister",
  stock: [
    { speciesId: "ember-tetra", count: 10 },
    { speciesId: "honey-gourami", count: 2 },
  ],
  readings: { ammonia: 0, nitrite: 0, nitrate: 15, ph: 7, gh: 8, kh: 4 },
  ...over,
});
const report = (form: SetupForm): Report =>
  healthReport(existingDesign(form, kb), form, kb, METRIC);

describe("the check-up", () => {
  test("says so when nothing needs doing, and what was good", () => {
    const { main, good, unknown } = report(own());
    expect(main).toBeNull();
    expect(good.length).toBeGreaterThanOrEqual(5);
    expect(unknown).toEqual([]);
  });

  test("puts poison in the water before everything else", () => {
    const { main, more } = report(
      own({
        readings: { ammonia: 1, nitrite: 0.5 },
        stock: [
          { speciesId: "oscar", count: 1 },
          { speciesId: "ember-tetra", count: 10 },
        ],
      }),
    );
    expect(main?.topic).toBe("cycle");
    expect(main?.severity).toBe("stop");
    expect(more.length).toBeGreaterThan(0);
  });

  test("finds a fish that outgrows the tank", () => {
    const tank = { lengthCm: 76, widthCm: 30, heightCm: 46 };
    const { main } = report(own({ tank, stock: [{ speciesId: "oscar", count: 1 }] }));
    expect(main?.severity).toBe("stop");
    expect(main?.speciesIds).toContain("oscar");
    expect(main?.fix).toBeTruthy();
  });

  test("lowers high nitrate in steps, down to the same limit it warns at", () => {
    const form = own({ readings: { nitrate: 80 } });
    const { main } = report(form);
    const design = existingDesign(form, kb);
    const change = nitrateChange(design, kb, 80);
    if (!change) throw new Error("No change");
    const volume = fmtVolume((waterLitres(design) * change.percent) / 100, METRIC);
    expect(main?.id).toBe("nitrate-high");
    expect(main?.fix).toBe(copy.nitrateFix({ ...change, volume, limit: "40" }));
    const fine = report(own({ readings: { nitrate: 40 } }));
    expect(fine.main).toBeNull();
    expect(ids(fine.good)).toContain("nitrate");
  });

  test("holds shrimp to a lower nitrate limit", () => {
    const { main, good } = report(
      own({
        stock: [{ speciesId: "cherry-shrimp", count: 10 }],
        readings: { ammonia: 0, nitrite: 0, nitrate: 30, ph: 7, gh: 8, kh: 4 },
      }),
    );
    expect(main?.detail).toBe(copy.nitrateDetail("20"));
    expect(ids(good)).not.toContain("nitrate");
  });

  test("says how far water changes can go when the tap water holds nitrate", () => {
    const fix = (tap: number) =>
      report(own({ readings: { nitrate: 60 }, tap: "measured", measured: { nitrate: tap } })).main
        ?.fix;
    expect(fix(45)).toBe(copy.nitrateTap("45"));
    expect(fix(30)).not.toBe(copy.nitrateTap("30"));
  });

  test("leaves nitrate until ammonia and nitrite are dealt with", () => {
    const { main, more } = report(own({ readings: { ammonia: 6, nitrate: 80, ph: 6.4 } }));
    expect(main?.id).toBe("toxins");
    expect(more.find((i) => i.id === "nitrate-high")?.fix).toBe(copy.nitrateLater);
  });

  test("names what it could not check instead of calling it fine", () => {
    const { unknown, good } = report(own({ readings: {} }));
    expect(ids(unknown)).toEqual(["no-tests", "no-nitrate", "assumed"]);
    for (const id of ["cycle", "nitrate", "water"]) expect(ids(good)).not.toContain(id);
  });

  test("asks for a water change at a trace of ammonia or nitrite", () => {
    const { main, good } = report(
      own({ readings: { ammonia: 0, nitrite: 0.1, nitrate: 15, ph: 7, gh: 8, kh: 4 } }),
    );
    expect(ids(good)).not.toContain("cycle");
    expect(main).toMatchObject({ id: "toxins", severity: "stop" });
    expect(main?.fix).toMatch(/25%.*Feed less|feed less/);
  });

  test("does not pass tap water off as a test of the tank", () => {
    const form = own({
      readings: { ammonia: 0, nitrite: 0, nitrate: 15 },
      tap: "measured",
      measured: { ph: 7, gh: 8 },
    });
    const { good, unknown } = report(form);
    expect(existingDesign(form, kb).water).toMatchObject({ ph: 7, gh: 8, source: "estimated" });
    expect(ids(good)).not.toContain("water");
    expect(textOf(unknown, "tap-water")).toBe(copy.tapWater("pH 7.0 and 8 dGH"));
    expect(textOf(unknown, "assumed")).toBe(copy.assumed("5 dKH"));
  });

  test("says which temperature it assumed", () => {
    const { good, unknown } = report(own({ tempC: null }));
    expect(textOf(unknown, "assumed")).toBe(copy.assumed("25 °C"));
    expect(ids(good)).not.toContain("temperature");
  });

  test("tells a tank that meets the minimum size from one that only just passes", () => {
    const length = Math.max(
      ...own().stock.map(({ speciesId }) => kb.speciesById.get(speciesId)?.minTankLengthCm ?? 0),
    );
    const space = (lengthCm: number) =>
      textOf(report(own({ tank: { lengthCm, widthCm: 60, heightCm: 60 } })).good, "space");
    expect(space(length)).toBe(copy.goodSpace);
    expect(space(length * 0.96)).toBe(copy.goodSpaceClose);
    expect(space(length * 0.85)).toBe(copy.goodSpaceClose);
    expect(space(length * 0.75)).toBeUndefined();
  });

  test("gives the weekly water change as a volume too", () => {
    const { waterChange } = report(own());
    const litres = waterLitres(existingDesign(own(), kb));
    expect(waterChange.volume).toBe(fmtVolume((litres * waterChange.percent) / 100, METRIC));
  });

  test("does not praise or question an empty tank", () => {
    const { main, good, unknown } = report(own({ stock: [], readings: {} }));
    expect(main).toBeNull();
    expect(good).toEqual([]);
    expect(unknown).toEqual([]);
  });

  test("mentions the sun and too little time as smaller notes", () => {
    const notes = report(own({ daylight: "direct", minutes: 15 })).notes.map((n) => n.id);
    expect(notes).toContain("sun");
    expect(notes).toContain("time");
  });
});

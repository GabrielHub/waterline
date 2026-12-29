import { describe, expect, test } from "vite-plus/test";
import { method } from "../../../copy/method";
import { KB_KINDS, loadKb } from "../../../data";
import { fixtureKb as recordsKb } from "../../../data/fixtures";
import { constantsFrom } from "../../../domain/chemistry";
import { defaultDesign } from "../../../domain/defaults";
import { fixtureKb, parameter, runningTank } from "../../../domain/planning.fixtures";
import { bandFor, litresEach } from "../../../domain/stocking";
import { METRIC, unitLabel } from "../../../domain/units";
import { bandRanges } from "./bands";
import { evidenceOf, hostOf, sitesOf } from "./evidence";
import { exampleMessages } from "./examples";
import { FORECAST_PARAMETERS, forecastNumbers, freshStart } from "./forecast";
import { figure, rangeOf, share } from "./numbers";
import { SECOND_CHECK } from "./secondCheck";

describe("stocking levels", () => {
  test("cover every percentage without gaps and agree with the planner", () => {
    const ranges = bandRanges();
    expect(ranges[0].from).toBe(0);
    expect(ranges.at(-1)?.to).toBeNull();
    ranges.forEach(({ band, from, to }, i) => {
      if (i) expect(from).toBe(ranges[i - 1].to);
      expect(bandFor(from + 1)).toBe(band);
      if (to !== null) expect(bandFor(to)).toBe(band);
    });
  });

  test("length rules count animals that crawl at a tenth of their length", async () => {
    const kb = await loadKb();
    const [shrimp, neon] = ["cherry-shrimp", "neon-tetra"].map((id) => kb.speciesById.get(id)!);
    expect(litresEach(shrimp, "cm-per-litre")).toBeCloseTo(shrimp.sizeCm / 10);
    expect(litresEach(neon, "cm-per-litre")).toBeCloseTo(neon.sizeCm);
  });
});

test("the example mix brings up one message of each kind", async () => {
  const messages = exampleMessages(await loadKb(), METRIC);
  expect(messages.map((m) => m.severity)).toEqual(["stop", "warn", "note"]);
});

describe("the forecast", () => {
  test("every number listed on the page changes the model", () => {
    const plain = constantsFrom(fixtureKb());
    for (const id of FORECAST_PARAMETERS)
      expect(constantsFrom(fixtureKb([parameter(id, 0.123)])), id).not.toEqual(plain);
  });

  test("the example starts without ammonia-eating bacteria, whatever the tank looks like now", () => {
    const points = freshStart(runningTank(), fixtureKb());
    expect(points[0].phase).toBe("cycling");
    expect(Math.max(...points.map((p) => p.ammonia))).toBeGreaterThan(1);
    expect(Math.max(...points.map((p) => p.nitrite))).toBeGreaterThan(1);
  });

  test("the example takes the four to eight weeks that the page gives for a new filter", async () => {
    const ready = freshStart(defaultDesign(), await loadKb()).find((p) => p.phase !== "cycling");
    expect(ready?.day).toBeGreaterThanOrEqual(28);
    expect(ready?.day).toBeLessThanOrEqual(56);
  });
});

describe("evidence", () => {
  const kb = recordsKb();

  test("counts records by kind and leaves unrated kinds unrated", () => {
    const rows = evidenceOf(kb);
    const animals = rows.find((r) => r.kind === "species");
    expect(animals?.records).toBe(kb.species.length);
    expect(animals?.confidence?.high).toBe(kb.species.length);
    expect(rows.find((r) => r.kind === "glossary")?.confidence).toBeNull();
    expect(rows.some((r) => r.kind === "articles")).toBe(false);
  });

  test("a site counts once for each record that cites it", () => {
    const { sites, pages } = sitesOf(kb);
    expect(pages).toBe(1);
    expect(sites).toEqual([
      {
        host: "example.com",
        records: kb.species.length + kb.plants.length + kb.materials.length + kb.problems.length,
      },
    ]);
  });

  test("host names", () => {
    expect(hostOf("https://www.fishbase.se/x")).toBe("fishbase.se");
    expect(hostOf("not a link")).toBeNull();
  });
});

test("the second check covers every record the library ships", async () => {
  const kb = await loadKb();
  const records = KB_KINDS.reduce((sum, kind) => sum + kb[kind].length, 0);
  expect(SECOND_CHECK.records).toBe(records);
  expect(SECOND_CHECK.checked).toBeLessThanOrEqual(records);
});

test("small shares keep their second decimal", () => {
  expect(share(0.152, METRIC)).toBe("0.15 L");
  expect(share(1.52, METRIC)).toBe("1.5 L");
});

test("model numbers are shown in units people know", () => {
  const kb = fixtureKb([parameter("aob-temperature-theta", 1.098)]);
  const gain = (temp: "C" | "F") => forecastNumbers(kb, { ...METRIC, temp })[0];
  expect(figure(gain("C").value)).toBe("9.8");
  expect(figure(gain("F").value)).toBe("5.33");
  for (const temp of ["C", "F"] as const)
    expect(gain(temp).unit).toContain(unitLabel("temp", { ...METRIC, temp }));
});

test("a fixed constant has no range", () => {
  expect(rangeOf(25, 55)).toBe(method.research.parameterRange("25", "55"));
  expect(rangeOf(2729.92, 2729.92)).toBeNull();
});

test("figures keep three digits", () => {
  expect([0.4, 1.098, 92, 2729.92].map(figure)).toEqual(["0.4", "1.1", "92", "2,730"]);
});

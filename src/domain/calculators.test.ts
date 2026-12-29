import { beforeAll, describe, expect, it } from "vite-plus/test";
import { loadKb } from "../data";
import type { Kb } from "../data";
import {
  CO2_BANDS,
  co2Band,
  co2From,
  convert,
  cToF,
  cycleDose,
  dose,
  DROPS_PER_ML,
  feedGrams,
  fertiliserWeek,
  filterFlow,
  floorAdvice,
  freeAmmonia,
  fToC,
  glassPane,
  GLASS_SAFETY,
  GLASS_SHEETS_MM,
  heaterSize,
  heatLossPerDegree,
  levelDropCm,
  lightPlan,
  litresBelow,
  mixWater,
  powerUse,
  saltDose,
  settledHardness,
  settledNitrate,
  setupWeight,
  substrateNeed,
  tankVolume,
  UNIT_KINDS,
  unitsOf,
  waterChange,
} from "./calculators";
import { phFrom } from "./chemistry";
import { SHAPE_DIMS, volumeOf } from "./geometry";
import type { ShapeDims, TankShape } from "./geometry";
import { FREE_AMMONIA_LIMITS } from "./toxins";

const DIMS: ShapeDims = {
  lengthCm: 90,
  widthCm: 45,
  heightCm: 45,
  diameterCm: 40,
  sideCm: 30,
  radiusCm: 60,
  bowCm: 10,
  cutLengthCm: 40,
  cutWidthCm: 20,
};
const SHAPES = Object.keys(SHAPE_DIMS) as TankShape[];

describe("tankVolume", () => {
  it("adds up to the full tank for every shape", () => {
    for (const shape of SHAPES) {
      const v = tankVolume({ shape, dims: DIMS, gapCm: 3, bedCm: 4, decorL: 1.5 });
      expect(v.grossL, shape).toBeCloseTo(volumeOf(shape, DIMS));
      expect(v.waterL + v.gapL + v.bedL + v.decorL, shape).toBeCloseTo(v.grossL);
      expect(v.waterL, shape).toBeGreaterThan(0);
    }
  });

  it("takes off the gap, the grains and the rock", () => {
    const v = tankVolume({
      shape: "rectangle",
      dims: { lengthCm: 100, widthCm: 50, heightCm: 50 },
      gapCm: 5,
      bedCm: 6,
      decorL: 10,
    });
    expect(v.grossL).toBeCloseTo(250);
    expect(v.gapL).toBeCloseTo(25);
    expect(v.bedL).toBeCloseTo(18);
    expect(v.waterL).toBeCloseTo(197);
  });

  it("never reports negative water", () => {
    const small = { shape: "cube", dims: { sideCm: 20 } } as const;
    expect(tankVolume({ ...small, gapCm: 30, bedCm: 5, decorL: 5 }).waterL).toBe(0);
    expect(tankVolume({ ...small, gapCm: 0, bedCm: 0, decorL: 500 }).waterL).toBe(0);
    expect(tankVolume({ shape: "cube", dims: {}, gapCm: 2, bedCm: 2, decorL: 1 }).grossL).toBe(0);
  });

  it("fills a bowl along its curve", () => {
    const bowl = { diameterCm: 30 };
    expect(litresBelow("sphere", bowl, 15)).toBeCloseTo(volumeOf("sphere", bowl) / 2);
    expect(litresBelow("sphere", bowl, 30)).toBeCloseTo(volumeOf("sphere", bowl));
    expect(litresBelow("sphere", bowl, 5)).toBeLessThan(volumeOf("sphere", bowl) / 6);
  });
});

describe("convert", () => {
  it("knows the usual pairs", () => {
    expect(convert("volume", 20, "usgal", "l")).toBeCloseTo(75.708, 3);
    expect(convert("volume", 100, "l", "ukgal")).toBeCloseTo(21.997, 3);
    expect(convert("volume", 1, "usgal", "usfloz")).toBeCloseTo(128);
    expect(convert("volume", 1, "ft3", "l")).toBeCloseTo(28.317, 3);
    expect(convert("length", 36, "in", "cm")).toBeCloseTo(91.44);
    expect(convert("weight", 1, "lb", "g")).toBeCloseTo(453.592, 3);
    expect(convert("hardness", 1, "deg", "ppm")).toBeCloseTo(17.848);
    expect(convert("hardness", 100, "ppm", "deg")).toBeCloseTo(5.603, 3);
    expect(convert("conductivity", 400, "us", "tds5")).toBeCloseTo(200);
    expect(convert("conductivity", 210, "tds7", "us")).toBeCloseTo(300);
  });

  it("returns to the start for every pair", () => {
    for (const kind of UNIT_KINDS)
      for (const from of unitsOf(kind))
        for (const to of unitsOf(kind)) {
          const there = convert(kind, 7, from, to);
          expect(there).not.toBeNull();
          expect(convert(kind, there ?? 0, to, from)).toBeCloseTo(7);
        }
  });

  it("refuses units of another kind", () => {
    expect(convert("volume", 1, "l", "cm")).toBeNull();
  });

  it("converts temperature both ways", () => {
    expect(cToF(25)).toBeCloseTo(77);
    expect(fToC(77)).toBeCloseTo(25);
  });
});

describe("water changes", () => {
  it("gives the litres and what is replaced over four weeks", () => {
    const weekly = waterChange(160, 25, 7);
    expect(weekly.litres).toBeCloseTo(40);
    expect(weekly.replacedInFourWeeks).toBeCloseTo(1 - 0.75 ** 4);
    // Many small changes replace less than one large change of the same total.
    expect(waterChange(160, 15, 3.5).replacedInFourWeeks).toBeLessThan(
      waterChange(160, 30, 7).replacedInFourWeeks,
    );
  });

  it("matches the settled nitrate table in the library", () => {
    const at = (rise: number, percent: number) =>
      settledNitrate({ tapNitrate: 0, risePerDay: rise / 7, percent, everyDays: 7 });
    expect(at(5, 25)).toBeCloseTo(20);
    expect(at(10, 50)).toBeCloseTo(20);
    expect(at(20, 40)).toBeCloseTo(50);
    expect(at(10, 0)).toBe(Infinity);
    expect(settledNitrate({ tapNitrate: 5, risePerDay: 0, percent: 0, everyDays: 7 })).toBe(5);
  });

  it("works out how far the surface falls", () => {
    expect(levelDropCm(40.5, 4050)).toBeCloseTo(10);
    expect(levelDropCm(40, 0)).toBe(0);
  });
});

describe("dose", () => {
  it("scales a label rate to the tank", () => {
    expect(dose({ amount: 5, per: 200, perUnit: "l", waterL: 150 })).toBeCloseTo(3.75);
    expect(dose({ amount: 1, per: 10, perUnit: "usgal", waterL: 75.708 })).toBeCloseTo(2, 3);
    expect(dose({ amount: 1, per: 10, perUnit: "ukgal", waterL: 90.922 })).toBeCloseTo(2, 3);
    expect(dose({ amount: 1, per: 0, perUnit: "l", waterL: 100 })).toBe(0);
    expect(DROPS_PER_ML).toBe(20);
  });
});

describe("substrateNeed", () => {
  const bed = {
    lengthCm: 90,
    widthCm: 45,
    frontCm: 4,
    backCm: 8,
    densityKgPerL: 1.6,
    sparePercent: 0,
  };

  it("matches the worked example in the library", () => {
    const need = substrateNeed({ ...bed, bagSize: 9, bagUnit: "l" });
    expect(need.litres).toBeCloseTo(24.3);
    expect(need.kg).toBeCloseTo(38.9, 1);
    expect(need.bags).toBe(3);
    expect(need.slides).toBe(false);
    expect(
      substrateNeed({ ...bed, sparePercent: 10, bagSize: 9, bagUnit: "l" }).litres,
    ).toBeCloseTo(26.7, 1);
  });

  it("counts bags sold by weight and does not round an exact fit up", () => {
    expect(substrateNeed({ ...bed, bagSize: 10, bagUnit: "kg" }).bags).toBe(4);
    expect(substrateNeed({ ...bed, bagSize: 8.1, bagUnit: "l" }).bags).toBe(3);
  });

  it("warns about a bank that will slump", () => {
    expect(substrateNeed({ ...bed, backCm: 28, bagSize: 9, bagUnit: "l" }).slides).toBe(true);
  });
});

describe("heaterSize", () => {
  const room = { targetC: 25, roomC: 19, lid: true };
  const size = (lengthCm: number, widthCm: number, heightCm: number) => {
    const h = heaterSize({ lengthCm, widthCm, heightCm, ...room });
    return h && `${h.count} x ${h.eachW}`;
  };

  it("agrees with the sizes given in the library for a six degree lift", () => {
    expect(size(50, 30, 27)).toBe("1 x 50");
    expect(size(60, 36, 35)).toBe("1 x 100");
    expect(size(100, 50, 40)).toBe("2 x 100");
    expect(size(120, 50, 50)).toBe("2 x 150");
    expect(size(150, 60, 50)).toBe("2 x 200");
  });

  it("needs more without a lid and nothing in a warm room", () => {
    const tank = { lengthCm: 90, widthCm: 45, heightCm: 45 };
    expect(heatLossPerDegree({ ...tank, lid: false })).toBeGreaterThan(
      heatLossPerDegree({ ...tank, lid: true }),
    );
    expect(heaterSize({ ...tank, lid: true, targetC: 20, roomC: 21 })).toBeNull();
  });

  it("splits a very large demand over enough heaters", () => {
    const big = heaterSize({ lengthCm: 250, widthCm: 80, heightCm: 70, ...room, roomC: 12 });
    expect(big && big.count * big.eachW).toBeGreaterThanOrEqual(big?.neededW ?? Infinity);
  });
});

describe("filterFlow", () => {
  it("multiplies the tank by the turnover", () => {
    expect(filterFlow(120, "community")).toEqual([600, 960]);
  });
});

describe("freeAmmonia", () => {
  it("follows Emerson: about 0.56 percent at pH 7 and 25 C, ten times that at pH 8", () => {
    expect(freeAmmonia(1, 7, 25).share).toBeCloseTo(0.0056, 4);
    expect(freeAmmonia(1, 8, 25).free).toBeCloseTo(0.0538, 3);
  });

  it("gives the highest reading that is still safe", () => {
    const { safeTotal } = freeAmmonia(1, 8, 25);
    expect(freeAmmonia(safeTotal, 8, 25).free).toBeCloseTo(0.02);
  });
});

describe("co2From", () => {
  it("reverses the pH model", () => {
    for (const kh of [2, 4, 8]) expect(co2From(phFrom(kh, 25, 25), kh, 25)).toBeCloseTo(25);
    expect(co2From(7, 4, 25)).toBeCloseTo(14, 0);
  });

  it("names the band", () => {
    expect(co2Band(3)).toBe("natural");
    expect(co2Band(25)).toBe("target");
    expect(co2Band(41)).toBe("danger");
    expect(CO2_BANDS.map(([, to]) => to)).toEqual([10, 20, 30, 40, Infinity]);
  });
});

describe("mixWater", () => {
  const recipe = { litres: 40, source: "mix" } as const;

  it("blends hard tap water with pure water", () => {
    const mix = mixWater({ ...recipe, tap: { gh: 16, kh: 6 }, target: { gh: 6, kh: 3 } });
    expect(mix.tapL).toBeCloseTo(15);
    expect(mix.roL).toBeCloseTo(25);
    expect(mix.mixG).toBeCloseTo(0);
    // The blend holds 2.25 dKH, so 0.75 is missing: 3 g per 100 L for each degree.
    expect(mix.sodaG).toBeCloseTo(0.9, 1);
  });

  it("builds water from nothing with either source", () => {
    const pure = { litres: 100, tap: { gh: 0, kh: 0 }, target: { gh: 6, kh: 2 } };
    const mix = mixWater({ ...pure, source: "mix" });
    expect(mix.roL).toBe(100);
    expect(mix.mixG).toBeCloseTo(40);
    expect(mix.sodaG).toBeCloseTo(6, 1);
    const salts = mixWater({ ...pure, source: "gypsum" });
    expect(salts.mixG).toBe(0);
    expect(salts.gypsumG).toBeCloseTo(13.8, 1);
    expect(salts.epsomG).toBeCloseTo(6.6, 1);
  });

  it("leaves tap water alone when it only needs salts", () => {
    const mix = mixWater({ ...recipe, tap: { gh: 3, kh: 2 }, target: { gh: 6, kh: 4 } });
    expect(mix.tapL).toBe(40);
    expect(mix.roL).toBe(0);
    expect(mix.mixG).toBeCloseTo(8);
  });
});

describe("saltDose", () => {
  it("uses the library's emergency dose unless nitrite needs more", () => {
    expect(saltDose(100, "nitrite", 1).grams).toBeCloseTo(16);
    expect(saltDose(100, "nitrite", 20).grams).toBeCloseTo(32.9, 1);
  });

  it("is no dose at all without nitrite", () => {
    expect(saltDose(100, "nitrite", 0)).toMatchObject({ gPerL: 0, grams: 0, parts: 1 });
    expect(saltDose(100, "nitrite").grams).toBe(0);
  });

  it("spreads strong doses over days", () => {
    expect(saltDose(50, "recovery")).toEqual({ gPerL: 1, grams: 50, parts: 1, eachG: 50 });
    const ich = saltDose(50, "ich");
    expect(ich.grams).toBe(200);
    expect(ich.parts).toBe(3);
    expect(ich.eachG * ich.parts).toBeCloseTo(200);
  });
});

describe("cycleDose", () => {
  const base = { waterL: 100, targetPpm: 2, nowPpm: 0, percent: 10 };

  it("weighs ammonium chloride and measures solution", () => {
    expect(cycleDose({ ...base, source: "chloride" }).amount).toBeCloseTo(0.63, 2);
    expect(cycleDose({ ...base, source: "solution" }).amount).toBeCloseTo(2.07, 2);
    expect(cycleDose({ ...base, source: "chloride" }).khUsed).toBeCloseTo(0.66, 2);
  });

  it("only tops up what is missing", () => {
    expect(cycleDose({ ...base, nowPpm: 1.5, source: "chloride" }).addPpm).toBeCloseTo(0.5);
    expect(cycleDose({ ...base, nowPpm: 3, source: "chloride" }).amount).toBe(0);
    expect(cycleDose({ ...base, percent: 0, source: "solution" }).amount).toBe(0);
  });
});

describe("fertiliserWeek", () => {
  const base = { waterL: 100, hardWater: false, ironPercent: 7 } as const;

  it("matches the weights in the library for 100 litres", () => {
    const g = fertiliserWeek({ ...base, plan: "ei" });
    expect(g.potassiumNitrate).toBeCloseTo(3.26, 2);
    expect(g.monopotassiumPhosphate).toBeCloseTo(0.43, 2);
    expect(g.potassiumSulphate).toBeCloseTo(3.6, 1);
    expect(g.epsomSalt).toBeCloseTo(10.1, 1);
    expect(g.traceMix).toBeCloseTo(0.71, 2);
  });

  it("scales down and drops Epsom salt for hard water", () => {
    const lean = fertiliserWeek({ ...base, plan: "lean", hardWater: true });
    expect(lean.potassiumNitrate).toBeCloseTo(0.98, 2);
    expect(lean.epsomSalt).toBe(0);
    expect(fertiliserWeek({ ...base, plan: "ei", ironPercent: 0 }).traceMix).toBe(0);
  });
});

describe("lightPlan", () => {
  const tank = { tankL: 100, isNew: false };

  it("keeps bright light for tanks with CO2", () => {
    const rich = lightPlan({ ...tank, need: "high", co2: true });
    expect(rich).toEqual({ par: [60, 120], lumens: [4000, 6000], hours: [8, 9], capped: false });
    const poor = lightPlan({ ...tank, need: "high", co2: false });
    expect(poor.capped).toBe(true);
    expect(poor.par).toEqual([30, 50]);
  });

  it("starts every planted tank at six hours", () => {
    expect(lightPlan({ ...tank, need: "low", co2: false, isNew: true }).hours).toEqual([6, 6]);
    expect(lightPlan({ ...tank, need: "none", co2: false }).par).toBeNull();
  });
});

describe("setupWeight", () => {
  it("lands near published weights of filled tanks", () => {
    // Aqueon lists 208 kg for its 91 x 46 x 41 cm tank filled with water, frame included.
    const w = setupWeight({
      lengthCm: 91,
      widthCm: 46,
      heightCm: 41,
      gapCm: 0,
      paneMm: 6,
      acrylic: false,
      bedCm: 0,
      bedKgPerL: 1.6,
      rockKg: 0,
      standKg: 0,
    });
    expect(w.totalKg).toBeGreaterThan(188);
    expect(w.totalKg).toBeLessThan(215);
    expect(w.kgPerM2).toBeCloseTo(w.totalKg / (0.91 * 0.46));
  });

  it("counts rock less the water it pushes out", () => {
    const base = {
      lengthCm: 100,
      widthCm: 50,
      heightCm: 50,
      gapCm: 3,
      paneMm: 10,
      acrylic: false,
      bedCm: 5,
      bedKgPerL: 1.5,
      rockKg: 0,
      standKg: 40,
    };
    const extra = setupWeight({ ...base, rockKg: 26 }).totalKg - setupWeight(base).totalKg;
    // At 1.9 kg per litre, between wet wood and stone, 26 kg push out 13.7 litres.
    expect(extra).toBeCloseTo(26 - 26 / 1.9);
  });

  it("asks for advice where the article does", () => {
    expect(floorAdvice(800, "slab")).toBe("fine");
    expect(floorAdvice(180, "timber")).toBe("fine");
    expect(floorAdvice(300, "timber")).toBe("place-well");
    expect(floorAdvice(500, "timber")).toBe("get-advice");
    expect(floorAdvice(240, "upstairs")).toBe("get-advice");
  });

  it("goes by the real weight when a set-up is heavier than the article plans for", () => {
    // 200 L at 1.5 kg per litre, and a stand of up to 80 kg on top.
    expect(floorAdvice(200, "timber", { totalKg: 380, standKg: 80 })).toBe("fine");
    expect(floorAdvice(200, "timber", { totalKg: 480, standKg: 80 })).toBe("place-well");
    expect(floorAdvice(200, "timber", { totalKg: 380, standKg: 40 })).toBe("place-well");
    expect(floorAdvice(500, "timber", { totalKg: 300 })).toBe("get-advice");
    expect(floorAdvice(200, "slab", { totalKg: 5000 })).toBe("fine");
  });
});

/**
 * Pilkington, Aquaria Ready Reckoner (2006): smallest sheet in mm for fresh water and four supported edges,
 * by length of the pane, for heights from 40 to 95 cm in steps of 5.
 */
const PILKINGTON: Record<number, readonly number[]> = {
  120: [6, 8, 10, 10, 12, 12, 15, 15, 15, 19, 19, 19],
  140: [6, 8, 10, 10, 12, 12, 15, 15, 19, 19, 19, 19],
  160: [8, 8, 10, 10, 12, 12, 15, 15, 19, 19, 19, 25],
};
/** Length, height and glass of the rimless tanks that ADA sells, cm and mm. */
const ADA_CUBE_GARDEN = [
  [45, 30, 5],
  [60, 36, 6],
  [90, 45, 10],
  [120, 50, 12],
  [150, 60, 15],
  [180, 60, 15],
] as const;

describe("glassPane", () => {
  it.each(Object.entries(PILKINGTON))(
    "is never thinner than Pilkington's table for a braced pane of %s cm",
    (length, sheets) => {
      sheets.forEach((mm, i) => {
        const height = 40 + 5 * i;
        const { sheetMm } = glassPane(Number(length), height, GLASS_SAFETY.braced);
        expect(sheetMm, `${height} cm high`).toBeGreaterThanOrEqual(mm);
        const next = GLASS_SHEETS_MM[GLASS_SHEETS_MM.findIndex((sheet) => sheet === mm) + 1];
        expect(sheetMm, `${height} cm high`).toBeLessThanOrEqual(next ?? mm);
      });
    },
  );

  it.each(ADA_CUBE_GARDEN)("agrees with ADA on a rimless tank of %s by %s cm", (l, h, mm) => {
    expect(glassPane(l, h, GLASS_SAFETY.rimless).sheetMm).toBe(mm);
  });

  it("reports the safety of the sheet it picked", () => {
    const pane = glassPane(90, 45, 3.8);
    expect(pane.sheetMm).toBeGreaterThanOrEqual(pane.neededMm);
    expect(pane.actualSafety).toBeGreaterThanOrEqual(3.8);
    expect(pane.pushKg).toBeCloseTo(91.1, 1);
  });

  it("grows with length only up to three times the depth, and gives up on very deep tanks", () => {
    expect(glassPane(200, 50, 3.8).neededMm).toBeCloseTo(glassPane(400, 50, 3.8).neededMm);
    expect(glassPane(300, 150, 6).sheetMm).toBeNull();
    expect(glassPane(0, 0, 3.8).neededMm).toBe(0);
  });
});

describe("powerUse", () => {
  const input = {
    lossWPerC: 15,
    waterC: 25,
    roomC: 21,
    filterW: 20,
    lightW: 30,
    lightHours: 8,
    otherW: 0,
    usdPerKwh: 0.17,
  };

  it("lets pumps and lamps carry part of the heating", () => {
    const p = powerUse(input);
    expect(p.heaterAverageW).toBeCloseTo(60 - 30 * 0.6);
    expect(p.kwhPerMonth).toBeCloseTo((42 + 20 + 10) * 24 * 0.0304);
    expect(p.usdPerMonth).toBeCloseTo(p.kwhPerMonth * 0.17);
  });

  it("does not heat a tank that is cooler than the room", () => {
    expect(powerUse({ ...input, waterC: 18 }).parts.heater).toBe(0);
  });
});

describe("settledHardness", () => {
  it("matches the example in the library", () => {
    expect(settledHardness(10, 5, 25)).toBeCloseTo(12);
    expect(settledHardness(10, 0, 0)).toBe(10);
    expect(settledHardness(10, 5, 0)).toBe(Infinity);
  });
});

describe("feedGrams", () => {
  it("scales with number and age, and less than evenly with weight", () => {
    const one = feedGrams({ count: 1, massG: 1, stage: "adult", foodPerMass: 0.02 });
    expect(one).toBeCloseTo(0.02);
    expect(feedGrams({ count: 10, massG: 1, stage: "fry", foodPerMass: 0.02 })).toBeCloseTo(0.6);
    expect(feedGrams({ count: 1, massG: 10, stage: "adult", foodPerMass: 0.02 })).toBeLessThan(0.2);
  });
});

describe("constants shared with the knowledge base", () => {
  let kb: Kb;
  beforeAll(async () => {
    kb = await loadKb();
  });
  const parameter = (id: string) => {
    const found = kb.parametersById.get(id);
    if (!found) throw new Error(`No parameter ${id}`);
    return found;
  };

  it("sizes glass with the design strength and bending factors on record", () => {
    const strength = parameter("glass-design-strength").value;
    const { value: usual, high } = parameter("glass-safety-factor");
    expect(GLASS_SAFETY.braced).toBe(usual);
    expect(GLASS_SAFETY.rimless).toBeGreaterThan(usual);
    expect(GLASS_SAFETY.rimless).toBeLessThanOrEqual(high);
    for (const [ratio, id] of [
      [1, "glass-bending-factor-ratio-1"],
      [1.5, "glass-bending-factor-ratio-1-5"],
      [2, "glass-bending-factor-ratio-2"],
      [3, "glass-bending-factor-ratio-3"],
    ] as const) {
      const exact = Math.sqrt((parameter(id).value * 500 ** 3 * 1e-5 * usual) / strength);
      expect(glassPane(50 * ratio, 50, usual).neededMm, id).toBeCloseTo(exact, 6);
    }
  });

  it("draws the ammonia limits where the library does", () => {
    expect(FREE_AMMONIA_LIMITS.watch).toBe(parameter("un-ionised-ammonia-chronic-limit").value);
    expect(FREE_AMMONIA_LIMITS.harm).toBe(parameter("un-ionised-ammonia-harm-threshold").value);
  });

  it("draws the CO2 limits where the library does", () => {
    const ends = new Map(CO2_BANDS);
    expect(ends.get("low")).toBe(parameter("co2-comfort-limit-fish").value);
    expect(ends.get("high")).toBe(parameter("co2-danger-level-fish").value);
  });

  it("puts back carbonate hardness at the rate on record", () => {
    // Baking soda weighs 84 g per equivalent.
    const { sodaG } = mixWater({
      litres: 100,
      tap: { gh: 0, kh: 0 },
      target: { gh: 0, kh: 1 },
      source: "mix",
    });
    expect(sodaG).toBeCloseTo(parameter("dkh-to-alkalinity").value * 8.4007, 3);
  });
});

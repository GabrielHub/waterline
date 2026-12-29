import { beforeAll, describe, expect, test } from "vite-plus/test";
import { loadKb } from "../../data";
import type { Kb } from "../../data";
import {
  adviceFrom,
  chemistryInput,
  forecast,
  freshSoil,
  simulate,
  staysClear,
} from "../../domain/chemistry";
import { checkTank, ruleOf } from "../../domain/compatibility";
import { schedule, URGENT_CHANGE_JOB } from "../../domain/schedule";
import { decodeDesign, encodeDesign } from "../../domain/share";
import { stocking } from "../../domain/stocking";
import { DIRT_ID, disturbsCap } from "../../domain/substrate";
import type { TankDesign } from "../../domain/types";
import { METRIC } from "../../domain/units";
import { bedAmount, floorLoad } from "../plan/logic/ground";
import { offerForGround } from "../tank/decorate/planOffer";
import { existingDesign, suggestionsFor } from "./finish";
import { answersFrom, EMPTY_FORM } from "./form";
import type { SetupForm } from "./form";

const form: SetupForm = {
  ...EMPTY_FORM,
  start: "new",
  bed: "walstad",
  sizeMode: "preset",
  tank: { lengthCm: 60, widthCm: 30, heightCm: 35 },
  // Previous answers are still there when the keeper goes back and picks a different bed.
  light: "high",
  plants: "none",
  budgetUsd: 150,
};

describe("a Walstad tank from Set up to Plan", () => {
  let kb: Kb;
  let design: TankDesign;
  beforeAll(async () => {
    kb = await loadKb();
    const [first] = suggestionsFor(form, kb, METRIC);
    design = first.design;
  });

  test("a small budget still buys a capped bed, dense planting and a filter", () => {
    expect(answersFrom(form)).toMatchObject({ plants: "heavy", light: "medium" });
    expect(answersFrom({ ...form, bed: "sand" })).toMatchObject({ plants: "none", light: "high" });
    expect(design.substrateId).toBe(DIRT_ID);
    expect(design.scene.substrate).toMatchObject({ asset: "natural-sand", frontCm: 4, backCm: 4 });
    expect(design.equipment.filterType).not.toBe("none");
    expect(design.equipment.co2).toBe("none");
    expect(design.plantLevel).toBe("heavy");
    const plants = design.plants.map((p) => kb.plantsById.get(p.plantId)!);
    expect(plants.some((p) => p.growth === "fast")).toBe(true);
    expect(plants.some((p) => p.form === "floating")).toBe(true);
    expect(design.livestock.some((a) => disturbsCap(kb.speciesById.get(a.speciesId)!))).toBe(false);
    expect(stocking(design, kb).percent).toBeLessThanOrEqual(60);
    expect(staysClear(design, kb)).toBe(true);
  });

  test("the visible sand and both shopping quantities survive sharing", () => {
    const shared = decodeDesign(encodeDesign(design))!;
    expect(shared.substrateId).toBe(DIRT_ID);
    expect(offerForGround(shared, kb)).toBeNull();
    const bed = bedAmount(shared, kb, METRIC);
    expect(bed.layers.map((l) => l.litres)).toEqual([3.6, 3.6]);
    expect(bed.layers.map((l) => l.bags.bagUnit)).toEqual(["l", "kg"]);
    expect(bed.kg).toBeCloseTo(floorLoad(shared, kb).weight.bedKg);
  });

  test("only the organic layer drives the startup pulse and respiration, without active-soil KH binding", () => {
    const input = chemistryInput(design, kb);
    const deeper = chemistryInput(
      {
        ...design,
        scene: { ...design.scene, substrate: { ...design.scene.substrate, backCm: 8 } },
      },
      kb,
    );
    expect(input.soil?.activeDays).toBe(0);
    expect(input.soil!.ammoniaN * input.waterL).toBeCloseTo(deeper.soil!.ammoniaN * deeper.waterL);
    const early = simulate(input, 14);
    expect(early[1].ammonia).toBeGreaterThan(early[0].ammonia);
    const inert = simulate({ ...input, soil: { ...input.soil!, ammoniaN: 0 } }, 1);
    expect(early[1].oxygen).toBeLessThan(inert[1].oxygen);
    expect(early[1].co2).toBeGreaterThan(inert[1].co2);
    expect(early.every((p) => !p.dosed && !p.stocked)).toBe(true);
    expect(adviceFrom(early).some((a) => a.id === "ammonia-peak" && a.tone === "note")).toBe(true);
    const full = forecast(design, kb, { days: 120 });
    expect(full.find((p) => p.dosed)!.day).toBeGreaterThanOrEqual(14);
    expect(full.at(-1)?.stocked).toBe(1);
    expect(chemistryInput({ ...design, status: "running" }, kb).soil).toBeNull();
  });

  test("the schedule changes with age, growth and actual animals", () => {
    const now = new Date("2026-06-25T12:00:00Z");
    const cycling: TankDesign = { ...design, status: "cycling", startedAt: "2026-06-23T12:00:00Z" };
    const jobs = (d: TankDesign) => schedule(d, kb, { now });
    const early = jobs(cycling);
    expect(early.find((t) => t.id === "cycle-test")?.everyDays).toBe(1);
    expect(early.some((t) => t.id === "cycle-dose" || t.id === "setup-ammonia")).toBe(false);
    expect(freshSoil({ ...cycling, startedAt: null }, now)).toBe(true);
    expect(freshSoil({ ...cycling, startedAt: "2026-06-01T12:00:00Z" }, now)).toBe(false);
    const running: TankDesign = {
      ...cycling,
      status: "running",
      tests: [{ id: "bad", at: now.toISOString(), nitrite: 0.5 }],
    };
    const ids = jobs(running).map((t) => t.id);
    expect(ids[0]).toBe(URGENT_CHANGE_JOB);
    expect(ids).toEqual(expect.arrayContaining(["growth", "water-change", "vacuum"]));
    expect(ids.some((id) => ["fertilise", "soil", "root-tabs"].includes(id))).toBe(false);
  });

  test("an existing tank keeps its real planting and warns when animals can uncover soil", () => {
    const digger = kb.species.find((s) => s.flags.includes("burrower"))!;
    const owned = existingDesign(
      { ...form, start: "existing", plants: "light", stock: [{ speciesId: digger.id, count: 1 }] },
      kb,
    );
    expect(owned.plantLevel).toBe("light");
    expect(checkTank(owned, kb).map(ruleOf)).toEqual(
      expect.arrayContaining(["substrate-cap", "soil-plants"]),
    );
    expect(
      checkTank({ ...owned, substrateId: "quartz-sand" }, kb).some(
        (i) => ruleOf(i) === "substrate-cap",
      ),
    ).toBe(false);
  });
});

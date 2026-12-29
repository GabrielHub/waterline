import { tools as copy } from "../../copy/tools";
import {
  co2From,
  cToF,
  cycleDose,
  fertiliserWeek,
  filterFlow,
  freeAmmonia,
  glassPane,
  heaterSize,
  lightPlan,
  powerUse,
  saltDose,
} from "../../domain/calculators";
import { dailyFood, evaporationLitres } from "../../domain/chemistry";
import { fmt, fmtMoney, fmtWater, fmtWeight, L_PER_US_GAL } from "../../domain/units";
import type { ToolContext } from "./context";
import { digits, flowRange, grams, millilitres, percent, phText, tenths, watts } from "./format";
import * as model from "./model";
import type { ToolId } from "./registry";
import { bagSize, substrateFor, weightFor } from "./work";

const say = copy.glance;
const { items } = copy;

/** A figure with the words that finish it: "41 gal", "of water". */
export type Glance = readonly [figure: string, rest: string];

/** Each tool's answer for the person's own tank, short enough to read at a glance. */
export const GLANCE: Record<ToolId, (ctx: ToolContext) => Glance> = {
  volume: (ctx) => [fmtWater(ctx.waterL, ctx.prefs), say.volume],
  substrate: (ctx) => {
    const v = model.substrate.defaults(ctx);
    const { need, layers } = substrateFor(ctx, v);
    return [
      items.substrate.answer(need.bags),
      layers ? items.substrate.layered : say.substrate(bagSize(v, ctx.prefs)),
    ];
  },
  weight: (ctx) => [
    fmtWeight(weightFor(ctx, model.weight.defaults(ctx)).totalKg, ctx.prefs),
    say.weight,
  ],
  glass: (ctx) => {
    const { lengthCm, heightCm, safety } = model.glass.defaults(ctx);
    const { sheetMm } = glassPane(lengthCm, heightCm, safety);
    return sheetMm === null
      ? [items.glass.none, items.glass.noneFigure]
      : [`${sheetMm} mm`, say.glass];
  },
  "water-change": (ctx) => {
    const v = model.waterChange.defaults(ctx);
    return [
      fmtWater((v.litres * v.percent) / 100, ctx.prefs),
      items["water-change"].routinesNow[v.every],
    ];
  },
  "top-up": (ctx) => [
    fmtWater(evaporationLitres(ctx.design, ctx.kb ?? undefined) * 7, ctx.prefs),
    say["top-up"],
  ],
  hardness: (ctx) => {
    const { gh, kh } = model.hardness.defaults(ctx);
    return [fmt("gh", gh, ctx.prefs), say.hardness(fmt("kh", kh, ctx.prefs))];
  },
  ammonia: (ctx) => {
    const v = model.ammonia.defaults(ctx);
    return [percent(freeAmmonia(v.total, v.ph, v.temp).share), say.ammonia(phText(v.ph))];
  },
  salt: (ctx) => {
    const v = model.salt.defaults(ctx);
    const dose = saltDose(v.litres, v.use, v.nitrite).grams;
    return dose > 0 ? [grams(dose), say.salt] : say.saltNone;
  },
  cycling: (ctx) => {
    const v = model.cycling.defaults(ctx);
    const { amount } = cycleDose({
      waterL: v.litres,
      targetPpm: v.target,
      nowPpm: v.now,
      source: v.source,
      percent: v.percent,
    });
    return [v.source === "chloride" ? grams(amount) : millilitres(amount), say.cycling];
  },
  dosing: (ctx) => [fmtWater(ctx.waterL, ctx.prefs), say.dosing],
  light: (ctx) => {
    const v = model.light.defaults(ctx);
    const { hours } = lightPlan({ need: v.need, co2: v.co2, isNew: v.fresh, tankL: v.litres });
    return [items.light.hours(hours[0], hours[1]), say.light];
  },
  co2: (ctx) => {
    const v = model.co2.defaults(ctx);
    if (!v.injected) return say.co2None;
    if (v.kh === 0) return [items.co2.noKh.value, items.co2.noKh.figure];
    return [`${digits(co2From(v.ph, v.kh, v.temp))} ${copy.shared.ppm}`, say.co2];
  },
  fertiliser: (ctx) => {
    const v = model.fertiliser.defaults(ctx);
    const week = fertiliserWeek({
      waterL: v.litres,
      plan: v.plan,
      hardWater: v.hard,
      ironPercent: v.iron,
    });
    return [grams(week.potassiumNitrate), say.fertiliser];
  },
  feeding: ({ design, kb }) => {
    const { missing, missingFigure, emptyValue, emptyFigure } = items.feeding;
    if (!kb) return [missing, missingFigure];
    const food = dailyFood(design, kb).foodGPerDay;
    return food > 0 ? [grams(food), say.feeding] : [emptyValue, emptyFigure];
  },
  heater: (ctx) => {
    const v = model.heater.defaults(ctx);
    const { size, figure, none, noneFigure } = items.heater;
    const need = heaterSize({ ...v, targetC: v.water, roomC: v.room });
    return need ? [size(need.count, watts(need.eachW)), figure(need.count)] : [none, noneFigure];
  },
  filter: (ctx) => {
    const v = model.filter.defaults(ctx);
    return [flowRange(filterFlow(v.litres, v.need), ctx.prefs), say.filter];
  },
  electricity: (ctx) => {
    const v = model.electricity.defaults(ctx);
    const { usdPerMonth } = powerUse({
      lossWPerC: v.loss,
      waterC: v.water,
      roomC: v.room,
      filterW: v.filterW,
      lightW: v.lightW,
      lightHours: v.hours,
      otherW: v.otherW,
      usdPerKwh: v.price,
    });
    return [fmtMoney(usdPerMonth), say.electricity];
  },
  units: ({ grossL }) => [
    `${digits(grossL)} ${items.units.units.l}`,
    say.pair(`${tenths(grossL / L_PER_US_GAL)} ${items.units.units.usgal}`),
  ],
  temperature: ({ design }) => [
    `${tenths(design.water.tempC)} °C`,
    say.pair(`${tenths(cToF(design.water.tempC))} °F`),
  ],
};

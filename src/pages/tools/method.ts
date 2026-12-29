import { tools as copy } from "../../copy/tools";
import { mixWater, saltDose } from "../../domain/calculators";
import { evaporationLitres } from "../../domain/chemistry";
import { surfaceAreaCm2 } from "../../domain/geometry";
import { fmtLength, fmtTemp, fmtTempStep, fmtWater, L_PER_US_GAL } from "../../domain/units";
import type { ToolContext } from "./context";
import { grams, thin } from "./format";
import type { ToolId } from "./registry";

/** Depth of tank up to which lumens say something about light at the bottom, cm. */
const LUMENS_DEPTH = 45;
/** Water temperature at which the evaporation rates are quoted, C. */
const USUAL_TEMP = 25;

/** Drop in water level at the usual temperature, mm a day. A litre per square metre is a millimetre. */
function dropPerDay({ design: { tank }, kb }: ToolContext, lid: boolean): number {
  const water = { tempC: USUAL_TEMP };
  const litres = evaporationLitres({ tank: { ...tank, lid }, water }, kb ?? undefined);
  return litres / (surfaceAreaCm2(tank) / 1e4);
}

/** How a tool works its answer out, with every measurement in the reader's units. */
export function methodOf(id: ToolId, ctx: ToolContext): string {
  const { prefs } = ctx;
  const { items } = copy;
  /** A round amount of water to quote a dose for. */
  const litres = prefs.volume === "gal" ? 10 * L_PER_US_GAL : 100;
  switch (id) {
    case "top-up":
      return items[id].method(
        fmtTemp(USUAL_TEMP, prefs),
        thin(dropPerDay(ctx, false), prefs),
        thin(dropPerDay(ctx, true), prefs),
      );
    case "hardness": {
      const tap = { gh: 0, kh: 0 };
      const { mixG, sodaG } = mixWater({ litres, tap, target: { gh: 3, kh: 1 }, source: "mix" });
      return items[id].method(grams(mixG), grams(sodaG), fmtWater(litres, prefs));
    }
    case "salt":
      return items[id].method(grams(saltDose(litres, "nitrite", 1).grams), fmtWater(litres, prefs));
    case "light":
      return items[id].method(fmtLength(LUMENS_DEPTH, prefs));
    case "heater":
      return items[id].method(fmtTempStep(1, prefs));
    default:
      return items[id].method;
  }
}

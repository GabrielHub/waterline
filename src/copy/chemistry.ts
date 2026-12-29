/** The one test that ends a fishless start. The schedule and the compatibility check say the same. */
export const FILTER_READY =
  "With no animals in the tank, check that ammonia and nitrite both read zero a day after a 2 ppm dose of ammonia, two days running.";

/** The same for a filter that is starting with animals in the tank (article fish-in-cycling). */
export const FILTER_READY_WITH_ANIMALS =
  "The filter is ready when ammonia and nitrite have both read zero for two weeks.";

const ESTIMATED = { ph: "pH", gh: "hardness" } as const;

/** Which of the plan's values nobody has measured. Null when all of them were. */
export function estimatedValues(keys: readonly (keyof typeof ESTIMATED)[]): string | null {
  const names = keys.map((key) => ESTIMATED[key]).join(" and ");
  if (!keys.length) return null;
  return `The ${names} in your plan ${keys.length === 1 ? "is an estimate" : "are estimates"}.`;
}

/** Time between water changes that bring nitrate down in steps. */
export const howOften = (everyDays: number): string =>
  everyDays <= 1 ? "once a day" : `every ${everyDays === 2 ? "two" : "three"} days`;

/** Words for water forecasts: src/domain/chemistry.ts. */
export const CHEMISTRY_COPY = {
  events: {
    ammoniaPeak: (ppm: string, day: number) => `Ammonia peaks near ${ppm} ppm around day ${day}`,
    ammoniaClear: (day: number) =>
      `Ammonia should stay below 0.25 ppm, the first step on most test kits, from around day ${day}`,
    nitritePeak: (ppm: string, day: number) => `Nitrite peaks near ${ppm} ppm around day ${day}`,
    /** The first day of the forecast has the most, from a test or from the first dose. */
    ammoniaStart: (ppm: string) => `Ammonia is highest at the start, near ${ppm} ppm`,
    nitriteStart: (ppm: string) => `Nitrite is highest at the start, near ${ppm} ppm`,
    nitriteClear: (day: number) =>
      `Nitrite should stay below 0.25 ppm, the first step on most test kits, from around day ${day}`,
    cycled: (day: number) => `Your tank may be ready for animals around day ${day}`,
    /** When every animal in the plan needs an older tank. */
    cycledEarly: (day: number, first: number) =>
      `Your tank may finish cycling around day ${day}, but wait until around day ${first} to add animals`,
    caughtUp: (day: number) => `From around day ${day}, your tank can process your animals’ waste`,
    notCycled: (day: number) => `On day ${day}, your filter still needs time to build up bacteria`,
    stocked: (day: number) => `By day ${day}, your tank holds all the animals in your plan`,
    notStocked: (day: number, last: number) =>
      `This forecast ends on day ${day}, before your last animals arrive around day ${last}`,
    nitrateHigh: (ppm: string, day: number) => `Nitrate rises above ${ppm} ppm around day ${day}`,
    /** From a last test above the limit or close to it. */
    nitrateFalls: (ppm: string, day: number) =>
      `Nitrate should fall below ${ppm} ppm by around day ${day}`,
    nitrateStays: (ppm: string) => `Nitrate stays above ${ppm} ppm`,
    nitrateSettles: (low: string, high: string) =>
      Number(high) <= 1
        ? "Nitrate stays under 1 ppm"
        : low === high
          ? `Nitrate settles near ${low} ppm`
          : `Nitrate settles between ${low} and ${high} ppm`,
    clear: "Ammonia and nitrite should both stay below 0.25 ppm, which most test kits show as zero",
    hardnessLow: (day: number) => `Carbonate hardness (KH) falls below 1 dKH around day ${day}`,
    phFalls: (from: string, to: string, day: number) =>
      `pH falls from ${from} to ${to} by day ${day}`,
    /** The first morning under 5 mg/L, and the worst one when that comes later. */
    oxygenLow: (mg: string, day: number, worst: { mg: string; day: number } | null) =>
      `Oxygen drops to ${mg} mg/L before the light comes on around day ${day}${worst ? `, and to ${worst.mg} mg/L around day ${worst.day}` : ""}`,
    algae: (day: number) => `Algae may cover much of your tank around day ${day}`,
  },
  actions: {
    ammoniaCycling: "Do not add animals yet. This rise is normal as bacteria grow in your filter.",
    /** Shares of the tank, with the volume when the reader's units are known: "25% (40 L)". */
    ammoniaWithFish: (quarter: string, half: string) =>
      `Test every day. Change ${quarter} of the water when any ammonia shows, or ${half} from 0.5 ppm. Feed less and do not add more animals.`,
    /** Acidic water with a lot of ammonia: one large change would raise pH and turn the ammonia toxic. */
    ammoniaTrapped: (step: string) =>
      `Add a conditioner that binds ammonia before you change any water. Then change ${step} of the water at a time, several times a day. One large change can raise pH and turn the ammonia toxic.`,
    /** Alkaline water, where even a trace is toxic. */
    ammoniaHarmful: (half: string) =>
      `At this pH, even a little ammonia can harm animals. Test every day and change ${half} of the water when any ammonia shows. Feed less and do not add more animals.`,
    ammoniaFirst:
      "Treat the ammonia first. Raising pH or changing a lot of water at once can make it toxic.",
    nitriteCycling:
      "Do not add animals yet. The bacteria that break down nitrite need time to multiply.",
    nitriteWithFish: (quarter: string, half: string) =>
      `Test every day. Change ${quarter} of the water when any nitrite shows, or ${half} from 0.5 ppm. Feed less and add an air stone.`,
    cycled: (most: string) =>
      `Let a test decide. ${FILTER_READY} Then change ${most} of the water and add your first small group of animals.`,
    cycledEarly: (most: string) =>
      `Let a test decide. ${FILTER_READY} Your animals need an older tank, so keep adding ammonia until two days before they arrive. Change ${most} of the water the day before.`,
    notStocked:
      "It does not show what those animals do to the water. Choose a longer forecast if you can.",
    caughtUp:
      "Keep testing every day until ammonia and nitrite have both read zero for two weeks. Do not add more animals before then.",
    notCycled:
      "Check that carbonate hardness (KH) is at least 4 dKH and pH is 7 or higher. Add media from a healthy, mature filter. While the tank has no animals, you can also warm the water slightly.",
    notCaughtUp:
      "Keep testing and changing water. Add media from a healthy, mature filter. Keep the temperature within the range your animals need.",
    nitrateHigh: "Change more water each week, feed less, or add fast-growing plants.",
    hardnessLow:
      "Change water more often or add crushed coral. Low carbonate hardness can slow filter bacteria and cause sudden pH drops.",
    oxygenLow: "Add an air stone or point the filter outlet at the surface.",
    algae: "Reduce daily lighting by two hours or add fast-growing plants.",
  },
  whatIf: {
    same: "The water stays about the same.",
    ammoniaWorse: (ppm: string, days: number) =>
      days === 1
        ? `Ammonia rises to ${ppm} ppm and shows up on water tests for one day.`
        : `Ammonia rises to ${ppm} ppm and shows up on water tests for ${days} days.`,
    nitriteWorse: (ppm: string, days: number) =>
      days === 1
        ? `Nitrite rises to ${ppm} ppm and shows up on water tests for one day.`
        : `Nitrite rises to ${ppm} ppm and shows up on water tests for ${days} days.`,
    nitrateMore: (from: string, to: string) =>
      `The highest nitrate level between water changes rises from ${from} to ${to} ppm.`,
    nitrateLess: (from: string, to: string) =>
      `The highest nitrate level between water changes falls from ${from} to ${to} ppm.`,
    oxygenLess: (from: string, to: string) =>
      `The lowest daily oxygen level falls from ${from} to ${to} mg/L.`,
    oxygenMore: (from: string, to: string) =>
      `The lowest daily oxygen level rises from ${from} to ${to} mg/L.`,
    phLess: (from: string, to: string) => `pH falls from ${from} to ${to}.`,
    phMore: (from: string, to: string) => `pH rises from ${from} to ${to}.`,
    algaeMore: "Algae cover more of your tank.",
    algaeLess: "Algae cover less of your tank.",
  },
} as const;

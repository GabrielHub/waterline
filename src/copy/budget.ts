/** Words for the cost estimate: src/domain/budget.ts. */
export const BUDGET_COPY = {
  lines: {
    tank: (size: string) => `Tank (${size})`,
    kit: (size: string) => `Starter kit (${size})`,
    stand: "Stand",
    lid: "Glass lid",
    filter: "Filter",
    heater: (count: number, watts: number) =>
      count === 1 ? `Heater, ${watts} W` : `${count} heaters, ${watts} W each`,
    light: "Light",
    air: "Air pump",
    co2: "CO2 injection system",
    liquidCarbon: "Liquid carbon",
    substrate: (name: string, weight: string) => `${name} (${weight})`,
    cappedSoil: (soil: string, sand: string) => `Potting soil (${soil}) and quartz sand (${sand})`,
    substrateUnknown: "Substrate",
    /** `packs` of leaves and cones, which are no pieces. */
    hardscape: (pieces: number, packs: number) => {
      const loose = packs === 1 ? "1 pack" : `${packs} packs`;
      const solid = pieces === 1 ? "1 piece" : `${pieces} pieces`;
      if (!pieces) return `Leaves and cones (${loose})`;
      return packs ? `Rock, wood and leaves (${solid}, ${loose})` : `Rock and wood (${solid})`;
    },
    ornaments: (pieces: number) => (pieces === 1 ? "1 ornament" : `${pieces} ornaments`),
    /** The line in the costs. The shopping list names each of them in full. */
    tools: "Vacuum, net, thermometer, bucket and algae pad",
    plants: (count: number) => (count === 1 ? "1 plant" : `${count} plants`),
    firstFertiliser: "Liquid fertiliser",
    rootTabs: "Root tabs",
    testKit: "Water test kit",
    testHardness: "Hardness test (GH and KH)",
    ammonia: "Ammonia to start the filter",
    dropChecker: "CO2 drop checker",
    conditioner: "Water conditioner",
    electricity: "Electricity",
    food: "Dry food",
    consumables: "Filter media, water tests, conditioner",
    fertiliser: "Fertiliser",
    co2Refill: "CO2 refills",
    water: "Water",
  },
  details: {
    stand: (weight: string) =>
      `Your full tank weighs about ${weight} without its stand. That’s too heavy for ordinary furniture. Use a stand rated for that weight.`,
    electricity: (kwh: number, price: string) => `About ${kwh} kWh a month at ${price} per kWh.`,
    /** `often` arrives as "every week". */
    water: (p: { percent: number; each: string; often: string; month: string }) =>
      `Changing ${p.percent}% of the water (${p.each}) ${p.often} uses about ${p.month} a month.`,
    /** The first packs are part of the setup costs. */
    food: (grams: number) => `About ${grams} g a month, once the first packs are empty.`,
    fertiliser: "From the second bottle on.",
    kit: (withoutHeater: boolean) =>
      withoutHeater
        ? "Tank, hood, filter and light in one box. The heater is separate."
        : "Tank, hood, filter, heater and light in one box. Check the box, because some kits leave one of them out.",
    ammonia:
      "Ammonium chloride made for aquariums, or plain ammonia without soap or scent. It feeds the filter before any animals do.",
    estimate: "No matching product is listed, so the estimate uses typical shop prices.",
  },
  status: {
    fits: (total: string, limit: string) =>
      `The middle of the range is about ${total}, within your ${limit} setup budget.`,
    over: (total: string, limit: string, by: string) =>
      `The middle of the range is about ${total}, ${by} over your ${limit} setup budget.`,
    monthlyFits: (total: string, limit: string) =>
      `The middle of the range is about ${total}, within your ${limit} monthly budget.`,
    monthlyOver: (total: string, limit: string, by: string) =>
      `The middle of the range is about ${total}, ${by} over your ${limit} monthly budget.`,
    drivers: (names: string) => `The biggest costs are ${names}.`,
  },
  swaps: {
    /** `size` arrives as "a 20-gallon long tank". */
    kit: (size: string, resized: boolean) => ({
      title: "Buy a starter kit",
      why: `Tank, hood, filter and a basic light come in one box for less than they cost apart. ${
        resized
          ? `This one is ${size}, and your plan changes to that size.`
          : `This one is ${size}.`
      }`,
    }),
    framed: {
      title: "Choose a tank with a plastic frame",
      why: "A tank of the same size holds as much water and costs much less.",
    },
    filter: (from: string, to: string) => ({
      title: `Use ${to} instead of ${from}`,
      why: "It can handle the waste from your animals if you rinse it more often.",
    }),
    light: {
      title: "Use a basic LED light",
      why: "Your plants grow well in low light.",
    },
    lightNoPlants: {
      title: "Use a basic LED light",
      why: "Without plants, the light is only there so you can see your animals.",
    },
    noCo2: {
      title: "Leave out injected CO2",
      why: "Your plants can grow without it, but they’ll grow more slowly.",
    },
    noCo2NoPlants: {
      title: "Leave out injected CO2",
      why: "Your tank has no plants to use it.",
    },
    sand: {
      title: "Use pool filter sand with root tabs",
      why: "Every three months, push one fertiliser tablet into the sand beside each plant that feeds through its roots.",
    },
    sandOnly: {
      title: "Use pool filter sand",
      why: "It costs less, and its fine, even grains suit animals that sift the bottom.",
    },
    stand: {
      title: "Use a plain steel stand",
      why: "A steel frame made for your tank size costs less than a cabinet. Your equipment stays in view.",
    },
    fewerPlants: (count: number) => ({
      title: count === 1 ? "Start with 1 plant" : `Start with ${count} plants`,
      why: "They grow and spread. Add the rest when it suits you.",
    }),
    fewer: (animals: string, count: number) => ({
      title: `Start with ${count} of the ${animals}`,
      why: `Of the groups that can start smaller, this one costs the most. ${count} is still a full group. Add the rest later.`,
    }),
    lid: {
      title: "Add a lid",
      why: "An open tank loses heat as water evaporates. A lid slows evaporation, so the heater uses less power.",
    },
  },
  /** When no plan stays within the budget: choices that cost less. */
  ways: {
    kit: (size: string) => ({
      title: "Buy a starter kit",
      why: `It is ${size} with a hood, a filter and a basic light. The plan changes to animals and plants that suit it.`,
    }),
    takeKit: "Plan with a starter kit",
    stand: (weight: string) => ({
      title: "Use a stand you already have",
      why: `It has to carry at least ${weight}.`,
    }),
    tank: {
      title: "Use a tank you already have",
      why: "Fill it for a day first and check that it holds water.",
    },
    unheated: (temp: string) => ({
      title: "Choose animals that need no heater",
      why: `They live well in a room that stays at ${temp} or warmer.`,
    }),
  },
  filters: {
    sponge: "a sponge filter",
    hob: "a hang-on-back filter",
    internal: "an internal filter",
    canister: "a canister filter",
    matten: "a mat filter",
    sump: "a sump",
    none: "no filter",
  },
} as const;

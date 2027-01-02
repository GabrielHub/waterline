import { FILTER_READY, FILTER_READY_WITH_ANIMALS } from "./chemistry";

const CHLORAMINE =
  "Use a conditioner that treats chloramine and binds ammonia. In a bucket, measure the dose for the bucket. If you refill straight from the tap, follow the label, which often asks for a dose for your whole tank.";

/** Words for the maintenance plan and the order of adding animals: src/domain/schedule.ts. */
export const SCHEDULE_COPY = {
  every: {
    once: "Once",
    /** Not a routine: it ends with the next good test. */
    until: (toxins: string) => `Until ${toxins} ${/ and /.test(toxins) ? "read" : "reads"} 0`,
    days: (n: number) => {
      const names: Record<number, string> = {
        1: "Every day",
        2: "Every other day",
        3.5: "Twice a week",
        7: "Every week",
        14: "Every two weeks",
        30: "Every month",
        60: "Every two months",
        90: "Every three months",
        180: "Twice a year",
        365: "Every year",
      };
      return names[n] ?? `Every ${n} days`;
    },
  },

  tasks: {
    feed: {
      title: "Feed the animals",
      why: (grams: string) =>
        `Allow about ${grams} g of dry food a day for your whole tank. Uneaten food releases ammonia as it breaks down. Most healthy adult fish can skip one day a week. Do not skip days for fry, young fish or animals that need daily food.`,
    },
    /** While the filter is still starting up, or falls a little behind. */
    feedLightly: {
      title: "Feed lightly",
      why: (grams: string) =>
        `About ${grams} g of dry food a day is enough until ammonia and nitrite stay at 0. That’s half the usual amount. Remove anything not eaten in a few minutes. Uneaten food releases ammonia.`,
    },
    /** While the last test calls for a large water change. */
    feedStop: {
      title: "Do not feed the animals today",
      why: "Your last test showed too much ammonia or nitrite, and food adds more. Healthy adult fish cope easily with a day or two without food. Test again tomorrow before you feed them.",
    },
    /** The answer to the last test. It comes before everything else. */
    urgentChange: {
      title: (percent: number, volume: string) =>
        `Change ${percent}% of the water today (${volume})`,
      why: (reading: string) =>
        `Your last test read ${reading}. Use a conditioner that binds ammonia, then test again tomorrow.`,
      /** Acidic water with much ammonia in it: one large change would turn the ammonia toxic. */
      trapped: "Bind the ammonia before you change any water",
      trappedWhy: (reading: string, step: string) =>
        `Your last test read ${reading}, and your water is acidic. Add a conditioner that binds ammonia. Then change ${step} of the water at a time, several times today. Test again tomorrow.`,
    },
    check: {
      title: "Check the animals, filter and temperature",
      why: "Count your animals, check that the filter is running and read the thermometer. It’s easier to deal with problems if you spot them early.",
    },
    /** The same while the filter starts and nobody has said that animals are in the tank. */
    checkEmpty: {
      title: "Check the filter and temperature",
      why: "Check that the filter is running and read the thermometer. If animals are already in your tank, count them too.",
    },
    coCheck: {
      title: "Read the drop checker",
      why: "Green means there’s enough carbon dioxide (CO2). Yellow means there’s too much, so turn it down now. The colour is one to three hours late, so watch your animals first. If they gasp at the surface, turn the CO2 off and add air at once.",
    },
    liquidCarbon: {
      title: "Add liquid carbon",
      why: "It is made for small, regular doses, not one large weekly dose. Never add more than the label says. Too much harms fish, shrimp and some plants, such as vallisneria.",
    },
    soilTest: {
      title: "Test ammonia and nitrite while the soil settles",
      why: "Fresh soil can release ammonia and use up oxygen. Keep the surface moving. Leave animals out and skip bottled ammonia for at least two weeks. Wait for new leaves and repeated zero readings before testing how fast the tank clears ammonia.",
    },
    soilProof: {
      title: "Check plant growth, ammonia and nitrite",
      why: `Wait for new growth and repeated zero readings. Plants and filter bacteria can both remove ammonia. ${FILTER_READY} Never add ammonia with animals present.`,
    },
    soilChange: (volume: string) =>
      `Replace ${volume} with treated water. Pour slowly over a saucer to keep the sand cap intact. Test again if soil escapes.`,
    cycleTest: {
      title: "Test for ammonia and nitrite",
      why: `Test a day after adding ammonia. Once that dose is gone by then, add the next and test every day. ${FILTER_READY} Once a week, test pH and carbonate hardness (KH) too. If pH is below 7 or KH below 3 dKH, change 25% of the water or add sodium bicarbonate.`,
    },
    /** The same job once animals are in the water. */
    cycleTestWithAnimals: {
      title: "Test for ammonia and nitrite",
      why: `If either shows at all, change 25% of the water the same day. From 0.5 ppm, change 50%. Do not add anything that raises pH, because it makes ammonia more toxic. ${FILTER_READY_WITH_ANIMALS}`,
    },
    cycleDose: {
      title: "Add ammonia, only if the tank has no animals",
      why: "Never add ammonia to a tank with animals. When ammonia is below 0.5 ppm, raise it to 2 ppm to feed the bacteria in your filter. Wait if nitrite is above 2 ppm.",
    },
    waterChange: {
      title: (percent: number) => `Change ${percent}% of the water`,
      why: (volume: string, nitrate: number) =>
        `That’s ${volume} for your tank. Water changes help keep nitrate below ${nitrate} ppm and replace lost minerals.`,
      highTap: (volume: string, tap: number, nitrate: number) =>
        `That’s ${volume} for your tank. Your tap water already contains ${tap} ppm of nitrate, so water changes alone may not keep your tank below ${nitrate} ppm. Mix in water filtered by reverse osmosis (RO), or add fast-growing plants.`,
      chlorine: "Treat the new water with conditioner first.",
      chloramine: `Your tap water contains chloramine. ${CHLORAMINE}`,
      unknown: `Your tap water may contain chloramine. ${CHLORAMINE}`,
      shrimp: "Refill slowly. Shrimp are sensitive to sudden changes.",
    },
    vacuum: {
      capTitle: "Skim loose waste above the sand",
      cap: "Hold the tube above the sand. Leave the soil and roots undisturbed. Cover any exposed soil with a little rinsed sand.",
      title: "Vacuum the substrate",
      sand: "Hold the tube slightly above the sand. Waste settles on the surface.",
      gravel: "Push the tube into the gravel. Waste collects between the stones.",
      soil: "Skim only the bare patches. Digging into the soil stirs up material trapped in it.",
      bareTitle: "Vacuum the bottom",
      bare: "Hold the tube just above the glass. Waste lies loose on a bare bottom.",
    },
    glass: {
      title: "Wipe the glass",
      why: "After a week, you can wipe algae off. After a month, you’ll need to scrape the glass.",
    },
    test: {
      title: "Test nitrate, pH and hardness",
      why: "Your results show whether you’re changing enough water.",
      soft: "Your carbonate hardness (KH) is low, so pH can drop suddenly. Watch KH closely.",
    },
    topUp: {
      title: "Replace evaporated water",
      why: (volume: string) => `Your open tank loses about ${volume} a week to evaporation.`,
      shrimp:
        "Use distilled water or water filtered by reverse osmosis (RO). Minerals stay in your tank when water evaporates.",
    },
    growth: {
      title: "Check for new leaves and roots",
      why: "Growing plants take up waste. Thin floating plants to let light through and remove dying leaves. If growth stalls, test the water and check the light before adding fertiliser.",
    },
    fertilise: {
      title: "Add fertiliser",
      why: "Your plants need potassium and iron as well as nutrients from fish waste. Pale new leaves can be the first sign of a shortage.",
    },
    trim: {
      title: "Trim the plants",
      why: "Cut back fast-growing plants before they shade the plants below. Replant the tops.",
    },
    filter: {
      title: "Rinse the filter media",
      why: "Squeeze the filter material in a bucket of water from your tank. Tap water can kill the bacteria that break down waste.",
      full: "With this many animals in your tank, the filter clogs sooner.",
    },
    equipment: {
      title: "Check the heater, hoses and cables",
      why: "Compare the thermometer reading with the heater setting. Look for drips and crusts of salt.",
    },
    /** The same for a tank without a heater. */
    equipmentNoHeater: {
      title: "Check the hoses and cables",
      why: "Look for drips, crusts of salt and worn cables.",
    },
    co2Bottle: {
      title: "Check CO2 and refresh the drop checker",
      why: "Check how much CO2 is left in the bottle. Running out halfway through the month often leads to algae growth.",
    },
    rootTabs: {
      title: "Push new root tabs into the substrate",
      why: (plants: string) =>
        `Your substrate holds no nutrients. Root tabs supply nutrients to ${plants} through their roots.`,
    },
    minerals: {
      title: "Test water hardness for your shrimp",
      why: "Keep general hardness (GH) steady. Shrimp need enough calcium to moult properly.",
    },
    soil: {
      title: "Plan to refresh the soil",
      why: (months: number) =>
        `This soil keeps your water soft for about ${months} months. After that, pH and hardness depend on your tap water.`,
    },
  },

  /** How far the filter is, next to the stage of the tank: src/domain/stage.ts. */
  stage: {
    planned: "When you fill your tank, choose Starting up to see when jobs are due.",
    growing: "Your tank holds water. Your filter needs 4 to 8 weeks before animals can move in.",
    /** The same once the first animals are in. Nothing else tells when this stage is over. */
    settling:
      "Your first animals are in. Choose Running when all of them are, and ammonia and nitrite have read 0 for two weeks.",
    young: "Animals live in your tank. Your filter may still need time, so test every week.",
    mature: "Your filter is mature and animals live in your tank.",
    unknown: "Animals live in your tank.",
    /** Asked when a tank holds water and nobody has said since when. */
    ask: "When did you fill it?",
    today: "Today",
    pick: "Choose a date",
    unsure: "Not sure",
  },

  setup: {
    dirted: {
      title: "Cap the soil and plant densely",
      why: "Moisten plain, low-fertility potting soil. Cover it with rinsed sand and plant plenty of rooted plants and fast growers. Fill slowly with treated water and leave some surface open for air exchange.",
    },
    growth: "Wait for healthy new growth and repeated zero readings for both ammonia and nitrite.",
    fill: {
      title: "Set up and fill your tank",
      why: "Cover the bottom of your tank with substrate, then arrange the rocks and wood. Treat the water with conditioner. Planting is easier when your tank is a third full. Then finish filling it.",
    },
    run: {
      title: "Start the filter and heater",
      why: "Let both run for a day. Check the water temperature before you continue.",
    },
    /** The same for a tank that has only one of them. */
    runFilter: {
      title: "Start the filter",
      why: "Let it run for a day and check for leaks before you continue.",
    },
    runHeater: {
      title: "Start the heater",
      why: "Let it run for a day. Check the water temperature before you continue.",
    },
    seed: {
      title: "Raise ammonia to 2 ppm, only if the tank has no animals",
      why: "Ammonia feeds the bacteria that break down waste. It poisons animals, so never add it once they are in the tank. Used filter material from a healthy tank can cut the wait to one or two weeks.",
    },
    light: {
      title: "Set the light to six hours daily",
      why: "Keep this setting for the first month. New plants can’t use the extra light yet, but algae can.",
    },
    flush: {
      title: (percent: number) => `Change ${percent}% of the water once the filter is ready`,
      why: (volume: string) =>
        `${FILTER_READY} Then change about ${volume}, treated and at the same temperature. This removes nitrate that built up while the bacteria were growing.`,
    },
    /** For a tank whose first animals need an older one, so that ammonia goes in for months. */
    lateFlush: {
      title: (percent: number) =>
        `Change ${percent}% of the water the day before your first animals`,
      why: (volume: string) =>
        `Nitrate builds up while you add ammonia. Change about ${volume}, treated and at the same temperature. Then stop adding ammonia.`,
    },
    addAnimals: {
      title: (animals: string) => `Add ${animals} if ammonia and nitrite both read 0`,
      /** How they move in. The guides have the steps. */
      arrive: {
        first:
          "Float the closed bag for 15 to 30 minutes. Then add a little tank water to it every five minutes before you move them.",
        joining:
          "If you can, keep them in a separate tank for 30 days first, because new animals can carry illness without showing it. Then float the closed bag and add tank water slowly.",
      },
    },
  },

  stages: {
    hardy: "These animals are hardy, so they can go in first. Test every day for the first week.",
    sensitive:
      "These animals are sensitive to poor water. Test every day for the first two weeks and change water as soon as ammonia or nitrite shows.",
    next: "Allow two weeks for your filter to adjust to the extra waste from the last group.",
    /** The next four belong to animals that wait about two months after the filter is ready. */
    grazers:
      "These fish graze on a thin film of algae on glass, stones and wood. Give it about two months to grow after the filter is ready.",
    shrimp:
      "Shrimp mainly eat a thin film of algae and microbes. Give it about two months to grow after the filter is ready.",
    oldTank:
      "These animals do badly in a new tank. Give yours about two months to settle after the filter is ready.",
    withSnails:
      "The others do badly in a new tank, and snails alone can’t feed your filter until then. Add them together about two months after it is ready.",
    /** Follows one of those when no other animals live in the tank yet. */
    keepFeeding:
      "Until then, keep adding ammonia to the empty tank so the bacteria in your filter survive.",
    delicate: "Add sensitive animals later, once conditions in your tank have settled.",
    boss: "Add territorial animals last so they’re less likely to claim your whole tank.",
  },

  summary: {
    fits: (minutes: number, goal: number) =>
      `About ${minutes} minutes a week. You set a ${goal}-minute limit.`,
    over: (minutes: number, goal: number, task: string) =>
      `About ${minutes} minutes a week, over your ${goal}-minute limit. You’ll need the most time to ${task}.`,
  },
} as const;

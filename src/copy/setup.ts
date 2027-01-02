import { howOften } from "./chemistry";
import { mixCopy } from "./compatibility";
import { names } from "./names";

const grouped = (n: number): string => n.toLocaleString("en-US");
const uncapitalised = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const kinds = (n: number): string => (n === 1 ? "1 species" : `${grouped(n)} species`);

/** Words of the questionnaire at /setup, its suggestions and its check-up report. */
export const setupCopy = {
  nav: {
    progress: "Progress",
    step: (n: number, total: number) => `Question ${n} of ${total}`,
    next: "Continue",
    skip: "Skip",
    back: "Go back",
    finishNew: "See suggestions",
    finishExisting: "See your check-up",
    answers: "Review answers",
    change: (question: string, answer: string) => `Change ${question} (${answer})`,
    /** After an answer in the list that nobody gave. */
    assumed: (answer: string) => `${answer} (assumed)`,
    /** Beside the button. `assumed` is worded as in the list of answers. */
    plan: {
      skipped: (assumed: string) => `If you skip this, the plan assumes ${uncapitalised(assumed)}.`,
      marked: "The plan uses the marked answers unless you change them.",
    },
    checkup: {
      skipped: (assumed: string) =>
        `If you skip this, the check-up assumes ${uncapitalised(assumed)}.`,
      marked: "The check-up uses the marked answers unless you change them.",
    },
    more: (first: string, n: number) => (n === 0 ? first : `${first} and ${n} more`),
    jumpNew: "See suggestions now",
    jumpExisting: "See your check-up now",
    restart: "Start again",
    restartTitle: "Start again?",
    restartBody: "This clears your answers. Your saved tanks stay as they are.",
    restartConfirm: "Clear answers",
    restartCancel: "Keep answers",
    resumeTitle: "Continue your last setup?",
    resumeBody:
      "You have answers from a setup that you did not finish. To start again, clear them. Your saved tanks stay as they are.",
    loading: "Loading the library",
    loadFailed: "The library did not load",
    loadFailedBody: "Your answers are unchanged. Check your connection and try again.",
  },

  aside: {
    tank: (size: string, volume: string, weight: string) =>
      `${size}, ${volume}. Your full tank weighs about ${weight} without its stand.`,
    space: (size: string, volume: string) =>
      `The largest tank for this space measures ${size} (${volume}). Suggested tanks may be smaller.`,
    /** After the number of species that suit it, which is set larger. */
    suitsRest: (count: number, total: number) =>
      `of ${grouped(total)} species ${count === 1 ? "suits" : "suit"} your tank so far.`,
    none: "No species in the library matches your answers. Review your tank size, water and temperature.",
    examples: (names: string) => `The drawing shows ${names} as an example.`,
    level: "Stocking level",
  },

  start: {
    title: "What would you like to do?",
    short: "Tank",
    planning: "Plan a new tank",
    planningHint: (questions: number) =>
      `Answer up to ${questions} short questions to see complete plans for your tank.`,
    existing: "Check a tank you have",
    existingHint: (questions: number) =>
      `Answer up to ${questions} short questions to see what needs attention first.`,
    planningAnswer: "New tank",
    existingAnswer: "Existing tank",
  },

  size: {
    title: "What size tank are you planning?",
    titleExisting: "How big is your tank?",
    intro:
      "Larger tanks are easier to care for because water conditions change more slowly. They also cost more and weigh more.",
    introExisting: "Choose the closest size or enter the inside measurements of your tank.",
    short: "Size",
    answerSpace: (size: string) => `Space for ${size}`,
    needed: "Choose a size or enter your tank’s measurements to continue.",
    mode: "Tank size options",
    preset: "Common",
    custom: "Exact size",
    space: "My space",
    presets: "Common sizes",
    dims: (l: string, w: string, h: string) => `${l} x ${w} x ${h}`,
    kinds,
    kindsMean:
      "All sizes are drawn to one scale. The number of species says how many have enough room.",
    length: "Length",
    width: "Front to back",
    height: "Height",
    spaceHint: (gap: string) =>
      `Allow about ${gap} behind the tank for hoses and room above to reach in. Enter the space left for your tank.`,
    lid: "Tank has a lid",
    lidHint: "Without a lid, some fish can jump out and some snails can climb out.",
  },

  place: {
    title: "Where will your tank go?",
    titleExisting: "Where is your tank?",
    short: "Location",
    room: "Room",
    rooms: {
      living: "Living room",
      bedroom: "Bedroom",
      office: "Office",
      kids: "Child’s room",
      other: "Somewhere else",
    },
    support: "What will support your tank?",
    supports: {
      floor: "Stand on a solid floor",
      upstairs: "Stand upstairs or on floorboards",
      furniture: "A shelf, desk or cupboard",
      unsure: "Not sure yet",
    },
    furnitureLimit: "Weight limit",
    furnitureHint: (weight: string) =>
      `Check the manufacturer’s weight limit. If you leave this blank, the plan uses ${weight}.`,
    daylight: "Daylight",
    daylights: { none: "Low", indirect: "Bright, indirect", direct: "Direct sun" },
    daylightHint: {
      none: "The tank lamp provides the light, so algae are easier to control.",
      indirect: "You can see the tank clearly without direct sun warming the water.",
      direct:
        "Direct sun warms the water and encourages algae. The plan shortens the lamp’s daily running time.",
    },
    heavy: (weight: string) =>
      `Your full tank will weigh about ${weight} without its stand. Place it against a load-bearing wall, across the floor joists. Upstairs, ask a qualified professional to check the floor first.`,
    tooHeavy: (weight: string, limit: string) =>
      `Your tank would weigh about ${weight} when full. That exceeds the furniture weight limit of ${limit} used here. Use a tank stand or choose a smaller tank.`,
    kept: (limit: string) => `Suggested tanks weigh less than ${limit} when full.`,
  },

  water: {
    title: "How hard is your tap water?",
    short: "Tap water",
    intro: "Choosing animals that suit your tap water is easier than changing its hardness.",
    legend: "Hardness",
    soft: "Soft",
    softHint: "Your kettle stays free of scale and soap lathers straight away.",
    medium: "Medium hard",
    mediumHint: "A thin layer of scale forms in your kettle after a few weeks.",
    hard: "Hard",
    hardHint: "White scale builds up in your kettle and around your taps.",
    measured: "Water test results",
    measuredHint: "Enter readings from test strips, a test kit or your water supplier’s report.",
    unsure: "Not sure",
    unsureHint: (values: string) => `The plan assumes medium hard water, about ${values}.`,
    ph: "pH",
    gh: "General hardness (GH)",
    kh: "Carbonate hardness (KH)",
    nitrate: "Nitrate",
    ppm: "ppm",
    partial: "For missing readings, the plan assumes medium hard water.",
    how: "How to check your water",
    howSteps: {
      report:
        "Look up your address on your water supplier’s website. Check the annual report for hardness, pH, nitrate and how the water is disinfected.",
      strip:
        "Choose test strips that cover pH, general hardness (GH), carbonate hardness (KH) and nitrate. Dip one in a glass of tap water and read it at the time given on the pack.",
      convert:
        "If hardness is given in mg/L or ppm as calcium carbonate (CaCO3), divide it by 17.9 to get degrees.",
    },
    treatment: "How is your water disinfected?",
    treatments: {
      chlorine: "Chlorine",
      chloramine: "Chloramine",
      none: "No disinfectant",
      unknown: "Not sure",
    },
    treatmentHint: {
      chlorine:
        "Use a conditioner that treats chlorine. Follow the dose and waiting time on the label.",
      chloramine: "Check the label. Use a conditioner that treats chloramine and binds ammonia.",
      none: "Have your water tested once for metals. Private wells often supply untreated water.",
      unknown: "Choose a conditioner that treats both chlorine and chloramine.",
    },
    answer: { soft: "Soft", medium: "Medium hard", hard: "Hard", measured: "Water test results" },
  },

  temperature: {
    title: "How warm should the water be?",
    titleExisting: "How warm is the water?",
    short: "Temperature",
    intro: "Water temperature matters most when choosing animals that can live together.",
    legend: "Temperature",
    options: {
      unheated: "No heater",
      cool: "Cool",
      tropical: "Tropical",
      warm: "Warm",
      any: "Not sure",
    },
    hints: {
      unheated: (low: string) =>
        `The water follows room temperature. Choose this only if the room never drops below ${low}.`,
      cool: (range: string) => `${range}. Little or no heating in most homes.`,
      tropical: (range: string) => `${range}. Suits most aquarium fish.`,
      warm: (range: string) =>
        `${range}. Heating uses more electricity and warmer water holds less oxygen.`,
      any: "The plan matches the temperature to the animals. Most plans use tropical temperatures.",
    },
    animals: kinds,
    now: "Water temperature",
    nowHint: "Use a thermometer in your tank. The heater dial is often a degree or two off.",
    heater: "Tank has a heater",
  },

  substrate: {
    title: "What will cover the bottom of your tank?",
    titleExisting: "What covers the bottom of your tank?",
    short: "Substrate",
    intro:
      "Substrate is the material on the bottom of your tank. Some types change the water for months. Others only anchor plants.",
    options: {
      soil: "Soil for planted tanks",
      walstad: "Walstad method",
      sand: "Sand",
      gravel: "Gravel",
      coral: "Coral sand",
      bare: "Bare glass",
      any: "Not sure",
    },
    answerAny: "No preference",
    walstad:
      "Potting soil under sand. Plant densely from day one, without added CO2. Avoid fish that dig.",
    walstadExisting:
      "Potting soil under a thin cap of sand. Check for exposed soil after digging or replanting.",
    guide: "Read the Walstad guide",
    anyHint: "The plan uses soil for dense planting and sand for most other tanks.",
    anyHintExisting: "The check-up assumes plain sand, which leaves the water unchanged.",
    bareHint:
      "Easy to clean. Bottom-dwelling fish have nothing to dig in, and rooted plants need pots.",
    water: {
      lowers: "Softens the water and lowers pH",
      lowersPh: "Lowers pH a little",
      raises: "Raises hardness and pH",
      neutral: "Leaves the water unchanged",
      months: (n: number) => ` for about ${n} months`,
    },
    fish: {
      yes: "Soft enough for fish that dig and sift.",
      caution: "Too coarse for some fish that sift the bottom.",
      no: "Too sharp for fish that live on the bottom.",
    },
    plants: { rich: "Feeds rooted plants.", poor: "Rooted plants need fertiliser tablets." },
    find: "Find your substrate",
    findPlaceholder: "Name or brand, for example Stratum",
    findHint: "Optional. Choose a specific product for a more precise check.",
  },

  plants: {
    walstad: {
      title: "How much light for your plants?",
      intro:
        "The Walstad method starts with dense planting. Roots feed in the soil and fast growers take up ammonium from the water.",
      low: "Choose plants that grow well in shade. Watch for new shoots before adding animals.",
      medium:
        "More choice of fast growers. Thin floating plants so light reaches the leaves below.",
    },
    title: "How many plants would you like?",
    short: "Plants",
    intro:
      "Live plants take up waste and give animals places to hide. Brighter light means more plant care.",
    amount: "Plants",
    levels: names.plantLevels,
    effort: "Lighting and care",
    efforts: { low: "Low light", medium: "Medium light", high: "Bright light with carbon dioxide" },
    effortHint: {
      low: "Hardy, slow-growing plants. Trim once a month.",
      medium: "More choice, including some red plants. Trim every two weeks.",
      high: "A carpet of plants and deep red leaves. Trim weekly, add fertiliser and refill the gas cylinder.",
    },
    answer: (amount: string, light: string) => `${amount}, ${light.toLowerCase()}`,
  },

  planted: {
    title: "Which plants are in your tank?",
    short: "Plants",
    intro: "Add the plants you recognise. You can leave the others out.",
    amount: "Plant cover",
    levels: names.plantLevels,
    add: "Add a plant",
    placeholder: "For example, Java fern",
    what: (name: string) => `pots of ${name}`,
    light: "Lighting",
    lights: { low: "Low", medium: "Medium", high: "Bright" },
    co2: "Added carbon dioxide (CO2)",
    unnamed: "The drawing shows common plants until you name yours.",
  },

  filter: {
    title: "Which filter would you prefer?",
    titleExisting: "Which filter does your tank use?",
    short: "Filter",
    intro:
      "Each type can keep the water safe. Compare noise, appearance and prices for your tank size.",
    legend: "Filter",
    options: {
      any: "No preference",
      sponge: "Sponge",
      hob: "Hang-on-back",
      internal: "Internal",
      canister: "Canister",
      matten: "Mat",
      sump: "Sump",
      none: "No filter",
    },
    hints: {
      any: "The plan matches the filter to your tank size, animals and budget.",
      sponge:
        "Inexpensive, gentle and safe for shrimp. You’ll hear the pump hum and the water bubble.",
      hob: "Hangs on the rim and is easy to clean. You’ll hear a gentle trickle.",
      internal: "Sits underwater in a corner and takes up some swimming space.",
      canister:
        "The quietest and most powerful type. It fits inside the stand but takes the most work to clean.",
      matten: "A wall of foam at one end of the tank. Gentle flow and little upkeep.",
      sump: "A second tank in the stand. Holds the most water and filter material.",
      none: "Your tank relies on plants and water changes alone to keep the water safe.",
    },
    flow: "Current",
    flows: { any: "Any", gentle: "Gentle", medium: "Medium", strong: "Strong" },
    flowHint: {
      any: "The plan matches the current to your animals.",
      gentle: "Plants barely move. Suits fish with long fins and floating plants.",
      medium: "Plants sway. Suits most animals.",
      strong: "Plants lean over. For fish from fast rivers.",
    },
    air: "Tank has an air stone",
    answerFlow: (flow: string) => `${flow} current`,
  },

  fish: {
    title: "What would you like to see in your tank?",
    short: "Fish",
    intro: "Pick as many as you like.",
    legend: "Kinds of fish",
    looks: {
      colourful: "Bright colours",
      natural: "Subtle, natural colours",
      centrepiece: "One fish with character",
      shoal: "A large shoal swimming together",
      tiny: "Very small animals",
      large: "Larger fish",
      unusual: "Something unusual",
    },
    such: (name: string, size: string) => `For example, the ${name} grows to ${size} long.`,
    /** Instead of an example, for instance for larger fish in a small tank. */
    noneSuit: "None suit your tank so far.",
  },

  activity: {
    title: "How active should your fish be?",
    short: "Activity",
    intro:
      "Think about how your fish swim for most of the day. Slow and fast swimmers rarely do well together.",
    legend: "Activity",
    levels: ["Calm", "Slow", "Steady", "Busy", "Lively"],
    hints: [
      "Stays in one spot and watches you.",
      "Drifts from plant to plant.",
      "Cruises up and down all day.",
      "Turns quickly and often gives chase.",
      "Swims constantly. Needs a long tank.",
    ],
    such: (names: string) => `Examples include ${names}.`,
    pause: "Pause swimming",
    play: "Resume swimming",
  },

  animals: {
    title: "Any animals to include or avoid?",
    short: "Favourites",
    intro: "As you add favourites, the plan checks your tank size, water and temperature.",
    favourite: "Animals to include",
    favouritePlaceholder: "For example, angelfish",
    avoid: "Animals to avoid",
    avoidPlaceholder: "For example, tiger barb",
    alsoLegend: "Other animals to include",
    shrimp: "Shrimp",
    shrimpHint: "The plan leaves out fish that eat shrimp.",
    snails: "Snails",
    snailsHint: "Help clear algae from the glass.",
    remove: (name: string) => `Remove ${name}`,
    fits: "Suits your tank so far",
    needsVolume: (need: string) => `Needs at least ${need}`,
    needsLength: (need: string) => `Needs a tank at least ${need} long`,
    needsTemp: (range: string) => `Needs water at ${range}`,
    needsWater: (range: string) => `Needs ${range}`,
    answerNone: "No preference",
    answerAvoid: (names: string) => `No ${names}`,
  },

  stock: {
    title: "Which animals live in your tank?",
    short: "Animals",
    intro: "Add each species and enter how many you have.",
    add: "Add an animal",
    placeholder: "For example, guppy",
    remove: (name: string) => `Remove ${name}`,
    adult: (size: string) => `${size} fully grown`,
    answerNone: "No animals",
    answer: (sorts: number, total: number) =>
      sorts === 1 ? `${total} of one species` : `${total} across ${sorts} species`,
  },

  tests: {
    title: "How long has your tank been running?",
    short: "Tank age and tests",
    intro:
      "A new filter takes four to eight weeks to build up bacteria that break down waste. Water tests show when it’s ready for animals.",
    age: "Time since setup",
    ages: {
      weeks: "Under 6 weeks",
      months: "Up to 6 months",
      year: "Up to 2 years",
      years: "Over 2 years",
      unsure: "Not sure",
    },
    ageHint: "The check-up assumes that your tank is already established.",
    readings: "Latest water test results",
    readingsHint: "Enter the readings you have. Leave the rest blank.",
    ammonia: "Ammonia",
    nitrite: "Nitrite",
    nitrate: "Nitrate",
    ph: "pH",
    gh: "General hardness (GH)",
    kh: "Carbonate hardness (KH)",
    ppm: "ppm",
    answer: (n: number) =>
      n === 0 ? "No test results" : n === 1 ? "1 test result" : `${n} test results`,
  },

  you: {
    title: "How much time do you have for tank care?",
    short: "Time and experience",
    experience: "Experience",
    levels: {
      new: "First tank",
      some: "Some experience keeping fish",
      seasoned: "Experienced at keeping fish",
    },
    levelHint: {
      new: "Only hardy animals and simple equipment.",
      some: "More choice, including some animals that need extra care.",
      seasoned: "All animals that suit your tank.",
    },
    minutes: "Time per week",
    /** After the minutes, which are set larger. */
    perWeek: "a week",
    minutesValue: (n: number) => (n >= 120 ? `${n / 60} hours` : `${n} minutes`),
    estimate: (n: number) =>
      `Allow about ${n} minutes a week for the tank shown, plus feeding time.`,
    levelShort: { new: "First tank", some: "Some experience", seasoned: "Experienced" },
    answer: (level: string, minutes: string) => `${level}, ${minutes}`,
  },

  budget: {
    title: "How much would you like to spend?",
    short: "Budget",
    /** A warning in place of the hint, as soon as the amount is below the cheapest plan. */
    startsAt: (least: string) => `Plans for this tank start at about ${least}.`,
    startsAtSpace: (least: string) => `Plans for this space start at about ${least}.`,
    owned: "What do you already have?",
    parts: { tank: "Tank", stand: "Stand" },
    setup: "Setup budget",
    setupExisting: "For improvements",
    setupHint: "Include the tank, stand, equipment, plants and animals.",
    monthly: "Monthly budget",
    monthlyHint: "Electricity, food, filter material, fertiliser and water tests.",
    estimate: (setup: string, monthly: string) =>
      `A tank like this costs about ${setup} to set up and ${monthly} a month to run.`,
    estimateSpace: (setup: string, monthly: string) =>
      `A good first size for this space costs about ${setup} to set up and ${monthly} a month to run. More money allows a larger tank.`,
    estimateExisting: (monthly: string) => `Your tank costs about ${monthly} a month to run.`,
    range: (low: string, high: string) => `${low} to ${high}`,
    answer: (setup: string, monthly: string) => `${setup} to set up and ${monthly} a month`,
    answerNone: "No budget limit",
    answerMonthly: (monthly: string) => `${monthly} a month`,
    answerOwned: (parts: string) => `With your own ${parts}`,
  },

  look: {
    title: "How would you like your tank to look?",
    titleExisting: "What does your tank look like?",
    short: "Style",
    intro: "These choices set up your 3D view. You can rearrange or change anything later.",
    style: "Layout",
    styles: {
      nature: "Nature",
      iwagumi: "Iwagumi",
      dutch: "Dutch",
      jungle: "Jungle",
      biotope: "Biotope",
      classical: "Classical",
      bare: "Open",
    },
    styleHint: {
      nature: "One root, a few stones and open water between the plants.",
      iwagumi: "An odd number of stones above a low carpet of plants. Simple and precise.",
      dutch: "Rows of stem plants in contrasting colours. No rock or wood.",
      jungle: "Tall plants grow thickly, with roots showing through.",
      biotope: "Branches and fallen leaves, like a stream bed.",
      classical: "Balanced and formal, with matching groups on both sides.",
      bare: "Little decoration and plenty of room to swim.",
    },
    stone: "Stone",
    stones: {
      none: "None",
      river: "Rounded river stone",
      seiryu: "Grey, white-veined stone like Seiryu",
      dragon: "Dragon stone",
      lava: "Lava rock",
      slate: "Slate",
      sandstone: "Sandstone",
      limestone: "Limestone or holey rock",
    },
    wood: "Wood",
    woods: {
      none: "None",
      "spider-wood": "Light, branching wood",
      "malaysian-driftwood": "Dark, heavy driftwood",
    },
    room: "Stand finish",
    rooms: {
      any: "Match the room",
      mahogany: "Antique mahogany and brass",
      walnut: "Walnut and brass",
      oak: "Pale oak",
      marble: "White marble",
      noir: "Black marble and brass",
      pine: "Old pine with steel frame",
    },
    place: "Room",
    answerOther: "Tank details",
  },

  result: {
    working: "Planning your tank",
    title: (n: number) =>
      n === 1
        ? "One plan for your tank"
        : n === 2
          ? "Two plans for your tank"
          : "Three plans for your tank",
    /** The two titles when no plan stays within the budget. */
    overTank: (limit: string) => `No plan for this tank fits ${limit}`,
    overSpace: (limit: string) => `No plan for this space fits ${limit}`,
    /** Over the plans that cost more. */
    closest: (n: number) =>
      n === 1 ? "The plan that comes closest" : "The plans that come closest",
    /** What the plans have in common. `setup` is null where each plan names its own price. */
    costs: (p: { many: boolean; setup: string | null; monthly: string; minutes: string }) =>
      p.setup
        ? `${p.many ? "Each" : "It"} costs about ${p.setup} to set up and ${p.monthly} a month, and takes about ${p.minutes} minutes a week.`
        : `${p.many ? "Each" : "It"} costs about ${p.monthly} a month and takes about ${p.minutes} minutes a week.`,
    mix: (n: number) => `${n === 1 ? mixCopy.fits : "Each mix fits."} ${mixCopy.doNotBuy}`,
    choose: "Choose this plan",
    size: (size: string, volume: string) => `${size}, ${volume}`,
    price: (setup: string) => `${setup} to set up`,
    stocked: "Stocking level",
    animals: "Animals",
    plants: (names: string) => `Planted with ${names}.`,
    more: "More about this plan",
    shared: (n: number) => (n === 2 ? "What both plans share" : "What all three plans share"),
    savings: {
      /** The amount follows, set as a figure. */
      cheapest: "The cheapest costs",
      largest: "Its largest costs",
      title: "What would cost less",
      saves: (usd: string) => `Saves ${usd}.`,
      take: {
        stand: "Plan with my stand",
        tank: "Plan with my tank",
        unheated: "Plan without a heater",
      },
    },
    noneTitle: "No plan matches all your answers",
    noneBody: "Review these answers first. They make the biggest difference.",
    noneFix: {
      size: "Review tank size",
      place: "Review the furniture’s weight limit",
      water: "Check tap water details",
      temperature: "Review water temperature",
    },
    /** `box` says what is in it. */
    kit: (box: string) => `You buy this tank as a starter kit. ${box}`,
    filterKept: (filter: string) =>
      `The plan keeps the ${filter} filter. The one you chose would not suit these animals.`,
    filterSlow: (filter: string) =>
      `The plan keeps the ${filter} filter. The one you chose may not clear the waste in this tank in time.`,
    slowStart:
      "The filter may need more than four months to build up bacteria. Animals have to wait until ammonia and nitrite both read zero.",
    flowKept:
      "The plan adjusts the current because your chosen strength would not suit these animals.",
    noGas:
      "The plan leaves out bright light and added carbon dioxide. They take extra time, money and experience.",
    sun: "The lamp runs for two hours less each day to limit algae growth in direct sun.",
  },

  report: {
    working: "Checking your tank",
    fine: "No problems found so far",
    fineBody: "The check-up is based on your answers.",
    empty: "No animals added yet",
    emptyBody: "Save your tank, then use the Stock page to check animals before you buy them.",
    toDo: "What to do",
    fixFirst: "Save and fix the first problem",
    open: "Open in 3D",
    more: "Other problems to address",
    notes: (n: number) => (n === 1 ? "1 note" : `${n} notes`),
    good: "What is going well",
    unknown: "What still needs checking",
    full: "Estimated stocking level",
    water: "Water change",
    waterValue: (percent: number, volume: string, everyDays: number) =>
      `${percent}% (${volume}) ${everyDays >= 7 ? "a week" : "twice a week"}`,
    time: "Weekly care",
    timeValue: (n: number) => `about ${n} minutes`,
    goodTemp: (temp: string) => `${temp} suits all your animals.`,
    goodWater: (ph: string, gh: string) => `At ${ph} and ${gh}, the water suits all your animals.`,
    goodSpace: "Your tank meets the minimum size for each species.",
    goodSpaceClose:
      "Your tank meets or nearly meets the minimum size for each species, which is close enough.",
    goodGroups: "Animals that need company have enough of their own kind.",
    goodCycle: "Ammonia and nitrite both read zero, as they should.",
    goodNitrate: (ppm: string) => `Nitrate is under control at ${ppm} ppm.`,
    noTests: "Test for ammonia and nitrite this week. The check-up needs both readings.",
    noNitrate: "Test for nitrate to see whether you’re changing enough water.",
    tapWater: (values: string) =>
      `The check-up used ${values} from your tap water results. Tank water can differ, so test it too.`,
    assumed: (values: string) =>
      `The check-up assumed ${values}. Measure your tank water to be sure.`,
    nitrateTitle: (ppm: string) => `Nitrate is high at ${ppm} ppm`,
    nitrateDetail: (limit: string) =>
      `Aim for less than ${limit} ppm with the animals in your tank. Over time, higher levels can stress them and encourage algae.`,
    /** `everyDays` is null when one change is enough. */
    nitrateFix: (p: { percent: number; volume: string; limit: string; everyDays: number | null }) =>
      `Change ${p.percent}% of the water (${p.volume}) ${p.everyDays === null ? "today" : `${howOften(p.everyDays)} until nitrate is down to ${p.limit} ppm`}. Then increase your weekly water change.`,
    nitrateTap: (ppm: string) =>
      `Water changes can only bring nitrate down to the ${ppm} ppm in your tap water. To go lower, mix in purified water or add fast-growing plants.`,
    nitrateLater: "Deal with the ammonia or nitrite first. Then test nitrate again.",
    timeTitle: (needs: number, has: number) =>
      `Your tank needs about ${needs} minutes a week. You have ${has} minutes`,
    timeDetail:
      "Water changes take the most time. If you miss them, problems can build up before you notice.",
    timeFix: "Fewer animals or more plants can reduce the work. The Plan page lists each task.",
    sunTitle: "Direct sun reaches the tank",
    sunDetail:
      "Direct sun encourages algae and can warm the water by several degrees on a summer afternoon.",
    sunFix: "Fit a blind or cover the side of your tank facing the window.",
  },

  save: {
    title: "Name your tank",
    name: "Tank name",
    nameMissing: "Enter a name for your tank.",
    names: {
      living: "Living room tank",
      bedroom: "Bedroom tank",
      office: "Office tank",
      kids: "Child’s room tank",
      other: "Home tank",
    },
    save: "Save tank",
    saved: (name: string) => `Saved ${name}`,
  },
} as const;

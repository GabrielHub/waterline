import { howOften } from "./chemistry";
import { names } from "./names";

/** How a reading of ammonia or nitrite is dealt with. */
interface ToxinCase {
  /** False when nobody has said whether animals are already in the water. */
  sure: boolean;
  stopFeeding: boolean;
}

/** `sure` is false when nobody has said whether animals are already in the water. */
const changeToday = (share: string, sure: boolean): string =>
  `${sure ? "Change" : "If animals are in your tank, change"} ${share} of the water today.`;

/** Words for the plan page. Amounts arrive formatted, with their unit. */
export const planCopy = {
  loading: "Loading your plan",
  words: { good: "Good", note: "Worth knowing", warn: "Needs attention", stop: "Act today" },

  sections: {
    label: "Plan sections",
    /** The way back to the first step, above all sections. */
    top: "To do",
    shopping: "Shopping list",
    water: "Water",
    forecast: "Forecast",
    equipment: "Equipment",
    ground: "Tank bottom",
    plants: "Plants",
    costs: "Costs",
    jobs: "Jobs",
    diary: "Diary",
  },

  overview: {
    /** The floating title of the page. Each job of the day counts. */
    toDo: (n: number) => (n === 0 ? "Nothing to do" : `${n} to do`),
    toDoSpoken: (n: number) =>
      n === 0 ? "Plan: nothing to do" : n === 1 ? "Plan: 1 thing to do" : `Plan: ${n} things to do`,
    title: "What to do next",
    others: "After that",
    /** "Your tank is running, filled on 3 May." The parts after "is" and "on" can be changed. */
    sentence: {
      own: "Your tank is",
      sample: "The sample tank is",
      filled: "filled on",
      /** Stands in for the day while nobody has entered one: "You can add the day you filled it." */
      youCan: "You can",
      addDay: "add the day you filled it",
    },
    statusesNow: { planning: "being planned", cycling: "starting up", running: "running" },
    changeStatus: (now: string) => `Change tank stage, now ${now}`,
    changeDay: (day: string) => `Change the day you filled it, now ${day}`,
    overBudget: "Setup costs are over budget",
    overBudgetDetail: (amount: string, limit: string) =>
      `That’s about ${amount} over the limit of ${limit}.`,
    /** Under the title "Nothing to do". */
    nothing: "Your plan has no conflicts or warnings",
    nextJob: (title: string, when: string) => `Next job ${when}: ${title}`,
    /** Follows on into the link to the setup page: "This list is for the sample tank. Set up your tank to see your own." */
    sample: "This list is for the sample tank.",
    sampleOwn: "to see your own.",
    status: "Tank stage",
    statuses: { planning: "Planning", cycling: "Starting up", running: "Running" },
    /** While the filter matures, for a tank that has animals in its plan. */
    cyclingAnimals:
      "If animals are already in your tank, feed lightly and test for ammonia and nitrite every day.",
    cyclingAnimalsIn: "Until then, feed lightly and test for ammonia and nitrite every day.",
    cyclingGuide: "How to protect them",
    started: "Filled on",
    editTank: "Change tank size or animals",
    /** Over the jobs of today and those that are late. */
    due: (n: number) => (n === 1 ? "1 job is due" : `${n} jobs are due`),
    check: (part: string) => `Check the ${part}`,
    noFilter: "Your tank has no filter",
    /** The way from a plan to a tank with animals. */
    start: {
      buy: "Buy the tank and equipment",
      buyRest: "Buy what you still need",
      buyDetail: (price: string) =>
        `Without the animals, that costs ${price}. Take the list with you and tick off what you have.`,
      /** Follows when that, with the animals, is more than the reader wants to spend. */
      buyOver: (amount: string, limit: string) =>
        `What is left to buy is about ${amount} over your limit of ${limit}.`,
      fill: "Fill your tank, then wait 4 to 8 weeks",
      fillDetail:
        "Your filter needs that time to build up the bacteria that break down waste. Animals can move in after that.",
    },
    neverTested: "Test your water",
    neverTestedDetail:
      "Your plan uses estimates until you log your readings. Testing with a liquid kit takes ten minutes.",
    testOld: (days: number) => `The last water test was ${days} days ago`,
    testOldDetail: "Test again and log your readings to update the forecast.",
    /** Links to the place where a step can be dealt with. */
    links: {
      water: "See water readings",
      equipment: "Change equipment",
      ground: "Change substrate",
      /** Opens the 3D tank, where pieces are added, moved and removed. */
      pieces: "Change rocks and wood",
      plants: "Change plants",
      shopping: "See shopping list",
      costs: "See costs",
      jobs: "See jobs",
      /** Opens the animals page, which also shows the water they share. */
      animals: "See animals",
    },
    more: (n: number) => `Show ${n} more`,
  },

  water: {
    measures: {
      tempC: "Temperature",
      ph: "pH",
      ammonia: "Ammonia",
      nitrite: "Nitrite",
      nitrate: "Nitrate",
      gh: "General hardness",
      kh: "Carbonate hardness",
    },
    ppm: (n: string) => `${n} ppm`,
    /** Part of the water, with its volume: "25% (38 L)". */
    share: (percent: number, volume: string) => `${percent}% (${volume})`,
    /** Heads the readings. What is wrong with them is said once, at the top of the page. */
    title: (when: string) => `Water, tested ${when}`,
    none: "No water tests logged",
    /** Before the tank is filled. */
    planned: "Water for your tank",
    plannedDetail:
      "Your first test comes after you fill your tank. Until then, the plan uses estimates.",
    targets: "Target values",
    good: "Your latest readings look good.",
    /** What is wrong with a reading, for the top of the page. */
    headline: {
      warn: (what: string) => `${what} needs attention`,
      stop: (what: string) => `${what} is dangerous now. Act today`,
      /** Ammonia or nitrite in a tank that may not hold any animals yet. */
      unsure: (what: string) => `${what} is too high for animals`,
    },
    noneDetail: "Log a water test to see what each reading means.",
    partialDetail: "Test for ammonia and nitrite. They’re the first to harm your animals.",
    when: (days: number) => (days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`),
    log: "Log a water test",
    columns: { measure: "Test", target: "Target" },
    noReading: "No reading",
    /** Under the scales, on how to read them. */
    scale: {
      band: "The green layer suits all your animals and plants.",
      limits: "The ones shown at its edges set the limits.",
      planned: "Hollow marks are the estimates in your plan. Test to replace them.",
      setBy: (name: string) => `set by ${name}`,
      estimate: (value: string) => `${value} estimated`,
    },
    details: "What to do about it",
    olderReading: (when: string) => `from ${when}`,
    target: {
      zero: "0 ppm",
      upTo: (value: string) => `up to ${value}`,
      atLeast: (value: string) => `${value} or more`,
      clash: "no shared range",
      any: "no animals or plants yet",
    },
    /** What is wrong with a value where nothing would suit everyone, with who suffers most: "too cold for angelfish". */
    clash: {
      tempC: {
        low: (who: string) => `too cold for ${who}`,
        high: (who: string) => `too warm for ${who}`,
      },
      ph: {
        low: (who: string) => `too acidic for ${who}`,
        high: (who: string) => `too alkaline for ${who}`,
      },
      gh: {
        low: (who: string) => `too soft for ${who}`,
        high: (who: string) => `too hard for ${who}`,
      },
    },
    meaning: {
      clash: (faults: string) => `${faults}. No single value suits all your animals and plants.`,
      fine: "Within the target range for your tank.",
      zero: "At the target of 0 ppm.",
      cyclingAmmonia:
        "Do not add animals yet. Without them, ammonia is normal while bacteria build up in your filter.",
      cyclingNitrite:
        "Do not add animals yet. Without them, nitrite is normal until a second group of bacteria has built up.",
      about: (amount: string) => `about ${amount}`,
      lessThan: (amount: string) => `less than ${amount}`,
      ammonia: (toxic: string, measuredPh: boolean) =>
        measuredPh
          ? `At your tank’s pH and temperature, ${toxic} is in the toxic form.`
          : `At the pH in your plan, ${toxic} is in the toxic form. Test pH to be sure.`,
      ammoniaDo: (share: string, { sure, stopFeeding }: ToxinCase) =>
        `${changeToday(share, sure)} Use a conditioner that binds ammonia. ${stopFeeding ? "Stop feeding for a day or two" : "Feed less"} and test every day until ammonia reads 0.`,
      nitrite: "Nitrite stops blood from carrying oxygen. Do not add more animals yet.",
      nitriteDo: (share: string, { sure, stopFeeding }: ToxinCase) =>
        `${changeToday(share, sure)} Treat the new water with conditioner and add an air stone. ${stopFeeding ? "Stop feeding for a day or two" : "Feed less"} and test every day until nitrite reads 0.`,
      /** Acidic water with a lot of ammonia in it. */
      trapped:
        "Your water is acidic. One large change can raise pH and turn this ammonia toxic at once.",
      trappedDo: (share: string, sure: boolean) =>
        `${sure ? "Bind" : "If animals are in your tank, bind"} the ammonia with a conditioner first. Then change ${share} of the water at a time, several times today.`,
      ammoniaFirst:
        "Treat the ammonia first. Raising pH or changing a lot of water at once can make it toxic.",
      nitrateFine: "Within the target for your tank.",
      nitrateHigh: "High nitrate weakens animals over months and feeds algae.",
      nitrateOnce: (share: string) => `Change ${share} of the water once.`,
      /** Ammonia or nitrite already asks for a water change today. */
      nitrateToo: "Today’s water change lowers nitrate too. Test nitrate again tomorrow.",
      nitrateSteps: (share: string, everyDays: number) =>
        `Change ${share} of the water ${howOften(everyDays)} until nitrate reaches the target.`,
      nitrateTap: (tap: string) =>
        `Your tap water already holds ${tap}, so water changes alone cannot reach the target. Mix in water filtered by reverse osmosis, or add fast-growing plants.`,
      phLow: "Below the range your animals and plants share.",
      phHigh: "Above the range your animals and plants share.",
      phDo: "Avoid adjusting pH with chemicals. A steady pH matters more than a perfect one.",
      phLowDo:
        "Your carbonate hardness is also low. Larger water changes or a little crushed coral can raise both.",
      phAcid:
        "Add animals more slowly. Below pH 6, filter bacteria take longer to break down waste.",
      ghLow: "Softer than your animals and plants need.",
      ghHigh: "Harder than your animals and plants need.",
      ghLowDo: "Raise general hardness slowly with mineral salts made for aquariums.",
      ghHighDo:
        "Mix in demineralised water at each water change, or choose animals that like hard water.",
      khEmpty: "Your pH can drop overnight. There’s nothing left to keep it steady.",
      khLow: "Your pH can drift between water changes because carbonate hardness is low.",
      khFine: "Enough to hold the pH steady.",
      khDo: (share: string) =>
        `Change ${share} of the water. Then keep a small bag of crushed coral in your filter.`,
      tempLow: (range: string) => `Your water is too cold. Aim for ${range}.`,
      tempHigh: (range: string) => `Your water is too warm. Aim for ${range}.`,
      tempLowDo: (step: string, heater: boolean) =>
        `${heater ? "Turn your heater up" : "Add a heater"}. Warm the water by no more than ${step} an hour.`,
      tempHighDo: (step: string, heater: boolean) =>
        `${heater ? "Turn your heater down. " : ""}In hot weather, open the lid and point a fan at the water’s surface. Cool the water by no more than ${step} an hour.`,
    },
    form: {
      title: "Log a water test",
      edit: "Edit water test",
      intro: "Enter only the readings you took. Leave the rest blank.",
      date: "Date",
      note: "Note",
      notePlaceholder: "Anything you noticed",
      useAsTarget:
        "Your latest pH and hardness readings replace the estimates in your plan. Your target temperature stays at the heater setting.",
      save: "Save test",
      cancel: "Cancel",
      empty: "Enter at least one reading.",
      saved: "Water test saved",
      future: "Check the date. It must be today or earlier.",
      /** The tank of a half-filled form no longer exists. */
      gone: "This tank was deleted in another tab",
    },
    tap: {
      title: "Your tap water",
      body: "Water changes can’t lower nitrate below the level in your tap water. Your supplier’s report lists nitrate levels and the disinfectant used.",
      nitrate: "Nitrate in tap water",
      treatment: "Disinfectant",
      treatments: {
        unknown: "Not sure",
        chlorine: "Chlorine",
        chloramine: "Chloramine",
        none: "None (for example, untreated well water)",
      },
    },
    history: {
      title: (n: number) => (n === 1 ? "View 1 test" : `View all ${n} tests`),
      chart: (measure: string) => `${measure} over time`,
      edit: (date: string) => `Edit test from ${date}`,
      remove: (date: string) => `Delete test from ${date}`,
      removed: "Water test deleted",
      dayLabel: "Date",
      choose: "Reading to show",
    },
  },

  forecast: {
    runningIntro: "The forecast starts today and follows your plan",
    newIntro: "The forecast starts the day you fill your tank",
    /** For a tank that holds water, with the day where it is known. */
    filledIntro: (day: string | null) =>
      day
        ? `The forecast starts on ${day}, the day you filled your tank`
        : "The forecast starts the day you filled your tank",
    trialIntro: "The forecast includes the changes you’re trying",
    change: "Try a change",
    /** "What if you change 40% (16 gal) of the water every week, give …, and have … and …?" */
    sentence: {
      change: "What if you change",
      water: "of the water",
      food: "give",
      plants: "and have",
      filter: "and",
    },
    intervalsNow: {
      "3.5": "twice a week",
      "7": "every week",
      "14": "every two weeks",
      "30": "once a month",
    },
    feedingNow: (percent: number) =>
      percent === 100
        ? "the normal amount of food"
        : percent === 0
          ? "no food"
          : percent < 100
            ? `${100 - percent}% less food`
            : `${percent - 100}% more food`,
    plantLevelsNow: names.plantLevelsNow,
    filtersNow: {
      standard: "a standard filter",
      heavy: "a strong filter",
      "very-heavy": "a very strong filter",
      none: "no filter",
    },
    /** Says what a part of the sentence changes and what it is now. */
    changeLabel: (what: string, now: string) => `${what}, now ${now}`,
    startSentence: "You start the tank",
    methodsNow: { fishless: "without animals", "fish-in": "with animals in it" },
    changePercent: "Water to change each time",
    interval: "How often",
    intervals: {
      "3.5": "Twice a week",
      "7": "Every week",
      "14": "Every two weeks",
      "30": "Once a month",
    },
    feeding: "Amount of food",
    feedingValue: (percent: number) =>
      percent === 100
        ? "Normal"
        : percent < 100
          ? `${100 - percent}% less`
          : `${percent - 100}% more`,
    animals: "Add animals",
    animalsPlaceholder: "Search by animal name",
    plants: "Plants",
    plantLevels: names.plantLevels,
    filter: "Filter",
    filters: {
      standard: "Standard",
      heavy: "Strong",
      "very-heavy": "Very strong",
      none: "No filter",
    },
    method: "How to start",
    methods: { fishless: "Without animals", "fish-in": "With animals" },
    soilStart:
      "Fresh soil can release ammonia and lower oxygen. The forecast uses a rough estimate for your soil layer. Keep the surface moving and test daily.",
    soilTest:
      "The model waits at least two weeks and for both readings to clear before testing a fishless ammonia dose. Never dose with animals present.",
    methodHints: {
      fishless:
        "Keep animals out while the filter matures. Feed the bacteria with bottled ammonia.",
      "fish-in":
        "Only start with animals if you can test for ammonia and nitrite daily. Both can harm your animals.",
    },
    seeded: "Use mature filter material",
    seededHint: "A handful from a healthy tank’s filter brings bacteria that break down waste.",
    reset: "Reset unsaved changes",
    keep: "Save changes to plan",
    keepDetail:
      "You can save changes to animals, plant cover and the filter. Feeding and water changes apply only to the forecast.",
    kept: "Changes saved in your plan",
    measure: "Measure",
    measures: {
      ammonia: "Ammonia",
      nitrite: "Nitrite",
      nitrate: "Nitrate",
      ph: "pH",
      oxygen: "Oxygen",
    },
    span: "Forecast length",
    spans: { "42": "6 weeks", "84": "12 weeks", "180": "6 months" },
    planned: "As planned",
    changed: "With changes",
    /** A value too small for a test kit to show. */
    under: (value: string) => `under ${value}`,
    day: "Day",
    dayN: (n: number) => (n === 0 ? "Start" : `Day ${n}`),
    today: (n: number) => (n === 0 ? "Today" : `Day ${n}`),
    chart: {
      ammonia: "Ammonia in ppm",
      nitrite: "Nitrite in ppm",
      nitrate: "Nitrate in ppm",
      ph: "pH",
      oxygen: "Lowest daily oxygen (mg/L)",
    },
    limits: {
      toxin: (value: string) => `Unsafe from ${value}`,
      nitrate: (value: string) => `Target ${value}`,
      oxygen: "Too low under 5 mg/L",
    },
    whatChanges: "How the forecast changes",
    whatHappens: "What to expect",
    footnote:
      "Trust your water tests over the forecast. It’s an estimate for a typical tank of this size with your animals and plants.",
  },

  equipment: {
    allGood: "No equipment warnings",
    some: (n: number) =>
      n === 1 ? "Your equipment needs 1 change" : `Your equipment needs ${n} changes`,
    detail: (volume: string) =>
      `Based on your animals, plants and an estimated ${volume} of water.`,
    filter: "Filter",
    filterType: "Filter type",
    filterTypes: {
      sponge: "Sponge",
      hob: "Hang-on-back",
      internal: "Internal",
      canister: "Canister",
      matten: "Mat filter",
      sump: "Sump",
      none: "No filter",
    },
    turnover: "Hourly flow",
    turnoverValue: (times: string, perHour: string) => `${times} × tank volume (${perHour}/h)`,
    flow: {
      good: (low: number, high: number) =>
        `That is enough. These animals do best at ${low} to ${high} times an hour.`,
      more: (low: number, high: number) =>
        `That is more than these animals need. ${low} to ${high} times an hour is enough.`,
      empty: (low: number, high: number) =>
        `That is enough. Most animals do best at ${low} to ${high} times an hour.`,
      weak: (low: number, high: number) =>
        `Too little flow to clear the waste. Aim for ${low} to ${high} times the tank volume per hour.`,
      strong: (low: number, high: number) =>
        `Reduce the flow. Your animals tire above ${high} times the tank volume per hour. ${low} is enough.`,
      none: "Use a filter unless you keep very few animals. Without one, plants alone must clear the waste.",
      /** Pumps are rated without media and hoses. */
      pump: (amount: string, percent: number) =>
        `Choose a pump rated near ${amount} per hour. Expect about ${percent}% of that flow in use.`,
    },
    heater: "Heater",
    heaterOn: "Tank has a heater",
    heaterWatts: "Heater power",
    /** Says what a part of a sentence changes and what it is now. */
    change: (what: string, now: string) => `Change ${what.toLowerCase()}, now ${now}`,
    room: "Lowest room temperature",
    /** "The room drops to 64 °F. The heater is rated at 100 W." */
    sentence: {
      room: "The room drops to",
      watts: "The heater is rated at",
      noWatts: "Add the heater power",
    },
    heat: {
      buy: (watts: string, target: string, room: string) =>
        `Use ${watts} to maintain ${target} at a room temperature of ${room}.`,
      enough: (watts: string, target: string, room: string) =>
        `${watts} should hold ${target} when the room drops to ${room}.`,
      small: (have: string, need: string, target: string) =>
        `Use ${need}. On a cold night, ${have} won’t keep your tank at ${target}.`,
      large: (have: string, need: string) =>
        `${have} is far more than you need. If the heater sticks on, your tank can overheat. ${need} would be safer.`,
      notNeeded: "The room is warm enough on its own.",
      missing: (target: string, room: string) =>
        `Add a heater. Your tank needs at least ${target}, but the room drops to ${room}.`,
      watts: (n: number) => `${n} W`,
      several: (count: number, n: number) =>
        `${["", "one", "two", "three", "four"][count] ?? count} ${n} W heaters`,
      average: (watts: string) =>
        `Heating uses about ${watts} on average when the room is coldest.`,
    },
    light: "Light",
    lightLevel: "Brightness",
    lightLevels: { low: "Low", medium: "Medium", high: "High" },
    lightLevelsNow: { low: "Low light", medium: "Medium light", high: "Bright light" },
    lightHours: "Hours a day",
    hours: (n: number) => (n === 1 ? "1 hour" : `${n} hours`),
    lit: {
      good: "Enough for all your plants.",
      noPlants: "With no plants, you can choose the light you prefer.",
      dim: (plants: string) => `Increase the brightness for ${plants}.`,
      algae:
        "Reduce the brightness. Without added carbon dioxide, strong light favours algae over plants.",
      long: "Limit lighting to ten hours a day. Longer periods favour algae over plants.",
      short: "Give your plants at least six hours of light a day.",
    },
    co2: "Carbon dioxide",
    co2Kinds: { none: "None", liquid: "Liquid", injected: "Injected" },
    co2KindsNow: { none: "None added", liquid: "Liquid, by the dose", injected: "Injected as gas" },
    carbon: {
      good: "This should suit your plants.",
      notNeeded: "Your plants don’t need added carbon dioxide.",
      required: (plants: string) => `${plants} will fade without injected carbon dioxide.`,
      helpful: (plants: string) =>
        `${plants} would grow faster and more densely with it. It’s optional.`,
      noPlants: "Leave out carbon dioxide if you have no plants.",
      care: "Only inject carbon dioxide while the light is on. Watch for animals gasping at the surface.",
    },
    air: "Air stone",
    airOn: "Air stone running",
    airText: {
      warm: "An air stone helps prevent low oxygen at night in warm tanks with many animals.",
      gas: "Run the air stone only at night. Bubbles drive off the carbon dioxide you add.",
      fine: "The filter stirs the surface enough on its own.",
      on: "An air stone adds oxygen, especially at night.",
    },
    lid: "Lid",
    lidOn: "Tank has a lid",
    lidText: {
      jumpers: (animals: string) => `${animals} can jump out. Fit a lid and close every gap.`,
      open: "You can leave the lid off. Top up the water as it evaporates.",
      on: "A lid keeps animals in and reduces evaporation and heat loss.",
    },
    products: "Browse equipment",
  },

  ground: {
    walstad: "Soil and sand for your tank",
    soil: "Potting soil",
    cap: "Quartz sand",
    layers: (soil: string, cap: string) =>
      `The estimate allows for an average of ${soil} of soil under ${cap} of sand. Use only enough sand to hold the soil down.`,
    guide: "Read the Walstad guide",
    headline: (amount: string, name: string) => `About ${amount} of ${name}`,
    headlineBare: "Bare tank bottom",
    /** In place of the sentence about the substrate: "Your tank has no substrate. You can add one." */
    bare: { is: "Your tank has no substrate. You can", add: "add one" },
    addBed: "Add a substrate",
    substrate: "Substrate",
    changeBed: (now: string) => `Change substrate, now ${now}`,
    /** "Your substrate is ADA Aqua Soil Amazonia, 4 cm deep at the front and 8 cm at the back." */
    sentence: {
      is: "Your substrate is",
      front: "deep at the front and",
      back: "at the back",
    },
    frontGlass: (depth: string) => `Front, ${depth}`,
    backGlass: (depth: string) => `Back, ${depth}`,
    /** Heading over what the filled tank weighs. */
    load: "On your floor",
    front: "Depth at the front",
    back: "Depth at the back",
    amount: "To buy",
    volume: "Volume",
    weight: "Weight",
    price: "Estimated price",
    /** The size stays with its unit. */
    bags: (n: number, size: string) =>
      `${n === 1 ? "1 bag" : `${n} bags`} of ${size.replaceAll(" ", "\u00a0")}`,
    prep: "Preparing the substrate",
    /** How long a substrate does what it is bought for, by what it does to hardness. */
    lasts: {
      lowers: (time: string) => `It softens the water for about ${time}.`,
      raises: (time: string) => `It makes the water harder for about ${time}.`,
      neutral: (time: string) => `It feeds roots for about ${time}.`,
    },
    months: (n: number) =>
      n % 12 === 0 ? (n === 12 ? "a year" : `${n / 12} years`) : `${n} months`,
    ok: "No problems found for your animals or plants.",
    hardens: (bed: string, animals: string) => `${bed} makes the water too hard for ${animals}`,
    hardensDetail: "It dissolves slowly, raising hardness and pH while it’s in your tank.",
    hardensFix: "Choose sand or gravel that won’t change hardness or pH, such as quartz sand.",
    unknown: "This substrate is no longer in the list. Choose another one.",
    stones: "Rock and wood",
    noStones: "Add rocks or wood to your tank to see them here.",
    piece: (name: string, n: number) => (n === 1 ? name : `${name}, ${n} pieces`),
    floorTool: "Check the tank’s weight",
    floor: {
      fine: "Use a level aquarium stand. Other furniture is only safe if its maker rates it for this weight.",
      "place-well":
        "Use an aquarium stand. On a wooden floor, place it across the joists and against a load-bearing wall. Upstairs or in an old house, ask a structural engineer first.",
      "get-advice":
        "Use an aquarium stand. On a wooden floor, ask a structural engineer before you fill your tank.",
    },
  },

  plants: {
    headline: (n: number) => (n === 1 ? "1 plant to buy" : `${n} plants to buy`),
    none: "No plants yet",
    noneDetail:
      "Search above to add plants or leave your tank bare. Plants absorb waste and shelter animals.",
    cover: (percent: number) =>
      `When fully grown, your plants should cover about ${percent}% of the tank bottom.`,
    matches: (level: string) => `That fits your plan for ${level}.`,
    differs: (level: string, real: string) =>
      `Your plan assumes ${level}. This estimate is closer to ${real}.`,
    useReal: (level: string) => `Plan for ${level}`,
    used: "Plant cover updated",
    levels: names.plantLevelsNow,
    add: "Add a plant",
    addPlaceholder: "Name, for example Java fern",
    zones: {
      back: "At the back",
      middle: "In the middle",
      front: "At the front",
      attached: "Tied to rock or wood",
      surface: "Floating",
    },
    height: (range: string) => `grows ${range} tall`,
    spacing: (length: string) => `plant ${length} apart`,
    warnings: {
      light: "Needs stronger light",
      co2: "Needs injected carbon dioxide",
      soil: "Needs fertiliser tablets at the roots or nutrient-rich soil",
      temp: (range: string) => `Prefers ${range}`,
    },
    remove: (name: string) => `Remove ${name}`,
    removed: (name: string) => `Removed ${name}`,
    unknown: "This plant is no longer listed. Remove it and choose another.",
  },

  /** What to buy and in which order. The names of the things and of the trips come with the list. */
  shopping: {
    title: "Your shopping list",
    nothing: "Nothing left to buy",
    /** Follows a price: "$333 to $660 left to pay". */
    left: "left to pay",
    has: (n: number, all: number) => `you have ${n} of ${all}`,
    complete: "You have all of it",
    /** Before one or two names: "For example Aqueon Pro 100 or Fluval M100" */
    products: "For example",
    or: " or ",
    about: (thing: string) => `Read about: ${thing}`,
    copy: "Copy as text",
    copied: "Shopping list copied",
    copyFailed: "The list was not copied. Print it instead.",
    print: "Print list",
  },

  costs: {
    setup: "Setup costs",
    monthly: "Monthly costs",
    limits: "Your budget",
    budget: "Setup budget",
    monthlyBudget: "Monthly budget",
    electricity: "Price of electricity",
    perKwh: "per kWh",
    save: "Ways to spend less",
    /** Buttons that make the change, so each says what it does. */
    swaps: {
      fixed: {
        framed: "Use a framed tank",
        kit: "Use a starter kit",
        light: "Use a basic light",
        "no-co2": "Leave out CO2",
        sand: "Switch to sand",
        lid: "Add a lid",
      },
      /** With its article: "a sponge filter". */
      filter: (name: string) => `Use ${name}`,
      /** "10 cardinal tetras" */
      reduce: (animals: string) => `Reduce to ${animals}`,
    },
    swapped: "Plan updated",
    saves: (once: string | null, monthly: string | null) =>
      once && monthly
        ? `Saves about ${once} up front and ${monthly} a month.`
        : once
          ? `Saves about ${once} up front.`
          : `Saves about ${monthly} a month.`,
    /** Follows a large figure: "$336 is about what your tank costs to run for a year." */
    yearly: "is about what your tank costs to run for a year",
    /** "Spend up to $700 on setup and $25 a month. Electricity costs $0.186 per kWh." */
    sentence: {
      setup: "Spend up to",
      monthly: "on setup and",
      electricity: "a month. Electricity costs",
    },
    running: (total: string) => `About ${total} a month to run`,
    over: (amount: string, limit: string) => `${amount} over the limit of ${limit}`,
    within: (limit: string) => `Within the limit of ${limit}`,
    /** Beside a price that has a low and a high end: "About $855, within the limit of $950". */
    aboutOver: (total: string, amount: string, limit: string) =>
      `About ${total}, ${amount} over the limit of ${limit}`,
    aboutWithin: (total: string, limit: string) => `About ${total}, within the limit of ${limit}`,
    note: "Estimates use typical shop prices in US dollars. Second-hand tanks often cost half as much.",
  },

  jobs: {
    headline: (minutes: number) => `About ${minutes} min of care a week`,
    /** "You have 45 min a week for your tank." */
    sentence: { have: "You have", week: "a week for your tank." },
    over: (extra: number) => `About ${extra} min more than you have each week.`,
    planningNote:
      "When you fill your tank, choose Starting up at the top of this page to see due dates.",
    /** Follows the link "Set up your tank". */
    sampleNote: "to see when each job is due.",
    groups: {
      due: "Due now",
      soon: "Coming up",
      once: "One-off jobs",
      regular: "Regular jobs",
      done: "Finished",
    },
    count: (n: number) => (n === 1 ? "1 job" : `${n} jobs`),
    dueIn: (days: number) =>
      days < -1
        ? `${-days} days overdue`
        : days === -1
          ? "1 day overdue"
          : days === 0
            ? "today"
            : days === 1
              ? "tomorrow"
              : `in ${days} days`,
    last: (when: string) => `last done ${when}`,
    /** The water test that asks for the job. */
    basedOn: (day: string) => `from your test on ${day}`,
    minutes: (n: number) => (n < 60 ? `${n} min` : `${Math.round((n / 60) * 10) / 10} h`),
    markDone: "Mark as done",
    markDoneLabel: (title: string) => `Mark as done (${title})`,
    done: "Job marked as done",
    /** For a job that was done before today. */
    otherDay: "Done on another day",
    otherDayLabel: (title: string) => `Done on another day (${title})`,
    yesterday: "Yesterday",
    pickDay: "Another day",
    doneOn: (day: string) => `Job marked as done on ${day}`,
    all: "See all jobs",
    calendar: "Add to calendar",
    calendarNote: "The file does not follow later changes to your plan. Add it again to update it.",
    calendarSaved: (file: string) => `Saved ${file}. Open it to add the jobs.`,
    time: "Time you have each week",
  },

  print: {
    made: (date: string) => `Printed ${date}`,
    /** Heads the sheet, because a warning can still stop a bad purchase. */
    fixFirst: "Fix before you buy",
    fix: "What to fix",
    watching: "You are watching",
    /** At the foot of a trip. */
    toPay: "To pay",
    size: (l: string, w: string, h: string) => `${l} long, ${w} front to back, ${h} tall`,
    tank: "Tank",
    volume: "Volume",
    water: "Estimated water volume",
    stocking: "Estimated stocking level",
    targets: "Water targets",
    last: "Last reading",
    animals: "Animals",
    group: "Smallest group",
    equipment: "Equipment",
    ground: "Substrate",
    plants: "Plants",
    costs: "Costs",
    jobs: "Jobs",
    job: "Job",
    every: "How often",
    minutes: "Time",
    log: "Water test log",
    date: "Date",
    changed: "Water changed",
    none: "None",
  },
} as const;

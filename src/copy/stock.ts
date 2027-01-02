import { mixCopy } from "./compatibility";
import { inSentence, names } from "./names";
import { levelChange, stockingCopy } from "./stocking";
import type { StockingMethod } from "../domain/types";

/** One label for the button and one sentence for the message that follows it. */
interface Action {
  label: string;
  done: string;
}

export const stockCopy = {
  loading: "Loading the animal list",
  loadFailed: {
    title: "The animal list did not load",
    body: "Check your internet connection and try again. Your tank is unchanged.",
  },

  share: "Share",

  tank: {
    controls: "Tank and stocking settings",
    filtersNow: {
      standard: "standard filter",
      heavy: "strong filter",
      "very-heavy": "very strong filter",
    },
    plantsNow: names.plantLevelsNow,
    size: "Tank size",
    sizeButton: (volume: string) => `Change tank size, now ${volume}`,
    quick: "Common sizes",
    /** The figures and the unit can be changed: "Inside, your tank is 36 in long, 18 in front to back and 18 in high. …" */
    sizeSentence:
      "Inside, your tank is {length} long, {width} front to back and {height} high. It holds {volume}. Count in {unit}.",
    volume: "Volume",
    unit: "volume unit",
    units: { L: "Litres", gal: "US gallons" },
    unitsNow: { L: "litres", gal: "US gallons" },
    length: "Length",
    width: "Front to back",
    height: "Height",
    keepsItems:
      "Changing the volume keeps your tank’s proportions. Plants and decorations move to fit.",
    done: "Close size settings",

    filters: {
      standard: "Standard",
      heavy: "Strong, +13%",
      "very-heavy": "Very strong, +23%",
    },
    plantLevels: {
      none: names.plantLevels.none,
      light: `${names.plantLevels.light}, +3%`,
      moderate: `${names.plantLevels.moderate}, +7%`,
      heavy: `${names.plantLevels.heavy}, +10%`,
    },
    /** The settings as a sentence with parts that can be changed. The parts are the words of "…Now". */
    sentence: {
      animals: (n: number) =>
        n === 0 ? "No animals in" : n === 1 ? "1 animal in" : `${n} animals in`,
      filter: ", with a",
      plants: "and",
      method: "Counted by",
    },
    change: (what: string, now: string) => `Change ${what}, now ${now}`,
    filterName: "filter strength",
    plantsName: "plant density",
    methodName: "stocking method",
    methodsNow: {
      bioload: "waste load",
      "inch-per-gallon": "1 inch per US gallon",
      "cm-per-litre": "1 cm per litre",
    },
    methods: stockingCopy.methods,
  },

  level: {
    /** On the side of the floating figure, beside the marks 70 and 90. */
    fullMark: "full",
    bands: names.bandsNow,
    headline: (percent: string, band: string) => `Stocking level ${percent}, ${band}`,
    /** The same for somebody who listens, when a serious problem comes before the level. */
    headlineStop: (percent: string, problem: string) => `Stocking level ${percent}. ${problem}`,
    /** In place of the level in a line without room for the problem. */
    attention: "Needs attention",
    empty: "No animals yet",
    emptyDetail: "Add animals to see how much of your tank’s estimated capacity they’ll use.",
    /**
     * What the percentage is a share of. The last words open the explanation. The two length rules count fish, not
     * waste.
     */
    used: {
      bioload: [(percent: string) => `About ${percent} of`, "what your tank can handle"],
      "inch-per-gallon": [
        (percent: string) => `About ${percent} of the`,
        "length this rule allows",
      ],
      "cm-per-litre": [(percent: string) => `About ${percent} of the`, "length this rule allows"],
    } satisfies Record<StockingMethod, [(percent: string) => string, string]>,
    percent: (n: string) => `${n}%`,
    previewWith: (animals: string) => `With ${animals} added.`,
    previewFrom: (percent: string) => `Currently ${percent}.`,
    /** Leads to "What to fix". */
    problems: mixCopy.see,
    /** The same in a line without room. */
    toFix: (n: number) => `${n} to fix`,
    /** After "Your filter needs 4 to 8 weeks first." Leads to the forecast. */
    ready: "See when it will be ready",
    explain: "What the levels mean",
    explainLabel: (words: string) => `${words}. See what the levels mean`,
    bandRanges: {
      comfortable: "Up to 70%",
      moderate: "Over 70% to 90%",
      full: "Over 90% to 100%",
      high: "Over 100% to 175%",
      severe: "Above 175%",
    },
    bandText: {
      comfortable:
        "Your animals have room to grow. There’s leeway for a late water change or an extra meal.",
      moderate: "A lively tank. Keep up with your water changes.",
      full: "Don’t add more animals. There’s no room to spare. Test your water every week.",
      high: "Waste builds up faster than your usual routine can remove it. Expect to need larger or more frequent water changes and a stronger filter.",
      severe: "Move animals to another tank now. The water won’t stay safe for long.",
    },
    /** The water change in the plan. Follows the text of the level the tank is at. */
    waterChange: (percent: string, volume: string, everyDays: number) =>
      `Change ${percent} of the water ${everyDays < 7 ? "twice a week" : "every week"}, about ${volume} each time.`,
    methodText: {
      bioload:
        "Waste load is the most detailed of the three estimates. It considers each animal’s estimated adult weight, how active it is, how much waste it produces and how much space it needs.",
      "inch-per-gallon":
        "Allow one inch of adult fish per US gallon. This rule of thumb works for small, slim fish but allows far too many large fish.",
      "cm-per-litre":
        "Allow one centimetre of adult fish per litre. This rule of thumb allows about 50% more fish than the inch rule, and it ignores body weight too.",
    },
    capacityText: (water: string, bonus: string) =>
      `Your tank holds about ${water} of water after allowing for stones and substrate, the material on the bottom. Your filter and plants increase the estimated capacity for animals by ${bonus}.`,
    capacityPlain: (water: string) =>
      `Your tank holds about ${water} of water after allowing for stones and substrate, the material on the bottom.`,
    /** The two amounts behind the percentage. Waste load has the unit of water, so the text keeps them apart. */
    limit: {
      bioload: (limit: string) =>
        `That lets your tank handle a waste load of about ${limit}. This is a measure of waste, not an amount of water.`,
      "inch-per-gallon": (limit: string) =>
        `This rule allows a combined fish length of about ${limit} in your tank.`,
      "cm-per-litre": (limit: string) =>
        `This rule allows a combined fish length of about ${limit} in your tank.`,
    },
    load: {
      bioload: (load: string) => `As adults, your animals will have a waste load of about ${load}.`,
      "inch-per-gallon": (load: string) => `As adults, your animals will count as about ${load}.`,
      "cm-per-litre": (load: string) => `As adults, your animals will count as about ${load}.`,
    },
    methodLink: "See how Waterline estimates stocking levels",
  },

  finder: {
    /** On the search field, which looks for animals to add. */
    label: "Add an animal",
    browse: (n: string) => `Browse all ${n} animals`,
    /** On the button under all filters. */
    show: (n: number) => `Show ${n === 1 ? "1 animal" : `${n.toLocaleString("en-US")} animals`}`,
    done: "Close the list",
    working: "Checking which animals suit your tank",
    results: (n: number) =>
      n === 1 ? "1 animal found" : `${n.toLocaleString("en-US")} animals found`,
    groups: {
      fits: {
        title: "Suits your tank",
        note: "Your tank has room. Your water and other animals look like a good match.",
      },
      care: {
        title: "Possible with care",
        note: "Check what would need to change for each animal.",
      },
      no: {
        title: "Unsuitable for your tank",
        note: "These animals need more space, different water or different tank mates. If you already keep one, add it to your plan to see what needs to change.",
      },
    },
    count: (n: number) => (n === 1 ? "1 animal" : `${n.toLocaleString("en-US")} animals`),
    more: (n: number) => `Show ${n} more`,
    none: {
      title: "No matches",
      body: (query: string, filtered: boolean) =>
        !query
          ? "Try fewer filters or clear them all."
          : filtered
            ? `Check the spelling of “${query}” or clear the filters.`
            : `Check the spelling of “${query}” or try part of the name.`,
      clear: "Clear filters",
    },
    add: (n: number) => `Add ${n}`,
    addLabel: (animals: string) => `Add ${animals}`,
    /** For animals that do not suit the tank. The label starts with the words on the button. */
    addAnyway: (n: number) => `Add ${n} anyway`,
    addAnywayLabel: (n: number, name: string) => `Add ${n} anyway, ${name}`,
    added: (animals: string) => `Added ${animals}`,
  },

  filters: {
    kind: "Animal type",
    kinds: {
      all: "All animals",
      fish: "Fish",
      shrimp: "Shrimp",
      snails: "Snails",
      other: "Crabs, frogs and others",
    },
    group: names.group,
    allGroups: "All groups",
    groups: names.groups,
    level: names.zone,
    levels: { any: "Anywhere", ...names.zones },
    temperament: names.temper,
    temperaments: {
      any: "Any",
      peaceful: names.tempers.peaceful,
      "semi-aggressive": "Not aggressive",
    },
    difficulty: names.care,
    difficulties: { any: "Any", easy: names.cares.easy, moderate: "Easy or moderate" },
    sort: "Sort by",
    sorts: { best: "Best match", name: "Name", small: "Smallest first", large: "Largest first" },
    fit: { label: "Fit with your tank", choices: { any: "Any tank", yes: "Suits your tank" } },
    plantSafe: "Leaves plants alone",
    shrimpSafe: "Safe with shrimp",
    /** The same in the sentence over the list. */
    now: {
      kinds: {
        all: "All animals",
        fish: "Fish",
        shrimp: "Shrimp",
        snails: "Snails",
        other: "Crabs, frogs and others",
      },
      allGroups: "any group",
      group: inSentence,
      levels: { any: "anywhere in the tank", ...names.zonesNow },
      temperaments: {
        any: "any temperament",
        peaceful: "peaceful",
        "semi-aggressive": "not aggressive",
      },
      difficulties: {
        any: "any care level",
        easy: "easy to keep",
        moderate: "easy or moderate to keep",
      },
      sorts: {
        best: "best match first",
        name: "in order of name",
        small: "smallest first",
        large: "largest first",
      },
      fit: { any: "for any tank", yes: "for your tank" },
      plantSafe: "gentle with plants",
      shrimpSafe: "safe with shrimp",
    },
  },

  /** Reasons shown beside a species. Amounts arrive formatted. */
  fit: {
    needsVolume: (volume: string) => `Needs at least ${volume}`,
    needsLength: (length: string) => `Needs a tank at least ${length} long`,
    needsBoth: (volume: string, length: string) =>
      `Needs at least ${volume} and a tank at least ${length} long`,
    prefersWater: (range: string) => `Prefers ${range}`,
    poorChoice: "Unsuitable for most home tanks",
    onlyOne: "Keep only one",
    onlyOneMale: "Keep only one male",
    full: "No room for one more",
    roomBelowGroup: (room: number, group: number) =>
      `Room for ${room}. You need ${group} to complete the group.`,
    room: (n: number) => (n > 99 ? "Room for many" : `Room for ${n}`),
  },

  species: {
    size: (length: string) => `Grows to ${length}`,
    adultSize: "Adult size",
    group: (n: number) => (n === 1 ? "can live alone" : `needs a group of ${n} or more`),
    groupSize: "Minimum group size",
    levels: names.zonesNow,
    lives: names.zone,
    temperature: "Temperature",
    ph: "pH",
    gh: "Hardness",
    tank: "Minimum tank size",
    lifespan: "Lifespan",
    years: (low: number, high: number) =>
      low === high ? (low === 1 ? "1 year" : `${low} years`) : `${low} to ${high} years`,
    readMore: "Read the species guide",
    variety: "Variety",
    anyVariety: "Not chosen",
    care: "Care",
    company: "Tank mates",
  },

  list: {
    title: "In your tank",
    summary: (animals: number, species: number) =>
      `${animals === 1 ? "1 animal" : `${animals} animals`}, ${species === 1 ? "1 species" : `${species} species`}`,
    clear: "Remove all animals",
    cleared: (animals: number) =>
      animals === 1 ? "Removed 1 animal" : `Removed all ${animals} animals`,
    remove: (name: string) => `Remove all ${name}`,
    removed: (animals: string) => `Removed ${animals}`,
    share: (percent: string) => `${percent} of the limit`,
    more: (n: number) =>
      n > 99 ? "room for many more" : n === 1 ? "room for 1 more" : `room for ${n} more`,
    noMore: "no room for more",
    /** There may be room, but this animal is part of a serious problem. */
    fixFirst: "see what to fix first",
    alone: "keep only one",
    aloneMale: "keep only one male",
    pair: "keep one pair",
    tooSmall: "tank too small",
    belowGroup: (min: number) => `needs a group of ${min} or more`,
    unknown: "This species is no longer in the library. The stocking estimate leaves it out.",
  },

  issues: {
    title: "What to fix",
    none: "Nothing to fix.",
    notes: (n: number) => (n === 1 ? "Read 1 note" : `Read ${n} notes`),
    /** For a caution that the owner has seen and lives with. It goes to the notes. */
    watch: { label: "Keep and watch", done: "Moved to the notes" } satisfies Action,
    unwatch: { label: "Count it again", done: "Counted again" } satisfies Action,
  },

  /** Buttons that settle an issue. */
  fixes: {
    add: (animals: string): Action => ({ label: `Add ${animals}`, done: `Added ${animals}` }),
    remove: (animals: string): Action => ({
      label: `Remove ${animals}`,
      done: `Removed ${animals}`,
    }),
    removeOne: (animal: string): Action => ({
      label: `Remove the ${animal}`,
      done: `Removed the ${animal}`,
    }),
    removeAll: (animals: string): Action => ({
      label: `Remove the ${animals}`,
      done: `Removed all ${animals}`,
    }),
    /** The same for animals that live in the tank. The button takes them off the list, and nobody can do that first. */
    rehomed: (animals: string): Action => ({
      label: `I moved ${animals} out`,
      done: `Removed ${animals}`,
    }),
    heaterTo: (temp: string): Action => ({
      label: `Set the heater to ${temp}`,
      done: `Planned temperature set to ${temp}`,
    }),
    temperatureTo: (temp: string): Action => ({
      label: `Plan for ${temp}`,
      done: `Planned temperature set to ${temp}`,
    }),
    heater: { label: "Add a heater", done: "Added a heater" } satisfies Action,
    sponge: { label: "Add a sponge filter", done: "Added a sponge filter" } satisfies Action,
    strongerFilter: {
      label: "Use a stronger filter",
      done: "Changed to a stronger filter",
    } satisfies Action,
    airStone: { label: "Add an air stone", done: "Added an air stone" } satisfies Action,
    /** Flow arrives as tank volumes per hour. */
    moreFlow: (turnover: number): Action => ({
      label: `Raise flow to ${turnover}× per hour`,
      done: `Flow raised to ${turnover}× tank volume per hour`,
    }),
    lessFlow: (turnover: number): Action => ({
      label: `Lower flow to ${turnover}× per hour`,
      done: `Flow lowered to ${turnover}× tank volume per hour`,
    }),
    lid: { label: "Add a lid", done: "Added a lid" } satisfies Action,
    sand: (name: string): Action => ({
      label: `Change to ${name}`,
      done: `Substrate changed to ${name}`,
    }),
    deeperBed: { label: "Make the bed deeper", done: "Made the substrate deeper" } satisfies Action,
  },

  suggest: {
    title: "What you could add",
    titleEmpty: "Your first animals",
    /** Shown in place of the list when there is nothing to suggest. */
    none: {
      unsafe:
        "Don’t add animals yet. Your last test showed ammonia or nitrite. Wait until both have read 0 ppm for a week.",
      cycling:
        "Don’t add animals yet. Your filter is still building up the bacteria that break down waste.",
      reading:
        "Don’t add animals yet. Your last water test needs attention first. Plan shows you what to do.",
      full: "Don’t add more animals. Your tank is already full.",
      small:
        "Few animals stay healthy in such a small tank. Larger tanks offer more choice and steadier water conditions.",
      water:
        "Most animals the right size for your tank need different water. Check your temperature, pH and hardness.",
      other:
        "No suggestions suit your tank as it is. Browse the animal list to see what each animal needs.",
    },
    detail: (size: string, level: [from: number, to: number] | null) =>
      level ? `Grows to ${size}. ${levelChange(...level)}` : `Grows to ${size}.`,
    /** What a species would bring to the tank. */
    reasons: {
      firstShoal: "A peaceful shoal that is easy to keep",
      firstEasy: "Easy to keep in a tank this size",
      top: "Lives near the surface, where you have few animals",
      mid: "Lives in the middle, where you have few animals",
      bottom: "Lives at the bottom, where you have few animals",
      grazer: "Eats algae or plant foods",
      centrepiece: "A larger fish to draw the eye",
      shoal: "A peaceful shoal",
      peaceful: "Peaceful, and suits your water",
      suits: "Suits your tank and water",
    },
  },

  water: {
    title: "Water conditions",
    titlePlants: "Water for your plants",
    pick: "Water condition to compare",
    tabs: { tempC: "Temperature", ph: "pH", gh: "Hardness" },
    plants: (n: number) => (n === 1 ? "1 plant species" : `${n} plant species`),
    allFine: (values: string) => `Your water suits every species here (${values}).`,
    plantsFine: (values: string) =>
      `Your water suits your plants (${values}). Add animals to compare their needs.`,
    off: (what: string) => `Your ${what} is outside the shared range.`,
    clash: (what: string) => `The ${what} ranges don’t overlap.`,
    names: { tempC: "temperature", ph: "pH", gh: "hardness" },
    enter: "Enter your test results",
    empty: "Add animals or plants to compare the temperature, pH and hardness they need.",
  },

  disclaimer: {
    title: "Before you add animals",
    body: "Estimates assume healthy adults and a filter with enough bacteria to break down waste. Larger fish may still eat smaller ones. Check each species before buying. Add a few at a time, fewer if unsure.",
  },
} as const;

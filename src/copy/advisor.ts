import { FILTER_READY, FILTER_READY_WITH_ANIMALS, howOften } from "./chemistry";

/**
 * Everything the built-in advisor says. Amounts arrive already formatted in the reader's units, and names of
 * animals and plants already in the right number ("6 cardinal tetras").
 */

const n = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;
/** "pH" keeps its small letter at the start of a sentence. */
const cap = (text: string): string =>
  text.startsWith("pH") ? text : text.charAt(0).toUpperCase() + text.slice(1);

/** Lower case for a value in the middle of a sentence, unless it is an abbreviation. */
const lower = (text: string): string => (/^[A-Z][a-z]/.test(text) ? text.toLowerCase() : text);
/** Lower case for text that moves to the middle of a sentence. Names in capitals stay as they are. */
const midCase = (text: string): string =>
  /^([A-Z][a-z]|A )/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;

/** The two readings that have to be zero before animals go in. */
const toxins = { ammonia: "ammonia", nitrite: "nitrite" };
type Toxin = keyof typeof toxins;
const bothToxins = (list: readonly Toxin[]): boolean => list.length > 1;
const toxinNames = (list: readonly Toxin[]): string => list.map((t) => toxins[t]).join(" and ");

/** The same once animals live in a tank that is still starting up. */
const filterProofLive = `${FILTER_READY_WITH_ANIMALS} Never add ammonia with animals in the tank.`;
const filterProof = `${FILTER_READY} Never add ammonia with animals in the tank.`;

const actions = {
  add: (what: string) => `Add ${what}`,
  addInstead: (what: string) => `Add ${what} instead`,
  remove: (what: string) => `Remove ${what}`,
  swap: (from: string, to: string) => `Swap ${from} for ${to}`,
  temperature: (to: string) => `Set temperature to ${to}`,
  substrate: (to: string) => `Set substrate to ${to}`,
  lid: "Add a lid",
  heater: "Add a heater",
  airStone: "Add an air stone",
  lightHours: (hours: number) => `Set light to ${n(hours, "hour")} daily`,
  lightLevel: (level: string) => `Set light to ${level}`,
  co2: "Add CO2 injection",
  turnover: "Plan a stronger filter",
  record: "Save this water test",
  recordTap: "Save as tap water",
  waterChange: (percent: number, litres: string) => `Plan ${percent}% water change (${litres})`,
  open: (name: string) => `Read about ${name}`,
  read: (guide: string) => `Read “${guide}”`,
  openPlants: "Browse the Library",
  setUp: "Set up your tank",
  openPlan: "Open Plan",
  openList: "Open the shopping list",
  openJobs: "Open the jobs",
  openStock: "Open Stock",
  openTools: "Open Tools",
};

/** Questions offered as a next step. The advisor has to understand every one of them. */
const ask = {
  add: (what: string) => `Can I add ${what}?`,
  howMany: (animals: string) => `How many ${animals} can I add?`,
  feed: (animals: string) => `What should I feed ${animals}?`,
  mates: (animals: string) => `What are good tank mates for ${animals}?`,
  care: (animals: string) => `Tell me about ${animals}`,
  breed: (animals: string) => `How do I breed ${animals}?`,
  together: (a: string, b: string) => `Can ${a} live with ${b}?`,
  remove: (what: string) => `What if I remove ${what}?`,
  plant: (plant: string) => `Will ${plant} grow in my tank?`,
  wherePlant: (plant: string) => `Where should I plant ${plant}?`,
  material: (material: string) => `Is ${material} safe in my tank?`,
  define: (term: string) => `What is ${term}?`,
  priceOf: (what: string) => `How much do ${what} cost?`,
  reading: (what: string, ppm: number) => `My ${what} is ${ppm} ppm. What should I do?`,
  holiday: "How long can fish go without food?",
  colourful: "Which colourful fish would suit my tank?",
  whatNext: "What should I add next?",
  whatPlants: "Which plants would grow well here?",
  floating: "Which floating plants would grow here?",
  bottom: "Which bottom dwellers would suit my tank?",
  algaeCrew: "Which animals would eat algae here?",
  stocked: "Is my tank overstocked?",
  status: "Is anything wrong with my tank?",
  waterChange: "How much water should I change?",
  whenFish: "When can I add fish?",
  order: "In what order should I add the animals?",
  temperature: "What temperature should my tank be?",
  parameters: "What water quality do my animals need?",
  feedAll: "How much should I feed my animals?",
  light: "How long should the light be on?",
  co2: "Do I need CO2?",
  filter: "Is my filter strong enough?",
  heater: "What size heater do I need?",
  substrate: "Which substrate suits my tank?",
  cost: "What will this tank cost?",
  running: "What does it cost to run?",
  weight: "How heavy is my tank?",
  tasks: "What do I need to do this week?",
  algae: "How do I get rid of algae?",
  lowerNitrate: "How do I lower nitrate?",
  speedCycle: "Can I speed up the cycle?",
  acclimate: "How do I introduce new fish?",
  quarantine: "Do I need a quarantine tank?",
  enough: (product: string) => `Is the ${product} enough for my tank?`,
  productIs: (product: string) => `What is ${product}?`,
};

const facts = {
  size: "Adult size",
  group: "Group size",
  temperature: "Temperature",
  ph: "pH",
  gh: "General hardness",
  minTank: "Smallest tank",
  level: "Part of the tank",
  temper: "Temperament",
  difficulty: "Care",
  height: "Height",
  growth: "Growth rate",
  light: "Light",
  co2: "CO2",
  price: "Price each",
  priceOf: (what: string) => `Price of ${what}`,
  atLeast: (count: number) => (count === 1 ? "Can live alone" : `${count} or more`),
  minTankValue: (volume: string, length: string) => `${volume}, ${length} long`,
  years: (range: string) => `${range} years`,
};

const words = {
  levels: { bottom: "bottom", mid: "middle", top: "surface" },
  temper: { peaceful: "Peaceful", "semi-aggressive": "Can be pushy", aggressive: "Aggressive" },
  difficulty: { easy: "Easy", moderate: "Needs some experience", advanced: "Difficult" },
  bands: {
    comfortable: "comfortable",
    moderate: "a sensible level",
    full: "full",
    high: "overstocked",
    severe: "badly overstocked",
  },
  co2: { "not-needed": "Not needed", helpful: "Helps", required: "Required" },
  substrate: "substrate",
  allLevels: "everywhere",
  and: " and ",
};

const common = {
  onlyIf: "Only if ",
  corrected: (names: string) => `I read that as ${names}.`,
  assumedKind: (kind: string, chosen: string) =>
    `“${cap(kind)}” could mean several species. This answer is for ${chosen}.`,
  assumedCount: (what: string) => `I’ve assumed ${what} for this answer.`,
  otherTank: (volume: string) =>
    `This estimate is for an empty ${volume} tank with your water. It doesn’t describe the tank you have open.`,
  unheatedTank: (temp: string) => `I’ve assumed an empty tank at ${temp} with no heater.`,
  /** For animals and plants that some places ban or license. */
  law: (names: string) => `Some places restrict ${names}.`,
  lawAnimals: "Check your local law before you buy, and never release them.",
  lawPlants: "Check your local law before you buy, and keep every piece out of open water.",
  notInLibrary: (word: string) => `I couldn’t find “${word}” in the library, so I left it out.`,
};

const animals = {
  yes: (what: string, one: boolean) => `Yes, ${what} ${one ? "fits" : "fit"}.`,
  more: (count: number, name: string) => `${count} more ${name}`,
  makes: (total: number) => `That makes ${total} in all.`,
  yesWait: (problem: string) => `Not yet. ${problem}`,
  possibleCare: (problem: string) => `Take care. ${problem}.`,
  possible: (problem: string) => `Possible, but ${problem}.`,
  betterNot: (problem: string) => `Better not. ${problem}.`,
  /** For snails that live on algae, which runs out long before the room does. */
  hungry: (what: string) => `${what} may run out of algae to eat`,
  enoughGrazers: (what: string) => `${cap(what)} are enough for the algae in this tank.`,
  possibleFix: (fix: string) => `Yes, if you ${fix}.`,
  fixLid: "add a lid",
  fixTemperature: (to: string) => `set the temperature to ${to}`,
  fixGroup: (count: number) => `add at least ${count}`,
  no: (problem: string) => `No. ${problem}.`,
  isFull: "Your tank is already full",
  /** `more` when the count stopped before the tank was full, `later` when the water is not safe yet. */
  noTooMany: (what: string, most: number, { more, later }: { more?: boolean; later?: boolean }) =>
    `No. ${what} would be too many. ${later ? "Once your water is safe, you" : "You"} could add ${more ? "at least" : "up to"} ${most}.`,
  noRoom: (what: string) => `There is not enough room for ${what}`,
  already: (what: string) => `You already have ${what}.`,
  planned: (what: string) => `Yes. Your plan already has ${what}.`,
  alreadyDetail: (total: number) => `That’s at least the ${total} you asked about.`,

  cycling: "The filter is still building up the bacteria that break down waste",
  cyclingThen: (what: string) => `Then you could add ${what}.`,
  toxins: (reading: string) => `Your last test showed ${reading}`,
  toxinsDetail: "Wait until ammonia and nitrite have both read zero for a week.",
  toxin: (toxin: Toxin, ppm: string) => `${ppm} ppm ${toxins[toxin]}`,
  notYet: (problem: string) => `Do not add any yet. ${problem}.`,
  testFirst: (missing: readonly Toxin[]) =>
    bothToxins(missing)
      ? `Before you add any, test for ${toxinNames(missing)}. Both should read zero.`
      : `Before you add any, test for ${toxinNames(missing)} too. It should read zero.`,

  water: (values: string, many: boolean) => `Your water (${values}) suits ${many ? "them" : "it"}.`,
  waterValues: (temp: string, ph: string, gh: string) => `${temp}, ${ph} and ${gh}`,
  neighboursEach: "They should get along with each other.",
  neighbours: "They should get along with your other animals.",
  split: (weeks: number) =>
    `Add them in two groups ${weeks} weeks apart, so the filter can catch up.`,
  alternatives: (names: string) => `${cap(names)} would suit this tank better.`,

  fineAlone: (animals: string) => `${cap(animals)} do well without others of their kind.`,
  least: (what: string) => `Keep at least ${what} together.`,
  most: (what: string) => `Up to ${what}.`,
  mostMore: (more: string, total: number) => `Up to ${more}, for a total of ${total}.`,
  onceSafe: (what: string) => `Once your water is safe, you could add up to ${what}.`,
  mostNone: (reason: string) => `None. ${reason}.`,
  mostAtLeast: (what: string) => `Your tank has room for at least ${what}.`,
  noMore: (problem: string) => `No more. ${problem}.`,
  mostSmallGroup: (most: number, group: number) =>
    `Only ${most} would fit, and they need a group of at least ${group}.`,
  limit: (what: string) => `The limit is ${what}, with no room left for other animals.`,
  company: (animals: string, group: number) => `Keep ${animals} in groups of at least ${group}.`,
  roomEmpty: "It depends on the species. Here are some examples for your tank.",
  roomFor: (percent: number) =>
    `There’s room. Your tank is about ${percent}% stocked. Stay below about 90% to leave some room to spare.`,
  roomTight: (percent: number) =>
    `Little room remains. Your tank is about ${percent}% stocked. The limit is 100%.`,
  roomNone: (percent: number) => `No room for more. Your tank is about ${percent}% stocked.`,
  roomExample: (what: string, percent: number) =>
    `${cap(what)} would bring your stocking level to about ${percent}%.`,
  roomNotCount: "How many depends on the species. Larger animals usually make more waste.",

  /** For "will he eat them", where a yes would say that he will. */
  togetherCalm: (some: string, last: string) => `${cap(some)} and ${last} should get along.`,
  togetherYes: (a: string, b: string) => `Yes, ${a} and ${b} should get along.`,
  /** They suit each other, but the last test found ammonia or nitrite. */
  togetherLater: (a: string, b: string) =>
    `${cap(a)} and ${b} should get along once the water is safe.`,
  togetherMaybe: (problem: string) => `With care. ${problem}.`,
  /** They suit each other. What stands in the way is this tank or who else lives in it. */
  togetherNotHere: (problem: string) => `They get along, but not in this tank. ${problem}.`,
  togetherBut: (problem: string) => `They get along, but check your tank first. ${problem}.`,
  togetherSelfYes: (animals: string, group: number) =>
    `Yes, ${animals} like company. Keep at least ${group}.`,
  togetherSelfAlone: (animals: string) =>
    `Yes, ${animals} tolerate each other, though they do not need company.`,
  sharedWater: (temp: string, ph: string) => `Water at ${temp} and ${ph} suits them all.`,
  inThisTank: (problem: string) => `There’s another issue in your tank. ${problem}`,
  settled: (animals: string) => `${cap(animals)} should get along with your other animals.`,

  removeFine: (what: string) => `You can take out ${what} without causing new problems.`,
  notHere: (animals: string) => `There are no ${animals} in this tank.`,
  tankHas: (what: string) => `You have ${what}.`,
  solves: (problem: string) => `This would resolve the problem “${problem}”.`,
  leftover: (what: string, group: number) =>
    `That would leave ${what}, too few for a group. They need at least ${group}.`,
  rehomeFirst: (animals: string) => `Start with the ${animals}.`,
  rehomeNone: "None of them needs to go.",
  rehomeNext: (animals: string) => `Then the ${animals}.`,
  rehomeAlso: (animals: string) => `Then the ${animals}. They need more room too.`,
  rehomeEnough: "After that, look at the tank again before anyone else goes.",
  rehomeThenCheck: "Watch the others for a few weeks, and test the water weekly.",
  rehomeLeaves: (percent: number) => `Without them, your tank would be about ${percent}% stocked.`,
  rehome: "Give them to another keeper or a shop that takes fish. Never release them.",

  swapYes: (from: string, to: string) => `Yes, you can swap ${from} for ${to}.`,

  whyNothing: "I found no reason to rule it out.",
};

const suggest = {
  have: (animals: string) => `You already have a match: ${animals}.`,
  lid: "Cover your tank first. They can jump out.",
  haveDetail: "I found no other match for your tank as it is.",
  headline: (names: string) => `Consider ${names}.`,
  headlineOne: (name: string) => `I’d suggest ${name}.`,
  apart: "These are ideas for another tank. They don’t suit the animals that live in yours.",
  matesHeadline: (animals: string, names: string) => `For ${animals}, consider ${names}.`,
  full: "Don’t add more animals. Your tank is full.",
  fullDetail: (percent: number) =>
    `Your tank is about ${percent}% stocked. You’d need to rehome some animals before adding others.`,
  none: "I couldn’t find a match for your tank as it is.",
  best: {
    easiest: (animals: string) => `${cap(animals)} are the easiest of these.`,
    cheapest: (animals: string) => `${cap(animals)} cost the least of these.`,
    smallest: (animals: string) => `${cap(animals)} are the smallest of these.`,
  },
  onceSafe: "These would suit your tank once the water is safe.",
  withShrimp: "Almost every fish eats baby shrimp. Dense moss lets some of the young survive.",
  noneDetail: "Try changing one preference or adapting your tank to the animal’s needs.",
  complete: (what: string, group: number) =>
    `Add ${what} first to bring the group up to its minimum of ${group}.`,
  pick: (p: { what: string; traits: string; price: string; percent: number }) =>
    `${cap(p.what)}: ${p.traits}. About ${p.price} in total, and a stocking level of about ${p.percent}%.`,
  lookFor: "Tell me your preferred colour, budget or where you’d like the fish to swim.",
  traits: {
    size: (size: string) => `${size} long`,
    level: {
      bottom: "usually near the bottom",
      mid: "usually in the middle",
      top: "usually near the surface",
    },
    everywhere: "found throughout the tank",
    lowerHalf: "in the lower half of the tank",
    upperHalf: "in the upper half of the tank",
    lively: "lively",
    calm: "calm",
    algae: "algae eater",
    snails: "snail eater",
    prolific: "quick to multiply",
    shrimpSafe: "safe with shrimp",
  },
};

const plants = {
  count: (count: number, name: string) => n(count, `${name} plant`),
  portions: (count: number, name: string) => `${n(count, "portion")} of ${name}`,
  yes: (plant: string) => `Yes, ${plant} should grow well in your tank.`,
  maybe: (plant: string, problem: string) => `Possible, but ${plant} ${problem}.`,
  no: (problem: string) => `No. ${problem}.`,
  needs: {
    light: (need: string) => `needs ${need} light`,
    co2: "needs injected CO2",
    room: "grows too tall for this tank",
    water: "needs different water conditions",
  },
  /** For "why won't it carpet", when the tank lacks something the plant needs. */
  failing: (plant: string, needs: string) => `${cap(plant)} ${needs}. That may be why.`,
  lightLow: (need: string, have: string) =>
    `It needs ${need} light. Your light is ${have}. In too little light, it grows thin and loses its lower leaves.`,
  lightOk: (need: string, have: string) =>
    need === have
      ? `Your ${have} light is what it needs.`
      : `Your light is ${have}, but ${need} light is enough.`,
  lightStrong:
    "Give it some shade under taller plants or wood. In strong light, algae collect on slow-growing leaves.",
  co2Required: "It rarely survives without injected CO2. Your plan doesn’t include it.",
  co2Helpful: "Without injected CO2, it grows more slowly and less densely.",
  co2None: "It does not need added CO2.",
  tooTall: (height: string, water: string) =>
    `It grows to at least ${height}, but the water in your tank is only ${water} deep.`,
  tabs: (substrate: string) =>
    `Your ${substrate} has no nutrients for the roots. Every few months, push a fertiliser tablet (root tab) into the substrate beside the roots.`,
  rich: (substrate: string) => `The roots get nutrients from your ${substrate}.`,
  water: (values: string) => `Your water suits it: ${values}.`,
  size: (height: string, growth: string) =>
    `It grows ${height} tall. Its growth rate is ${growth}.`,
  uptake: "It takes up a lot of nutrients, which helps keep nitrate and algae down.",
  growth: { slow: "slow", medium: "medium", fast: "fast" },
  levels: { low: "low", medium: "medium", high: "high" },

  where: {
    foreground: (plant: string) => `Plant ${plant} at the front.`,
    midground: (plant: string) => `Plant ${plant} in the middle of the tank.`,
    background: (plant: string) => `Plant ${plant} at the back.`,
    floating: (plant: string) => `Let ${plant} float at the surface.`,
    hardscape: (plant: string) => `Fix ${plant} to wood or rock. Do not bury it.`,
  },

  needSoil: (plant: string) =>
    `Yes, ${plant} grows best in nutrient-rich substrate or with root tabs.`,
  needNoSoil: (plant: string) => `No, ${plant} does not need a rich substrate.`,
  needCo2: (plant: string) => `Yes, ${plant} needs injected CO2.`,
  needNoCo2: (plant: string) => `No, ${plant} grows without added CO2.`,
  feedsBy: {
    roots: "It takes up nutrients through its roots.",
    "water-column": "It takes up nutrients from the water, so you can use liquid fertiliser.",
    both: "It feeds through roots and leaves.",
  },

  removed: (plant: string) => `You can take out ${plant} without harm to the animals.`,
  removedNitrate: (before: string, after: string) =>
    `I’d expect nitrate to rise by about ${after} ppm a week instead of ${before} ppm.`,
  removedSame: "I’d expect the other plants to take up the extra nitrate.",
  notHere: (plant: string) => `There is no ${plant} in this tank.`,

  suggest: (names: string) => `These would grow well here: ${names}.`,
  pick: (p: { name: string; traits: string; price: string }) =>
    `${cap(p.name)}: ${p.traits}. About ${p.price} each.`,
  traits: {
    light: (level: string) => `${level} light`,
    noCo2: "no added CO2",
    co2: "benefits from injected CO2",
    height: (height: string) => `${height} tall`,
    fast: "grows fast and uses up nitrate",
    slow: "grows slowly and needs little trimming",
    tough: "tough enough for fish that nibble",
  },
  basis: (light: string, co2: boolean) =>
    `I’ve allowed for ${light} light, ${co2 ? "injected CO2" : "no injected CO2"}, your water and your animals.`,
  /** House plants that shops sell beside the real ones. */
  drowns: (plant: string) => `No. ${cap(plant)} is a land plant and rots under water.`,
  rootsOnly: (plant: string) =>
    `Only its roots. ${cap(plant)} rots if its leaves stay under water.`,
  liveUnder: (names: string) => `These live under water: ${names}.`,
  none: "I couldn’t find a plant that matches your request and suits your tank.",
  noneLight: (light: string) =>
    `Your light is ${light}. More light calls for more CO2, or algae can take over.`,
};

/** Which values a material moves. An answer names only those. */
type Moved = "both" | "ph" | "hardness";
const movedNames: Record<Moved, string> = {
  both: "pH and hardness",
  ph: "pH",
  hardness: "hardness",
};

const materials = {
  yes: (name: string) => `Yes, you can use ${name} in this tank.`,
  no: (name: string) => `No. Keep ${name} out of the water.`,
  /** For "is it bad for them", where a yes means harm. */
  harmful: (name: string) => `Yes. Keep ${name} out of the water.`,
  harmsHard: (name: string) =>
    `Yes. ${cap(name)} would harden the water. Your animals prefer soft water.`,
  harmless: (name: string) => `No. You can use ${name} in this tank.`,
  care: (name: string) => `Only in the right form. ${cap(name)} can be safe with care.`,
  hardens: (name: string) =>
    `No. ${cap(name)} would harden the water. Your animals prefer soft water.`,
  shifts: {
    raises: (name: string, moved: Moved) =>
      `You can, but ${name} would slowly raise ${movedNames[moved]}.`,
    lowers: (name: string, moved: Moved) =>
      `You can, but ${name} would slowly lower ${movedNames[moved]}.`,
  },
  effectNone: (name: string) => `No, ${name} would not change your pH or hardness.`,
  effectUp: (name: string, moved: Moved) => `Yes, ${name} would raise ${movedNames[moved]}.`,
  effectDown: (name: string, moved: Moved) =>
    `Yes, ${name} would lower ${movedNames[moved]} a little.`,

  raises: {
    both: "As it dissolves, pH and hardness rise slowly. This happens faster in soft or acidic water.",
    ph: "It raises pH slowly and leaves hardness alone.",
    hardness: "As it dissolves, hardness rises slowly. pH stays about the same.",
  },
  lowers: {
    both: "It lowers pH and hardness a little over time.",
    ph: "It lowers pH a little over time and leaves hardness alone.",
    hardness: "It lowers hardness a little over time and leaves pH alone.",
  },
  tannins: {
    light: "It tints the water slightly.",
    heavy: "It turns the water the colour of tea.",
  },
  neutral: "It does not change pH or hardness.",
  limits: (animals: string, highs: readonly string[], now: string) =>
    `Your water is at ${now}. The upper ${highs.length === 1 ? "limit" : "limits"} for ${animals} ${highs.length === 1 ? "is" : "are"} ${highs.join(" and ")}.`,
  roomToSpare: (now: string) =>
    `At ${now} your animals have room for a small rise. Test your water every two weeks at first.`,
  alreadyHard: "It barely dissolves in your hard water, so pH and hardness change very little.",
  suitsHard: "That suits your animals, which come from hard water.",
  prep: "Before it goes in",
  avoid: "When to leave it out",
  best: (text: string) => `Best used for: ${text.charAt(0).toLowerCase()}${text.slice(1)}`,
  metalsAndShrimp: (animals: string) =>
    `Even very low levels of dissolved metals can kill invertebrates. Your ${animals} would be among the first affected.`,
  neutralInstead: (names: string) =>
    `${cap(names)} would look similar without changing pH or hardness.`,
  takenAs: (word: string, material: string) =>
    `I’ve assumed the ${word} is made of ${material.replace(/ ornaments?$/, "")}. If it’s something else, include the material in your question.`,
  unknown: "It depends on what it is made of.",
  unknownDetail:
    "Glass, glazed ceramic, slate, hard plastic and stainless steel are usually safe. Copper, brass, lead and unsealed limestone often cause problems.",
  vinegar:
    "Test the stone with vinegar. Fizzing suggests that it contains lime. Even if it doesn’t fizz, soak it in a bucket of water for two weeks and check whether the water gets harder.",
};

const walstad = {
  method: "The Walstad method pairs a thin, covered soil bed with dense planting.",
  book: "In Ecology of the Planted Aquarium, Diana Walstad explains how growing plants help clean the water. Many absorb ammonium through their leaves before bacteria turn it into nitrite and then nitrate.",
  layers: (soil: string, cap: string) =>
    `One option is ${soil} of unfertilised potting soil under ${cap} of coarse sand.`,
  amount: (soil: string, cap: string) =>
    `A level bed like this would take about ${soil} of soil and ${cap} of sand in your tank.`,
  current: (soil: string, cap: string) =>
    `At the depths in your plan, you need about ${soil} of soil and ${cap} of sand.`,
  existing: "Leave the bed in your filled tank alone. Adding fresh soil can release ammonia.",
  planned:
    "Your plan uses a different bed. Set up the soil and cap before you add water or animals.",
  covered: "Your plan already includes a soil layer. Leave the cap intact when you trim plants.",
  digging: (who: string) => `Your ${who} can dig through the cap and expose the soil.`,
  sparse:
    "Your plan needs more plants for this method. Cover most of the bed from day one, including fast-growing stems.",
  dense:
    "Your plan calls for dense planting. Watch for fresh growth before relying on the plants to take up waste.",
  filter: "Keep gentle filtration and surface movement, especially while plants settle in.",
  air: "Some lightly stocked tanks run without a filter. A gentle ripple helps oxygen enter the water at night. The filter bacteria can take up waste if plant growth slows.",
  changes:
    "Growing plants can keep nitrate low. Keep testing and changing water, especially as fresh soil settles.",
  wait: "Keep animals out and skip ammonia doses while fresh soil settles.",
  tests:
    "Fresh soil can release ammonia. Test ammonia and nitrite daily and change water as needed. Never dose ammonia with animals present.",
  stock:
    "Keep only a few animals. Wait at least two weeks after filling, until plants are growing and ammonia and nitrite stay at zero. Check the cycle before adding animals.",
};

const substrate = {
  best: (name: string) => `${cap(name)} suits this tank best.`,
  keep: (name: string) => `Keep the ${name}. It suits your tank.`,
  forAnimals: (name: string, animals: string) => `${cap(name)} is the best choice for ${animals}.`,
  sifters: (animals: string) =>
    `${cap(animals)} sift the substrate, the material on the bottom of your tank. Choose fine, smooth grains to protect their mouths.`,
  coarse: (name: string, grain: string) =>
    `Grains of ${name} can be up to ${grain} across. Coarse grains wear down the sensitive whiskers around the mouth, called barbels.`,
  rooted: (names: string) => `Give ${names} nutrients at the roots.`,
  rootedTabs: "In plain sand, add fertiliser tablets (root tabs) every few months.",
  rootedSoil: "A nutrient-rich soil feeds them for the first year or so.",
  softAnimals: "Your animals prefer soft water. Choose a substrate that won’t raise hardness.",
  hardAnimals: "Your animals prefer hard water. Avoid soil that lowers pH.",
  neutral: "It leaves pH and hardness alone.",
  current: (name: string) => `You have ${name} now.`,
  forPlants: (name: string) => `${cap(name)} is best for rooted plants.`,
  keepForPlants: (name: string) => `Keep the ${name}. It’s best for rooted plants.`,
  sandPatch: (animals: string) =>
    `${cap(animals)} prefer fine sand. Give them a patch of it at the front.`,
  fresh:
    "Never add fresh aquarium soil while animals are in your tank. It releases ammonia for weeks.",
  swapSlow:
    "Replace the substrate in sections over two or three weeks. This gives the filter time to replace the bacteria lost with the old substrate.",
  price: (name: string, price: string) => `Enough ${name} for this tank costs about ${price}.`,
  amount: (litres: string, kg: string) => `You need about ${litres}, which weighs ${kg}.`,
  amountDetail: (front: string, back: string) =>
    `The substrate will be ${front} deep at the front and ${back} deep at the back.`,
  depth: (range: string) => `Aim for a depth of ${range}.`,
  depthNow: (front: string, back: string) =>
    `Your plan allows for ${front} at the front and ${back} at the back.`,
  depthRooted: (depth: string) => `Allow at least ${depth} where rooted plants grow.`,
  depthSifters: (depth: string) => `Animals that burrow like at least ${depth} of fine sand.`,
  depthGas:
    "Fine sand can turn black and smell bad beneath the surface if it’s too deep. Stir it occasionally or use a shallower layer.",
  soilYes: "Yes, aquarium soil is worth using for these plants.",
  soilNo: "No, you don’t need aquarium soil.",
  soilNoDetail: "Your plants can grow without a nutrient-rich substrate.",
};

const light = {
  hours: (range: string) => `${range} hours a day.`,
  hoursNow: (hours: number) => `Your light is set to ${n(hours, "hour")} a day.`,
  hoursLong: "Longer days help algae grow more than they help your plants.",
  hoursShort: "That is a little short for the plants, though it does no harm.",
  hoursNew:
    "For the first three weeks, keep the light on for 6 hours a day. New plants can’t use more light yet.",
  timer: "Use a timer to switch the light on and off at the same times each day.",
  night: "No, switch the light off at night. Fish need the dark to rest.",
  nightOff: "Yes. Fish need the dark to rest.",
  enough: (have: string) => `Yes, your ${have} light is enough.`,
  tooLow: (have: string) => `No, your ${have} light is too weak for some of your plants.`,
  tooHigh: (have: string) => `Your ${have} light is stronger than these plants can use.`,
  noPlants: "With no plants in your tank, you can choose the light you prefer.",
  needs: (plants: string, level: string) =>
    `${cap(plants)}: ${level} light, the most any of your plants need.`,
  amount: (lumens: string, par: string) =>
    `Look for about ${lumens} lumens, or ${par} PAR at the plants.`,
  capped:
    "Without added CO2, keep the light at medium or lower. Stronger light helps algae more than your plants.",
  algaeRisk: "Without added CO2, strong light gives algae a head start.",
  shade: "Floating plants provide shade and take up nitrate.",
};

const co2 = {
  no: "No, your plants grow without added CO2.",
  noPlants: "No. Added CO2 is for plants, and your tank has none.",
  yes: (plants: string) => `Yes. Without injected CO2, ${plants} will not last.`,
  have: "With injected CO2 planned, aim for 20 to 30 mg per litre during lighting hours.",
  target: "Aim for 20 to 30 mg per litre of CO2 while the light is on.",
  helpful: (plants: string) => `${cap(plants)} would grow faster and fuller with injected CO2.`,
  strongLight:
    "With strong light, you need enough CO2 to match. Otherwise, dim the light to limit algae.",
  limit: (comfort: number, danger: number) =>
    `Fish are comfortable up to about ${comfort} mg per litre of CO2. Above ${danger} mg per litre, they’re in danger.`,
  slowly:
    "Raise CO2 over several days. Watch your fish. If any gasp at the surface, turn off CO2 and add air.",
  checker: "A drop checker shows the CO2 level from one to three hours ago.",
  timing:
    "Start CO2 one to two hours before the light comes on. Stop it an hour before the light goes off.",
  effort:
    "Injecting CO2 costs more. You’ll need more fertiliser and more frequent trimming. Skip it if you want less work.",
};

const filter = {
  cleanLater: "Not today, unless the flow has dropped. Its bacteria are needed right now.",
  enough: "Yes, the planned filter is strong enough.",
  weak: "No, the filter in your plan is a little too weak.",
  needsMore: "Yes. The filter in your plan is a little too weak.",
  strong: "The current is stronger than your animals prefer.",
  gentleEnough: "The current is not too strong for your animals.",
  twoFine: "Yes, though the filter in your plan is enough on its own.",
  oneEnough: "No, the filter in your plan is enough on its own.",
  none: "Your animals need a filter. Your plan doesn’t include one.",
  flow: (times: string, range: string) =>
    `Aim to circulate ${times} times your tank’s volume each hour. Look for a filter rated at ${range}.`,
  perHour: (range: string) => `${range} an hour`,
  now: (turnover: string, flow: string) =>
    `Your filter circulates ${turnover} times your tank’s volume per hour, about ${flow} an hour.`,
  real: (percent: number) =>
    `With the filter material in place, expect about ${percent}% of the flow shown on the label.`,
  needs: {
    gentle: "Your animals need no more than a gentle current.",
    community: "That is the usual rate for a community tank.",
    messy: "Choose the next filter size up. Your animals produce a lot of waste.",
    "high-tech": "Injected CO2 has to reach every leaf, which takes more flow.",
    stream: "Your animals come from fast streams and need a strong current.",
  },
  choose: (name: string) => `${cap(name)} would suit this tank.`,
  wrongSize: (type: string) => `No. ${cap(type)} filters aren’t made for a tank of this size.`,
  price: (price: string) => `It costs about ${price}.`,
  night: "No. Keep the filter running day and night. Its bacteria need flowing water to survive.",
  offFor: "Not more than a few hours. The filter’s bacteria need flowing water to survive.",
  clean: "Rinse media in old tank water when flow slows, usually every 4 to 8 weeks.",
};

const heater = {
  tooWeak: (watts: number) => `No, ${watts} W is too weak for this tank.`,
  enough: (watts: number) => `Yes, ${watts} W is enough for this tank.`,
  tooStrong: (watts: number) => `${watts} W is stronger than this tank needs.`,
  notTooStrong: (watts: number) => `No, ${watts} W is not too much for this tank.`,
  useTwo: (watts: number, count: number) =>
    `Yes, if you use ${count} heaters rated at ${watts} W each.`,
  better: (size: string) => `${size} would suit it.`,
  size: (what: string) => `${what}.`,
  watts: (count: number, watts: number) =>
    count === 1
      ? `One ${watts} W heater`
      : `${cap(["", "one", "two", "three", "four"][count] ?? String(count))} ${watts} W heaters`,
  lift: (target: string, room: string, needed: number) =>
    `You’ll need about ${needed} W to keep the water at ${target} when the room drops to ${room}. That includes extra power to warm the tank after a water change.`,
  two: "Two smaller heaters are safer than one large one, in case a thermostat sticks.",
  lid: (percent: number) => `A lid would cut the heat loss by about ${percent}%.`,
  none: "You can leave the heater out.",
  noneFor: (animals: string) => `${cap(animals)} do well without a heater.`,
  notWithout: "No, this tank needs a heater.",
  noneDetail: (range: string) =>
    `A heated room keeps the water within the range they need (${cap(range)}).`,
  yes: "Yes, this tank needs a heater.",
  yesDetail: (animals: string, low: string) => `${cap(animals)}: ${low} or warmer.`,
  planned: "Your plan already includes a heater.",
  running: (watts: number) => `Over a year, the heater draws about ${watts} W on average.`,
  thermometer: "Check the water with a separate thermometer. Do not rely on the heater dial.",
};

const air = {
  yes: "Yes. An air stone moves the surface and brings in oxygen.",
  has: "Your plan already includes an air stone.",
  wastesCo2: "Yes, but only at night. By day it drives off the CO2 you inject.",
  /** For "can I turn it off at night". */
  off: "Only if your filter ripples the surface. Oxygen is lowest just before the lights come on.",
  offNot: "No. Keep it on until ammonia and nitrite both read zero.",
  valve: "Keep the pump above the water line, or fit a check valve in the airline.",
  price: (price: string) => `An air pump costs about ${price}.`,
};

const temperature = {
  set: (temp: string) => `Set it to ${temp}.`,
  keep: (temp: string) => `Keep it at ${temp}. That suits everything here.`,
  range: (range: string) => `Your animals and plants share a range of ${range}.`,
  limits: (low: string, high: string) =>
    `${cap(low)} (lower limit) and ${high} (upper limit) determine this range.`,
  noOverlap: "No single temperature suits all of them.",
  noOverlapDetail: (warm: string, warmMin: string, cool: string, coolMax: string) =>
    `${cap(warm)} (${warmMin} minimum) and ${cool} (${coolMax} maximum) need different temperatures.`,
  fine: (temp: string) => `Yes, ${temp} is fine for this tank.`,
  tooWarm: (temp: string) => `${temp} is too warm for this tank.`,
  tooCold: (temp: string) => `${temp} is too cold for this tank.`,
  tooWarmFor: (animals: string, max: string) => `${cap(animals)}: ${max} or cooler.`,
  tooColdFor: (animals: string, min: string) => `${cap(animals)}: ${min} or warmer.`,
  fineFor: (temp: string, animals: string) => `${temp} suits ${animals}.`,
  slowly: (step: string) => `Change the water temperature by no more than ${step} an hour.`,
  coolFirst: "Add air first, then cool the water slowly.",
  empty: (temp: string) => `Start at ${temp}, which suits most tropical fish.`,
  warmLife:
    "At the cooler end of the range, the water holds more oxygen and your animals tend to live longer.",
};

const water = {
  names: {
    ph: "pH",
    gh: "general hardness",
    kh: "carbonate hardness",
    tempC: "temperature",
  },
  /** With a value: "a pH of 8.2". */
  valued: {
    ph: (value: string) => `a pH of ${value}`,
    gh: (value: string) => `general hardness of ${value}`,
    kh: (value: string) => `carbonate hardness of ${value}`,
    tempC: (value: string) => `a temperature of ${value}`,
  },
  ppm: (value: number) => `${value} ppm`,
  allGood: "Those readings are fine.",
  /** The value in the question is fine, but the last test found ammonia or nitrite. */
  fineBut: (readings: string) => `That is fine, but your last test showed ${readings}.`,
  /** For "is my ammonia ok". */
  levelOk: (toxin: Toxin) => `Yes. Your last test showed 0 ppm ${toxins[toxin]}.`,
  /** For questions about the last test on record: "is my water safe". */
  lastFine: "Your last test shows no problems.",
  notSafe: (readings: string) => `Not safe. Your last test showed ${readings}.`,
  noTest: "There’s no recent water test to go by.",
  testAll:
    "Test for ammonia, nitrite, nitrate and pH, and save the results in the water section of Plan.",
  testMeans:
    "Ammonia and nitrite should both read zero. Clear water can still hold too much of either.",
  /** Zeros in a tank without animals or with a filter that is still new. */
  unproven: "Not yet. Zeros alone don’t show that the filter is ready.",
  noNitrate: "There may be little waste, or plants may be taking up ammonium before nitrate forms.",
  nearlyProven: "Nitrate can come from filter bacteria or from your tap water.",
  filterWorks: "Zero ammonia and nitrite readings show your filter is keeping up.",
  changeNow: (percent: number, litres: string) =>
    `Change ${percent}% of the water today, about ${litres}.`,
  changeRepeat: (everyDays: number) =>
    `Do the same ${howOften(everyDays)} until nitrate is down to the target. Several moderate changes are gentler on fish than one large change.`,
  /** For "and how often", after an answer that told how much to change today. */
  changeUntilZero: "Test every day, and change the same again until both read zero.",
  changeAgain: (everyDays: number) =>
    `Do the same ${howOften(everyDays)} until nitrate is down to the target.`,
  changeOnceThen: (routine: string) => `After today, ${midCase(routine)}`,
  actNow: "Act now.",
  actToday: "Act today.",
  harmful: (toxin: Toxin) => `High ${toxins[toxin]} can kill your animals. Act now.`,
  meaning: "What the readings mean",
  lowKh: "Carbonate hardness is low, so pH could fall without warning.",
  cycleAtWork: "These readings are part of cycling as your filter bacteria build up.",
  cycleAnimals: (percent: number, litres: string) =>
    `If animals are in the tank, change ${percent}% of the water today, about ${litres}.`,
  cycleAnimalsBind: "If animals are in the tank, bind the ammonia before changing any water.",
  cycleDaily:
    "Test every day while animals are in the tank. Never add ammonia with animals present.",
  cycleEmpty: "Test every two days. Add more ammonia only after it falls below 0.5 ppm.",
  withAnimals: "If animals are in the tank",
  withoutAnimals: "If the tank has no animals",

  bindFirst: "Add a conditioner that binds ammonia before you change any water.",
  smallChanges: (percent: number, litres: string) =>
    `Then change ${percent}% of the water at a time, about ${litres}, several times today. One large change could raise pH and make the ammonia toxic.`,

  ammoniaHarm: (value: string, free: string, ph: string, temp: string, harm: number) =>
    `Your ammonia reading of ${value} is dangerous. At ${ph} and ${temp}, I estimate ${free} ppm is in the toxic form. Harm starts at ${harm} ppm.`,
  ammoniaMild: (value: string, free: string, ph: string) =>
    `Your ammonia reading is ${value}. Aim for zero. At ${ph}, I estimate ${free} ppm is in the toxic form, so you have time to act.`,
  nitriteHarm: (value: string) =>
    `Your nitrite reading is ${value}. It should be zero. Nitrite stops the blood carrying oxygen.`,
  salt: (grams: number, litres: string) =>
    `Plain salt protects gills from nitrite. For ${litres}, dissolve ${grams} g before adding it. After a water change, replace only the proportion of salt lost.`,
  bindIfHigh: (ppm: number) =>
    `If ammonia is ${ppm} ppm or more, add a conditioner that binds it before you change any water. Your pH is below 7, so a large change could make it toxic.`,
  saltNot: (names: string) =>
    `Salt can shield fish from nitrite, but it can harm ${names}. Rely on water changes here.`,
  yourPlants: "your plants",
  nitrate: (value: string, limit: number) =>
    `Your nitrate reading of ${value} is above the target of ${limit} ppm.`,
  nitrateOk: (value: string) => `Nitrate of ${value} is fine.`,
  feedLessNow: "Feed less until ammonia and nitrite both read zero.",
  feedNothing: "Stop feeding for a day or two. Healthy fish cope easily.",
  /** For "do I need to stop feeding". */
  stopFeeding: "Yes, for a day or two. Healthy fish cope easily.",
  keepFeeding: "No need. Your last test showed no ammonia or nitrite.",
  retestDaily:
    "Test ammonia and nitrite daily. Wait until both read zero for a week before adding animals.",
  testToo: (missing: readonly Toxin[]) =>
    `Test for ${toxinNames(missing)} as well. Ammonia and nitrite should both read zero.`,
  notWithAmmonia: "Do not raise the pH now. It makes ammonia more toxic.",
  raiseLater: "Once ammonia reads zero, you can raise carbonate hardness slowly, and pH follows.",
  lessAcid: "Do not raise pH while ammonia is present. Higher pH makes ammonia more toxic.",
  addAir: "Add air. Low oxygen and these toxins make each other more harmful.",
  cause:
    "Common causes include a new or recently cleaned filter, excess food, a dead animal or adding too many animals at once.",
  within: (value: string) => `${cap(value)} suits everything you keep.`,
  below: (value: string, animals: string, limit: string) =>
    `${cap(value)} is too low for ${animals}. The minimum is ${limit}.`,
  above: (value: string, animals: string, limit: string) =>
    `${cap(value)} is too high for ${animals}. The maximum is ${limit}.`,
  khLow: (value: string) =>
    `Yours is ${value}. Aim for at least 4 dKH unless your animals need lower carbonate hardness.`,
  steady: "A steady value matters more than a perfect one. Change it slowly, over a week or more.",

  windowHeadline: (ph: string, gh: string, temp: string) => `Aim for ${ph}, ${gh} and ${temp}.`,
  windowEmpty: "Choose your animals to see which water conditions suit them all.",
  nowFits: (values: string) => `Your water is at ${values}, which suits all of them.`,
  sets: (name: string, low: string, high: string) =>
    low === high
      ? `${cap(name)}: both limits from ${low}.`
      : `${cap(name)}: lower limit from ${low}, upper limit from ${high}.`,
  limits: "Which species set the limits",
  clash: (name: string, low: string, min: string, high: string, max: string) =>
    `No shared ${name} range (${min} minimum for ${low}, ${max} maximum for ${high}).`,
  estimated: (which: string) => `${which} Test your water to be sure.`,
  bacteria: (nitrate: number) =>
    `Keep ammonia and nitrite at zero and nitrate below ${nitrate} ppm.`,
  suits: (name: string, value: string) => `Your ${name} is ${value}, which suits this tank.`,
  suitsNot: (name: string, value: string) =>
    `Your ${name} is ${value}, which does not suit this tank.`,
  leaveIt: (name: string, value: string) =>
    `Your ${name} already suits your tank at ${value}. Leave it as it is.`,
  /** When a change would lead further away from what the animals need. */
  wrongWay: {
    raise: (name: string, value: string) =>
      `Your ${name} is ${value}, already high for this tank. Do not raise it.`,
    lower: (name: string, value: string) =>
      `Your ${name} is ${value}, already low for this tank. Do not lower it.`,
  },
  changeAnyway: "If you still want to change it",
  shouldBe: (range: string) => `Aim for ${range}.`,

  how: {
    ph: {
      raise: "Raise carbonate hardness, and pH follows.",
      lower: "For a lasting change, mix in pure water to lower carbonate hardness first.",
    },
    kh: {
      raise: "Use baking soda for a measured rise, or crushed coral for a slow one.",
      lower: "Mix pure water into your water changes.",
    },
    gh: {
      raise: "Use an aquarium mineral mix that raises general hardness (GH).",
      lower: "Mix pure water into your water changes.",
    },
  },
  slowRise:
    "Crushed coral or aragonite in the filter lifts pH and both kinds of hardness slowly and is hard to overdo.",
  perDay: "Raise hardness by no more than one or two degrees a day.",
  gentleDrop: "After that, wood, peat or leaf litter lower the pH gently.",
  noAcid:
    "Do not use acid or water from a household softener. Acid leaves the hardness where it was, and softeners add salt.",
  raiseKh: (grams: string) =>
    `To raise carbonate hardness by one degree in your tank, dissolve ${grams} g of baking soda first.`,
  raiseGh: (grams: string) =>
    `To raise general hardness by one degree in your tank, use ${grams} g of mineral mix.`,
  lowerHardness: (ro: string, change: string, from: string, to: string) =>
    `To go from ${from} to ${to} over the next few weeks, use ${ro} of pure water per ${change} of replacement water.`,

  rises: (perWeek: string, planted: boolean) =>
    `${planted ? "After your plants take up their share, " : ""}I’d expect nitrate from animal waste to rise by about ${perWeek} ppm a week.`,
  risesNot: "Your plants take up about as much nitrate as your animals make.",
  tapNitrate: (value: number) => `Your tap water already contains ${value} ppm of nitrate.`,
  contributors: (names: string, percent: number) =>
    `${cap(names)} make about ${percent}% of the waste.`,
  lowerNitrate: "Water changes can lower nitrate. Feeding less can slow the build-up.",
  nitrateWhy: "Animal waste and leftover food turn into nitrate.",
  whereFrom: "Where it comes from",
  tapTooHigh:
    "Tap water alone won’t meet your nitrate target. Mix in pure water or use nitrate-removing resin.",
  tapFloor: (value: number) =>
    `Water changes can’t bring nitrate below the ${value} ppm in your tap water.`,
  tapMix: (share: number, result: number) =>
    `Mix pure water into each water change. With ${share}% pure water, the mix has about ${result} ppm. Add minerals back.`,
  tapResin:
    "Or run tap water through a nitrate-removing resin first. Ordinary carbon filters let nitrate through.",
  tapSuits: "Your tap water suits this tank.",
  tapChoose:
    "Choose animals that suit your tap water, or mix in pure water to lower carbonate hardness first.",
  tapRaise:
    "Choose animals that suit your tap water, or raise both kinds of hardness with crushed coral or aquarium minerals.",
  tapDiffers:
    "Test the tank as well. Soil, wood and carbon dioxide can make it differ from the tap.",
  tapAmmonia:
    "Ammonia in tap water usually comes from chloramine. Use a conditioner labelled for chloramine.",
  noPhProduct: "No. The effect of pH products rarely lasts, and the swings stress fish.",
  feedLess: "Feed a little less. It’s the quickest way to slow the rise in nitrate.",
  fastPlants: "Add fast-growing stem plants or floating plants. They can take up nitrate quickly.",

  changeWeekly: (percent: number, litres: string) =>
    `Change ${percent}% every week, about ${litres}.`,
  changeTwice: (percent: number, litres: string) =>
    `Change ${percent}% twice a week, about ${litres} each time.`,
  changeRoutine: "As a routine:",
  /** For a filter that is starting up without animals. */
  changeCycling:
    "Usually not needed yet. Change half if nitrite reaches the top colour of your test.",
  changeNotEnough: (percent: number) =>
    `Water changes can’t keep up with a stocking level of ${percent}%. Rehome some animals first.`,
  changeSettles: (value: number) =>
    `With these water changes, nitrate should settle at about ${value} ppm.`,
  changeCo2:
    "With strong light and injected CO2, change half the water each week to reset fertiliser levels.",
  changeHow: (temp: string, step: string) =>
    `Your tank is at ${temp}. Bring the new water to within ${step} of that temperature.`,
  changeTreat: {
    chlorine: "Add a dechlorinator to the new water first. Your tap water contains chlorine.",
    chloramine:
      "Use a conditioner labelled for chloramine. Your tap water contains chloramine, and leaving it to stand overnight won’t remove it.",
    unknown:
      "Use a dechlorinator that treats both chlorine and chloramine. It’s unclear which is in your tap water.",
    none: "Your tap water is untreated, so no dechlorinator is needed.",
  },
  changeTooMuch: (percent: number) =>
    percent >= 100
      ? "Avoid changing all the water at once."
      : `Only change ${percent}% at once in an emergency.`,
  changeTooMuchDetail:
    "For a large water change, match the temperature, pH and hardness. If it’s been a long time since the last change, make several smaller changes to avoid shocking your fish.",
  changeOk: (percent: number) => `Yes, ${percent}% is fine.`,
  changeOver:
    "This nitrate estimate assumes a fully stocked tank and normal feeding. Test every week or two and adjust your water changes.",
};

const testsAtZero = (missing: readonly Toxin[]): string =>
  `${toxinNames(missing)} ${bothToxins(missing) ? "both test" : "also tests"} at zero`;

const cycle = {
  ready: "Now. Your latest readings suggest the filter is keeping up.",
  /** A tank without animals makes no ammonia, so readings of zero say little. */
  readyEmpty: "Now, if the filter has cleared a test dose of ammonia.",
  readyIf: (missing: readonly Toxin[]) => `Now, if ${testsAtZero(missing)}.`,
  cycled: "Yes. Your latest readings suggest the filter is keeping up.",
  cycledEmpty: "Yes, if the filter has cleared a test dose of ammonia.",
  cycledIf: (missing: readonly Toxin[]) => `Yes, if ${testsAtZero(missing)}.`,
  readyDetail:
    "Add animals in small groups two to four weeks apart. Test for ammonia and nitrite after each group.",
  notNow: (problem: string) => `Not yet. ${problem}`,
  after: (weeks: string) => `About ${weeks} after you start the filter.`,
  wait: (weeks: string) =>
    `Not yet. A new filter takes about ${weeks} to build up helpful bacteria.`,
  left: (weeks: string) => `Probably in about ${weeks}.`,
  waitMore: (weeks: string) => `Not yet. Your filter probably needs about ${weeks} more.`,
  soon: "Soon. Check ammonia and nitrite to see if your filter is ready.",
  weeks: (low: number, high: number) => (low === high ? n(low, "week") : `${low} to ${high} weeks`),
  proof: (animalsIn: boolean) => (animalsIn ? filterProofLive : filterProof),
  peak: (ammonia: string, nitrite: string) =>
    `Expect ammonia to peak near ${ammonia} ppm and nitrite near ${nitrite} ppm on the way.`,
  seed: "Used filter material from a healthy tank can shorten cycling to one or two weeks.",
  day: (day: number) => `This is day ${day}.`,
  /** For animals that wait longer than the filter does, counted from the day the filter starts. */
  onDay: (animals: string, day: number) => `Around day ${day} for the ${animals}.`,
  readyAround: (day: number) => `Your filter may be ready around day ${day}.`,
  /** A reading is null when nobody tested for it recently. */
  lastTest: (ammonia: string | null, nitrite: string | null) =>
    ammonia !== null && nitrite !== null
      ? `Your latest readings are ${ammonia} ppm ammonia and ${nitrite} ppm nitrite.`
      : ammonia !== null
        ? `Your latest ammonia reading is ${ammonia} ppm. There is no recent nitrite reading.`
        : `Your latest nitrite reading is ${nitrite} ppm. There is no recent ammonia reading.`,
  noTest:
    "There’s no recent ammonia or nitrite test on record. Test for both and save the results.",
  order: (first: string) => `Start with ${first}.`,
  orderWeek: (week: number, animals: string) => `Week ${week}: ${animals}.`,
  orderEmpty: "Choose your animals to see which to add first.",
  orderWhy:
    "Small groups give the filter bacteria time to handle more waste. Shy animals can settle in before bolder ones claim space.",
  steps: "With no animals present, add ammonia until the filter clears 2 ppm a day.",
  faster: "Yes. Move used filter media over from a healthy tank.",
  established:
    "A filter can lose its bacteria if you wash the media under the tap or replace it all at once. A long power cut or medicine can do the same.",
};

const health = {
  spreads: "Yes, it can spread. Assume every animal that shared the water was exposed.",
  spreadsNot: "No. It doesn’t spread between animals, but the cause can affect them all.",
  /** How soon to act, at the end of a headline that names the problem. */
  when: {
    now: "act now",
    "act-today": "act today",
    "act-this-week": "act this week",
    watch: "there is no rush",
  },
  act: (name: string, when: string) => `${cap(name)}: ${when}.`,
  /** For "is it bad?", by how soon to act. */
  harm: {
    "act-today": "Yes. It can harm your animals, so act today.",
    "act-this-week": "It can be if you leave it, so act this week.",
    watch: "Not right away, but keep an eye on it.",
  },
  /** For "will he die", by how soon to act. */
  outlook: {
    "act-today": "I can’t say for sure. Acting today gives the best chance.",
    "act-this-week": "It isn’t certain, but many get through this if you act this week.",
    watch: "It’s unlikely from this alone. Keep an eye on it.",
  },
  looksLike: (name: string, when: string) => `This looks most like ${name}. ${cap(when)}.`,
  /** For "is it an emergency", by how soon to act. */
  urgent: {
    now: "Yes. Act now.",
    "act-today": "Yes. Act today.",
    "act-this-week": "Not today, but don’t leave it longer than this week.",
    watch: "No. There is no rush.",
  },
  harmless: "No. It does your animals no harm.",
  looksOf: (name: string, signs: string) => `This is how ${name} looks: ${signs}.`,
  watchFor: (signs: string) => `Watch for ${signs}.`,
  treatAll: "Yes. Every animal that shared the water was exposed.",
  treatOne: "Usually only the ill one, in a separate tank if you can.",
  /** Fish medicines harm amphibians, so none of the records about fish apply to them. */
  amphibian: "Test the water and its temperature today. Then ask a vet who treats amphibians.",
  amphibianCool: (now: string, range: string) =>
    `Bring the water to ${range} slowly. The tank is set to ${now}.`,
  amphibianMedicine: "Give no fish medicine. Many of them harm amphibians.",
  eaten: (hunt: string) => `Most likely eaten. ${hunt}.`,
  suspect: (hunt: string) => `Most likely this: ${hunt}.`,
  doNow: "What to do now",
  why: "Why it happens",
  next: "What to do next",
  seeVet: "When to see a vet",
  signs: (signs: string) => `Signs to look for: ${signs}.`,
  several: "This could be several things. Check the water first.",
  unclear: "The cause isn’t clear yet. Check the water first.",
  /** Ammonia or nitrite in the last test, for an animal that looks ill. */
  known: (readings: string) => `Your last test showed ${readings}, which could be the cause.`,
  /** For a person who felt a shock or a tingle. */
  shock: "Keep your hands out of the water and stay away from the tank.",
  shockPower: "Turn off the breaker only if you can do so safely from a dry place.",
  testFirst: "Test for ammonia and nitrite, and check the temperature.",
  changeSome: (litres: string) => `Change 25% of the water, about ${litres}.`,
  changeWhy: "This often helps, even if you can’t test.",
  addAir: "Point the filter outlet at the surface or add an air stone.",
  noMedicine: "Do not add medicine until you know what you are treating.",
  takeOut: "Take out the dead animals first. They foul the water.",
  describe:
    "Describe what you see, such as white spots, torn fins, fast breathing or loss of appetite.",
  vet: "If it does not improve in two or three days, ask a vet who treats fish.",
  vetSoon: "Contact a vet who treats fish today if the fish gets worse or more than one is ill.",
};

const algae = {
  headline: "Algae need light and nutrients. Cut back on both to slow their growth.",
  harmless: "Most algae are harmless to fish. Too much light or fish food can help them grow.",
  lessLight: (to: number, from: number) =>
    `Cut daily lighting from ${from} to ${to} hours for two or three weeks.`,
  clean: "Take out what you can by hand, then change a third of the water.",
  lessFood: "Feed a little less. Uneaten food helps algae grow.",
  morePlants: "Add fast-growing plants. They take up nutrients before algae can use them.",
  eaters: (names: string) =>
    `${cap(names)} would help to keep it down in this tank, but they do not solve the cause.`,
  looks: [
    { label: "Black or grey tufts", id: "black-beard-algae" },
    { label: "Brown dust", id: "diatoms-brown-algae" },
    { label: "Long green threads", id: "hair-algae" },
    { label: "Slimy sheets that smell", id: "cyanobacteria" },
    { label: "Green spots on the glass", id: "green-spot-algae" },
    { label: "Green water", id: "green-water" },
  ],
};

const lid = {
  needed: (animals: string) => `Cover your tank. ${cap(animals)} can jump out.`,
  optional: "A lid is optional. None of your animals are known to jump.",
  has: "Your plan includes a lid.",
  hasNot: "Your plan doesn’t include a lid.",
  saves: "A lid also keeps heat in and slows evaporation, which cuts the running cost.",
  gap: "Leave a small gap for air, and wipe condensation off so that light still gets through.",
  floaters: "Drips from a lid can rot floating plants, so tilt it a little.",
};

type Period = "month" | "year";

const cost = {
  setup: (total: string) => `About ${total} to set up, with everything in your plan.`,
  running: (total: string, period: Period) => `About ${total} a ${period} to run.`,
  food: (animals: string, price: string, period: Period) =>
    `Food for ${animals} costs about ${price} a ${period}.`,
  foodKeeps: "Buy small tubs. Dry food can start to lose freshness about two months after opening.",
  item: (label: string, price: string, period?: Period) =>
    `${label}: about ${price}${period ? ` a ${period}` : ""}.`,
  line: (label: string, price: string) => `${label}: ${price}.`,
  largest: "What costs most",
  saving: "Ways to spend less",
  alsoMonthly: (total: string) => `Running it adds about ${total} a month.`,
  power: (kwh: number) => `It uses about ${kwh} kWh a month, mostly for heat and light.`,
  each: (what: string, price: string, many: boolean) =>
    `${cap(what)} ${many ? "cost" : "costs"} about ${price}.`,
  toBuy: (total: string) => `Allow about ${total} for everything you still need.`,
  shopping: "Shopping list",
  nothingToBuy: "You already have everything in your plan.",
  /** `price` stands behind what to ask for: "Heater, 100 W: $20 to $35". */
  shoppingItem: (label: string, price: string) => `${label}: ${price}.`,
  shoppingMore: (count: number) => `${n(count, "more thing")} on the full list in Plan.`,
  shopsVary: "Prices are typical for shops in the US and vary with size and season.",
};

const feeding = {
  portion: (grams: string, pinches: number) =>
    `about ${grams} g of dry food daily, ${pinches < 1 ? "less than half a small pinch" : `or ${n(pinches, "small pinch", "small pinches")}`}`,
  fryFood:
    "Start with infusoria or a fine powdered food. Larger fry can take newly hatched brine shrimp.",
  /** Fry and young fish eat for their size today, so the answer says which size it means. */
  young: {
    growing: (length: string) =>
      `That is for young fish about ${length} long. Split it between two or three small meals.`,
    fry: (length: string) =>
      `That is for fry about ${length} long. Split it between three to five tiny meals, every day.`,
  },
  all: (portion: string) => `In total, allow ${portion}.`,
  often: "Feed adult fish once a day, or split the food into two small meals.",
  oftenFor: {
    usual: (animals: string) => `Feed ${animals} once a day, or split it into two small meals.`,
    several: (animals: string) => `Feed ${animals} several small meals a day.`,
    betta: (animals: string) =>
      `Feed ${animals} once or twice a day, only what they eat in about a minute.`,
    goldfish: (animals: string) => `Feed ${animals} one or two small meals a day, plus greens.`,
    predator: (animals: string) =>
      `Feed ${animals} a proper meal once or twice a week, with days between.`,
  },
  everyOther: "Healthy adult fish can usually manage. Young fish and fry need food every day.",
  whatForAll: (rows: string) => `Give each kind its own food: ${rows}.`,
  yesToday: (portion: string) => `Yes, as usual: ${portion}.`,
  little: "Feed once a day. Offer only what your animals can eat in two minutes.",
  overfed: "Remove leftover food with a net. Then test for ammonia and nitrite.",
  twoMinutes: "Stop while they are still interested. Everything should be gone within two minutes.",
  bottom: (animals: string) =>
    `${cap(animals)} need their own sinking food. Leftovers from above are not enough.`,
  grazers: (animals: string) =>
    `${cap(animals)} also need greens, such as algae wafers or blanched courgette.`,
  variety: "Offer frozen or live food once or twice a week.",
  fast: "A day without food each week does healthy fish no harm.",
  foods: (animals: string, foods: string) => `Feed ${animals} ${foods}.`,
  moreFoods: (foods: string) => `They also eat ${foods}.`,
  diet: {
    herbivore: "They eat mostly plants and algae. Make greens the main part of their diet.",
    omnivore: "They eat both plant and animal food, so mix the two.",
    carnivore: "They eat meat, so choose a food with plenty of protein.",
    detritivore: "They eat dead leaves, leftovers and the thin film that grows on surfaces.",
    "filter-feeder": "They strain fine particles from the water and starve in a very clean tank.",
  },
  amount: (animals: string, count: number, portion: string) =>
    `${cap(animals)} ${count === 1 ? "needs" : "need"} ${portion}.`,
  whose: {
    growing: (count: number, names: string) => `${count} young ${names}`,
    fry: (count: number, name: string) => `${count} ${name} fry`,
  },
  amphibianAmount:
    "Feed adults two or three times a week, as much as they eat in two to three minutes.",
  grazerAmount:
    "Add a small piece two or three times a week, and take out what is left the next day.",
  sinking: "Use food that sinks, and drop it in after the others have eaten.",
  atNight: "Feed them as soon as the light goes off. They’re active in the dark.",
};

const care = {
  breedingLevel: {
    easy: "They breed readily in a home tank.",
    moderate: "They breed in a home tank with some preparation.",
    advanced: "They are difficult to breed in a home tank.",
    "not-in-aquaria": "They do not breed in home aquariums.",
  },
  /** How they lay, and who looks after the eggs. */
  breedingMethod: {
    livebearer: "They give birth to live young that swim at once.",
    "egg-scatterer": "They scatter their eggs and leave them. Most parents eat the eggs they find.",
    "plant-spawner": "They lay their eggs among plants or on leaves, and do not guard them.",
    "substrate-spawner": "They lay on a stone, a leaf or the floor, and guard the eggs.",
    "cave-spawner": "They lay in a cave, and a parent guards the eggs.",
    mouthbrooder: "A parent carries the eggs and young in its mouth.",
    "bubble-nester": "The male builds a nest of bubbles at the surface and guards the eggs.",
    annual: "They lay in the ground. The eggs need weeks or months in damp peat before they hatch.",
    "egg-carrier": "The female carries the eggs under her body until they hatch.",
    "egg-layer": "They lay eggs, often on glass, plants or other surfaces.",
    varies: "How they breed differs within the group.",
  },
  breeding: {
    easy: (animals: string) => `${cap(animals)} breed readily, often without any help.`,
    moderate: (animals: string) => `${cap(animals)} can be bred at home with some preparation.`,
    advanced: (animals: string) => `${cap(animals)} are difficult to breed at home.`,
    "not-in-aquaria": (animals: string) => `${cap(animals)} do not breed in home aquariums.`,
  },
  homes: "Find homes for the young before you start.",
  size: (animals: string, size: string) => `${cap(animals)} grow to about ${size}.`,
  notInBowl: (needs: string) => `No. ${needs}`,
  lifespans: "It depends on the species. Here are some examples.",
  longest: (animals: string, years: string) =>
    `Of the animals in your tank, ${animals} live longest, ${years} on average.`,
  minTank: (animals: string, volume: string, length: string) =>
    `${cap(animals)} need a tank of at least ${volume}, at least ${length} long.`,
  roomForAll: "Yes, your tank is big enough for all your animals.",
  roomNeeded: (volume: string, length: string) =>
    `For all of them, at least ${volume} and ${length} long.`,
  roomTooSmall: (animals: string) => `No, your tank is too small for ${animals}.`,
  bigEnough: (fits: boolean, animals: string) =>
    `Your tank is ${fits ? "big enough" : "too small"} for ${animals}.`,
  tankFits: "Yours is large enough.",
  tankNearly: "Yours is a little smaller, which is close enough.",
  tankTooSmall: "Yours is too small for them.",
  /** Small fish in a tank that is small even for them: what Stock calls possible with care. */
  bigEnoughWithCare: (animals: string) => `Possible with care. Your tank is small for ${animals}.`,
  oneSmallGroup:
    "Keep only one small group and few other animals. Less water fouls sooner, so do not skip a water change.",
  lifespan: (animals: string, years: string) => `${cap(animals)} live ${years} on average.`,
  livesLonger: "Clean water, the right temperature and company make the most difference.",
  water: (animals: string, values: string) => `${cap(animals)} need ${values}.`,
  waterSuits: (values: string) => `Your water is at ${values}, which suits them.`,
  waterDoesNot: (values: string) => `Your water is at ${values}, which does not suit them.`,
  temper: {
    peaceful: (animals: string) => `${cap(animals)} are peaceful.`,
    "semi-aggressive": (animals: string) => `${cap(animals)} can be pushy.`,
    aggressive: (animals: string) => `${cap(animals)} are aggressive.`,
  },
  /** From 1, hardly moves, to 5, never still. */
  activity: [
    (animals: string) => `${cap(animals)} hardly move for most of the day.`,
    (animals: string) => `${cap(animals)} are calm and move slowly.`,
    (animals: string) => `${cap(animals)} are moderately active.`,
    (animals: string) => `${cap(animals)} are lively.`,
    (animals: string) => `${cap(animals)} are very active and need room to swim.`,
  ],
  liveliest: (animals: string) => `Your ${animals} are the most active.`,
  calmest: (animals: string) => `Your ${animals} are the calmest.`,
  nips: "They nip fins, so keep them away from slow fish with long fins.",
  territorial: "They defend a territory, so give them space and hiding places.",
  habitat: (animals: string, things: string) => `${cap(animals)} like ${things}.`,
  likes: {
    cover: "places to hide",
    sand: "fine sand",
    shade: "tea-coloured water",
    air: "well-aerated water",
    lid: "a closed lid",
    wood: "wood to rasp",
    digging: "a soft bed to dig in",
    low: "a gentle flow",
    moderate: "a moderate flow",
    high: "a strong current",
  },
  origin: (animals: string, place: string) =>
    `Where ${animals} live in the wild: ${place.replace(/\.$/, "")}.`,
  scientific: (name: string) => `The scientific name is ${name}.`,
  overview: {
    easy: (animals: string) => `${cap(animals)} are easy to keep.`,
    moderate: (animals: string) => `${cap(animals)} are for keepers with some experience.`,
    advanced: (animals: string) => `${cap(animals)} are difficult to keep.`,
  },
  notSaid: (animals: string) =>
    `I couldn’t find an exact answer. This is what the library says about ${animals}.`,
  kept: (what: string) => `You have ${what}.`,
  inThisTank: (verdict: string) => `In your tank: ${midCase(verdict)}`,
  food: (foods: string) => `Feed them ${foods}.`,
};

const compare = {
  better: (name: string) => `${cap(name)} would suit this tank better.`,
  either: (a: string, b: string) => `Both suit this tank equally well: ${a} and ${b}.`,
  neither: (a: string, b: string) => `Neither ${a} nor ${b} suit this tank as it is.`,
  word: (term: string, definition: string) => `${term}: ${midCase(definition)}`,
  dependsOn: (a: string, b: string) => `The choice between ${a} and ${b} depends on what you need.`,
  row: (label: string, a: string, x: string, b: string, y: string) =>
    `${label}: ${lower(x)} for ${a}, ${lower(y)} for ${b}.`,
  bestFor: (name: string, text: string) => `${cap(name)}: best for ${midCase(text)}`,
  drawback: (text: string) => `Drawbacks: ${midCase(text)}`,
  leaveOut: (name: string) => `When to leave out ${name}`,
  hardness: "Effect on hardness",
  tannins: "Colour in the water",
  effect: { raises: "raises it", neutral: "none", lowers: "lowers it" },
  stain: { none: "none", light: "a slight tint", heavy: "a strong tint" },
};

const status = {
  overstocked: (percent: number) =>
    `Your tank is overstocked. The estimated stocking level is ${percent}%.`,
  notOverstocked: (percent: number, band: string) =>
    `Your tank isn’t overstocked. At about ${percent}%, the stocking level is ${band}.`,
  biggest: (animals: string) => `${cap(animals)} contribute most to your stocking level.`,
  share: (animals: string, percent: number) => `${animals} (${percent}%)`,
  messiest: (animals: string, percent: number) =>
    `Your ${animals} make the most waste, about ${percent}% of it.`,
  messToo: (animals: string, percent: number) => `${cap(animals)} make about ${percent}%.`,
  limit: "Aim to stay below about 90% to leave a margin if you miss a water change.",
  relieve: "Rehome some animals or fit a stronger filter. Until then, change more water.",
  toxic: "Your last water test showed ammonia or nitrite. Address that first.",
  problems: (count: number) =>
    count === 1 ? "One thing needs your attention." : `${count} things need your attention.`,
  fine: "I found no problems with your plan.",
  moodDoubt: (problem: string) => `Probably not as well as they could be. ${problem}`,
  looksLow: (problem: string) => `Take it seriously. ${problem}`,
  moodFine: "Nothing in your tank speaks against it. Watch how they swim and eat.",
  moodWater: "The water harms them today.",
  moodSmall: (animals: string) => `The tank is too small for ${animals}.`,
  moodTight: (animals: string) => `The tank is small for ${animals}, so they need extra care.`,
  moodOldWater: "The water is due for a change.",
  moodRoom: (volume: string) => `Plan a move to a tank of at least ${volume}.`,
  moodSigns: "Signs of stress",
};

const contents = {
  animals: (names: string, volume: string, planned: boolean) =>
    `${planned ? "Your plan has" : "You have"} ${names} in about ${volume} of water.`,
  none: (volume: string, planned: boolean) =>
    `${planned ? "Your plan has" : "You have"} about ${volume} of water and no animals yet.`,
  plants: (names: string) => `Your plants are ${names}.`,
  noPlants: "You haven’t added any plants here.",
  filter: {
    sponge: "Your filter is a sponge filter.",
    hob: "Your filter hangs on the back of the tank.",
    internal: "Your filter is an internal filter.",
    canister: "Your filter is a canister.",
    matten: "Your filter is a mat filter.",
    sump: "Your filter is a sump.",
    none: "You have no filter.",
  },
  heater: (temperature: string) => `Your heater is set for ${temperature}.`,
  noHeater: "You have no heater.",
  age: (weeks: number) => `You started the tank ${n(weeks, "week")} ago.`,
};

const tasks = {
  due: (count: number) => `${n(count, "job")} for this week.`,
  planned: "Nothing is due yet. These jobs start when your tank is running.",
  nothingDue: "Nothing is due this week.",
  sample: "This is a sample tank, so no jobs are due.",
  task: (title: string, minutes: number, frequency: string) =>
    `${title}: ${n(minutes, "minute")}, ${frequency}.`,
  week: "Jobs for this week",
  time: (minutes: number) => `Allow about ${n(minutes, "minute")} a week.`,
  more: (count: number) => `${n(count, "more job")} ${count === 1 ? "is" : "are"} listed in Plan.`,
};

const legal = {
  restricted: (names: string) => `Not everywhere. Some places restrict ${names}.`,
  none: (names: string) => `The library lists no ban on ${names}.`,
  unknown: "The library does not cover that. Ask your local authority.",
  check: "This is not a full list. Ask your local authority before you buy.",
  release: "Never put animals or plants from a tank into open water. Many places forbid it.",
};

/** Things people pour in to cure or protect their animals. */
const medicines = {
  copper: (animals: string) => `No. Copper can kill ${animals}.`,
  copperApart: "Only in a separate treatment tank. Copper also harms plants and filter bacteria.",
  salt: (names: string) => `Not in this tank. Salt can harm ${names}.`,
  saltShort:
    "Only as a short treatment, once you know which illness it is. Healthy tanks need none.",
  saltUse: "Use plain salt without additives, and follow the label.",
  apart: "Treat a sick fish in a separate tank, so the medicine never reaches the others.",
  which: "Only once you know what you are treating. The wrong medicine can do harm.",
  notCovered: (name: string) =>
    `The library does not cover “${name}”. Check its label before you use it.`,
  label: (animals: string) => `Check the label for copper first. It can kill ${animals}.`,
  delicate: (animals: string) =>
    `${cap(animals)} react badly to some medicines. Ask a vet who treats fish about the dose.`,
  /** In place of a figure from the library. */
  peroxide: "Only on patches of algae, and with care. It can harm sensitive fish and some mosses.",
  peroxideMix: "Never mix it with liquid carbon.",
  labelAmount: "Use the amount on the label.",
  labelDose: "Follow the label, or ask a fish vet for the dose.",
  /** For a remedy by its name, which the library has no record of. */
  planaria: "Not with snails or fish in the tank, unless its label says that it is safe for them.",
  lookFor: (illness: string) => `Look for a medicine that names ${illness} on its label.`,
  apartFor: (illness: string, animals: string) =>
    `Treat ${illness} in a separate tank. Many medicines kill ${animals}.`,
  mixing: "No. Use one medicine at a time, unless its label or a fish vet says otherwise.",
  mixingWhy: "Never add a second medicine to correct the first.",
  carbonOut: "Leave carbon out throughout treatment. It removes medicine from the water.",
  carbonBack: "Check the label for the length of treatment. Add fresh carbon when treatment ends.",
  planariaSnails: "Fenbendazole and betel nut, which many of them contain, can kill snails.",
  planariaLabel: "Choose a treatment made for shrimp tanks. Follow the label.",
  oneAtATime: "Use one product at a time, take out activated carbon and add air.",
};

/** Things with a brand on them. They are examples of what shops sell, so no answer calls one the best. */
const products = {
  /** `name` arrives as "the Fluval 307" for gear and "API General Cure" for a bottle or a food. */
  notTooStrong: (name: string) => `No, ${name} is not too strong for this tank.`,
  enough: (name: string) => `Yes, ${name} is strong enough for this tank.`,
  tooWeak: (name: string) => `No, ${name} is too weak for this tank.`,
  tooStrong: (name: string) => `${cap(name)} is stronger than this tank needs.`,
  someFit: (names: string) => `Based on the figures on the box, consider ${names} for your tank.`,
  bothFit: (names: string) => `Either would do for this tank: ${names}.`,
  noneFits: (names: string, two: boolean) =>
    `${two ? "Neither" : "None"} of these suits this tank: ${names}.`,
  betterFit: (name: string) => `${cap(name)} suits this tank better.`,
  lineFits: (names: string, many: boolean) =>
    many ? `These sizes suit this tank: ${names}.` : `${cap(names)} is the size for this tank.`,
  lineNone: (brand: string) => `I found no suitable size from ${brand} in the library.`,
  rated: (name: string, flow: string) => `${cap(name)} is rated at ${flow} an hour.`,
  ratedHere: (flow: string, times: string) =>
    `The rated flow is ${flow} an hour. That’s ${times} times your tank’s volume.`,
  eachRated: (name: string, flow: string, times: string, fit: string) =>
    `${cap(name)}: ${flow} an hour, ${times} times your tank’s volume. ${fit}`,
  fits: {
    weak: "That is too weak for this tank.",
    good: "That is enough for this tank.",
    strong: "That is more than this tank needs.",
  },
  noFlow: "The library has no flow rate for it.",
  aim: (range: string) => `For this tank, look for ${range} an hour on the box.`,
  claim: (range: string) => `The maker’s claim: for tanks of ${range}.`,
  claimUpTo: (most: string) => `The maker’s claim: for tanks of up to ${most}.`,
  sizeYes: (name: string) => `Yes, ${name} is made for a tank of this size.`,
  sizeNo: (name: string) => `No, ${name} isn’t made for a tank of this size.`,
  madeLarger: (name: string) => `${cap(name)} is made for larger tanks.`,
  noHeater: (name: string) => `The size is right, but ${name} may come without a heater.`,
  tooLong: (name: string) => `No, ${name} is too large for this tank.`,
  tooShort: (name: string) => `${cap(name)} leaves the ends of this tank dark.`,
  tooTall: (name: string) => `${cap(name)} is taller than your water is deep.`,
  chloramine: "Take care. Your tap water has chloramine, which needs a stronger conditioner.",
  /** What its material does to the animals here. */
  clash: {
    unsafe: (name: string) => `No. ${cap(name)} is not safe in a tank with animals.`,
    raises: (name: string, animals: string) =>
      `Take care. ${cap(name)} raises pH or hardness, and ${animals} prefer soft water.`,
    lowers: (name: string, animals: string) =>
      `Take care. ${cap(name)} lowers pH or hardness, and ${animals} need hard water.`,
  },
  calm: "Turn the flow down, or aim the outlet at the glass, so that the fish can rest.",
  sameLine: (names: string) => `For a better fit in the same range, consider ${names}.`,
  watts: (needed: number) => `This tank needs about ${needed} W in a cold room.`,
  wattsMany: (count: number, each: number) =>
    `It takes ${count} heaters of ${each} W to warm a tank of this size evenly.`,
  several: (count: number, name: string) =>
    `${cap(name)} suits this tank if you use ${count} of them.`,
  spare: "With two, the tank stays warm if one of them fails.",
  tooHot: "If its thermostat sticks, a heater this strong can overheat the water.",
  severalSizes: (name: string, watts: number) =>
    `${cap(name)} comes in several sizes. Choose about ${watts} W.`,
  lightLength: (name: string, length: string) =>
    `${cap(name)} comes in several lengths. Choose the one for ${length}.`,
  lightEnough: (name: string) => `Yes, ${name} is bright enough for your plants.`,
  lightWeak: (name: string) => `No, ${name} is too dim for these plants.`,
  lightStrong: (name: string) => `${cap(name)} is brighter than your plants need. Dim it.`,
  lightDimmer: (name: string) =>
    `${cap(name)} is dimmer than the light in your plan. Your plants can live with it.`,
  lightBright: (name: string) =>
    `${cap(name)} is brighter than a tank without plants needs. Strong light feeds algae.`,
  lightFish: (name: string) => `Yes, ${name} is bright enough to see your animals.`,
  kitSize: (name: string, volume: string) =>
    `${cap(name)} is a tank of its own. It holds ${volume}.`,
  kitYes: (animals: string, volume: string) =>
    `Yes, ${animals} can live in it. It holds ${volume}.`,
  kitCare: (animals: string, volume: string) =>
    `With care. It holds ${volume}, which is small for ${animals}.`,
  kitNo: (animals: string, least: string) => `No. ${cap(animals)} need at least ${least}.`,
  kitGroup: (least: string) => `Keep at least ${least} together. They need company.`,

  harms: (name: string, victims: string) => `No. ${cap(name)} can harm ${victims}.`,
  harmsHere: (name: string, victims: string) =>
    `Not in this tank. ${cap(name)} can harm ${victims}.`,
  mayHarm: (name: string, victims: string) => `${cap(name)} may harm ${victims}.`,
  /** For what the notes on a hide or a plant food say about an animal. */
  readFirst: (name: string, victims: string) =>
    `Take care. The notes on ${name} mention ${victims}.`,
  lessAir: (name: string) => `${cap(name)} can lower oxygen levels in your tank.`,
  unproven: (victims: string) => `Nobody has shown that it is safe for ${victims}.`,
  noHarmKnown: (victims: string) => `The library names no harm to ${victims}. Follow the label.`,
  emptyOnly: (name: string) => `No. ${cap(name)} is only for a tank without animals.`,
  beforeAnimals: (name: string) =>
    `Only before adding animals. ${cap(name)} is ammonia, which feeds the filter bacteria.`,
  usefulFor: (use: string) => `Useful for: ${use}`,
  otherJobs: "These two do different jobs.",
  sameJob: "They are the same kind of product. Compare what each one does, and its price.",
  otherIllnesses: "They treat different illnesses. Find out first what your fish has.",
  oneEnough: "One is enough. They do the same job.",
  mixUnknown: "The library says nothing about using them together. Check both labels first.",
  /** For a substance that several medicines are made of. */
  madeOf: (names: string) => `Shops sell it under names such as ${names}.`,
  underFits: (limit: string, names: string) => `For ${limit} or less, consider ${names}.`,
  underNone: (kind: string, limit: string) =>
    `The library has no ${kind} for ${limit} or less that suits this tank.`,
  notAtOnce: (name: string) => `No. ${cap(name)} does not make a new filter ready at once.`,
  safe: (name: string) => `Yes, ${name} is safe if you follow the label.`,
  /** For a medicine without an illness in the question. */
  onlyFor: (illnesses: string) => `Only for what it treats: ${illnesses}.`,
  onlyOnce: "Only once you know what the fish has. The wrong medicine can do harm.",
  treats: (name: string, illness: string) => `Yes, ${name} is sold for ${illness}.`,
  treatsNot: (name: string, illness: string) => `No, ${name} is not for ${illness}.`,
  treatsUnsure: (illness: string) => `The library does not list it for ${illness}.`,
  soldFor: (illnesses: string) => `It is sold for ${illnesses}.`,
  plants: "It can harm live plants.",
  yourPlants: "your plants",
  yourFilter: "the bacteria in your filter",
  bacteria: "It can harm the bacteria in your filter. Test for ammonia while you use it.",
  oxygen:
    "Run an air stone while using this product. The product lowers oxygen levels in the water.",
  stains: "It can stain silicone and ornaments.",
  carbon: "Remove carbon from the filter first. It takes medicine out of the water.",
  apart: "Treat the sick fish in a separate tank. That keeps the medicine away from the others.",

  dose: "Follow the label. It gives the amount for your volume of water.",
  doseWater: (volume: string) => `Base the dose on the water in your tank, about ${volume}.`,
  doseMedicine: "I don’t give doses of medicines. For a fish that is very ill, ask a fish vet.",
  doseFood: "Give only what they eat in two minutes.",

  foodTooBig: (animals: string) => `No. The pieces are too big for ${animals}.`,
  foodYes: (animals: string) => `Yes, ${animals} can eat it.`,
  foodSinks: (animals: string) => `Not as their main food. It sinks past ${animals}.`,
  foodFloats: (animals: string) =>
    `Not as their only food. Very little sinks far enough for ${animals}.`,
  foodTiny: (animals: string) => `No. The pieces are too small for ${animals}.`,
  foodGreens: (animals: string) => `Only as a treat. ${cap(animals)} need mostly greens.`,
  foodMeat: (animals: string) => `Not as their main food. ${cap(animals)} need more protein.`,
  foodMixed: "Alternate between two or three foods. No single food provides everything.",

  /** A model that the library does not have. */
  unknown: (brand: string) => `I don’t know that ${brand} model.`,
  depends: (brand: string) => `That depends on the ${brand} model.`,
  noRanks: "I don’t rank brands. Compare the figures on the box.",
  lookFor: {
    filter: (range: string) => `Look for a flow of ${range} an hour on the box.`,
    heater: (watts: number, count: number) =>
      `Look for ${count > 1 ? `${count} heaters of ` : ""}${watts} W on the box.`,
    light: (length: string) => `Look for one made for a tank ${length} long.`,
    kit: "Look for the volume first. It decides which fish can live in it.",
    bottle: "Check the label for ingredients and whether it’s safe for shrimp and snails.",
    food: "Look for a food that fits their mouths, with fish, insects or algae listed first.",
    other: "Check that the box says it is for freshwater aquariums.",
  },
  isA: (name: string, kind: string) => `${cap(name)} is ${kind}.`,
  kinds: {
    filter: "a filter",
    heater: "a heater",
    light: "a light",
    kit: "a tank with equipment",
    air: "an air pump",
    co2: "equipment for CO2",
    test: "a water test",
    tool: "a tool for the tank",
    conditioner: "a water conditioner",
    bacteria: "a bottle of filter bacteria",
    fertiliser: "a plant food",
    medicine: "a medicine for fish",
    food: "a food",
    media: "a filter material",
    substrate: "a substrate",
    ornament: "an ornament",
    "plastic-plant": "a plastic plant",
    "water-additive": "an additive for the water",
  },
  costs: (name: string, price: string) =>
    `${cap(name)} ${/[^su]s$/.test(name) ? "cost" : "costs"} about ${price}.`,
  examples: (illness: string, names: string) =>
    `For ${illness}, shops sell treatments such as ${names}. Follow the label.`,
  inShops: "Prices are typical for shops in the US.",
};

/** What a label in a shop stands for, where it does not name one animal. */
const labels = {
  hermit: "No. Hermit crabs live on land and drown in an aquarium.",
  hermitHome: "They need a warm, humid box with deep sand to dig in, and company.",
  algaeEater: "Ask which species it is. This label often means the Chinese algae eater.",
  algaeEaterAbout: (size: string, volume: string) =>
    `Chinese algae eaters grow to ${size} and need ${volume}. Older ones chase other fish and eat less algae.`,
  cichlids:
    "Ask which species it is. Shops group several large, aggressive cichlids under this label.",
  cichlidsAbout:
    "Most come from Lake Malawi. They need hard water, a large tank and only each other for company.",
  plecostomus: (size: string) =>
    `On a label, “plecostomus” mostly means the common pleco. It grows to ${size}.`,
  plecoSmall: (size: string) => `The bristlenose pleco stays small, at about ${size}.`,
  crab: "Ask which crab. Most crabs in shops need land, and many need some salt in the water.",
  crabLand: "In a tank filled to the top they climb out or drown.",
  crabWater: (names: string) => `${cap(names)} live fully under water.`,
  pleco: (size: string) =>
    `Ask the shop which pleco it is. Most sell the common pleco, which grows to ${size}.`,
  caughtOutside: "No. Animals from a pond or river can carry parasites into your tank.",
  caughtWhy: "Flukes and grubs travel in wild fish and in snails from ponds that birds visit.",
  caughtLaw: "Taking animals from the wild can also be against the law where you live.",
  feederFish: "Better not. Keep new fish separate at first. They can bring disease into your tank.",
  feederGrow: (size: string) => `A feeder goldfish is a young goldfish. It grows to ${size}.`,
  storageBox: "Only for a while, for example to keep a sick or new fish apart.",
  storageFood: "Use a clean, food-grade tub. About 40 L is enough for small fish.",
  storageGear: "Fit a filter. For tropical fish, add a heater too.",
  housePlant: (name: string) =>
    `Not under water. The library does not list “${name}” as a water plant.`,
  housePlantWhy: "House plants rot when their leaves stay under water.",
  housePlantRoots: "Pothos and peace lily do well with only their roots in the water.",
  scaleless: (animals: string) =>
    `Yes. ${cap(animals)} count as scaleless, and medicines harm them more easily.`,
  delicateScales: (animals: string) =>
    `The library does not list ${animals} as scaleless, but medicines can harm them easily.`,
  notScaleless: (animals: string) => `The library does not list ${animals} as scaleless.`,
  julii: "Shops often sell the three-stripe corydoras under this name. Both need the same care.",
  /** An animal of which only the last word is known: "moon crab". */
  unknownAnimal: (name: string) => `I don’t know an animal called “${name}”.`,
  unknownHint: "Ask the shop for its scientific name before you buy it.",
};

/** Where people find an animal. */
const sold = {
  chain: (animals: string) => `Most chain pet shops sell ${animals}.`,
  specialist: (animals: string) =>
    `Look for ${animals} in an aquarium shop. Chains seldom have them.`,
  order: (animals: string) => `You will probably have to order ${animals}. Few shops keep them.`,
  unknown: (animals: string) => `The library does not say who sells ${animals}.`,
  call: "Stock differs from shop to shop, so call before you go.",
  price: (animals: string, price: string) => `${cap(animals)} cost about ${price} each.`,
};

/** The calendar on the Plan page. */
const reminders = {
  calendar: "Use your calendar for reminders. I can’t send them.",
  how: "In Plan, open Jobs and choose “Add to calendar”. Open the saved file on your phone or computer.",
  again:
    "The calendar won’t update automatically. If your plan changes, add the updated file again.",
  /** The button needs dates to write, and only a tank that runs has them. */
  planned: "“Add to calendar” appears once your tank is running and the jobs have dates.",
  sample: "Set up your own tank first. This one is a sample.",
};

const tank = {
  volume: (gross: string, water: string) =>
    `Your tank holds ${gross} to the rim and about ${water} in use.`,
  size: (length: string, width: string, height: string) =>
    `Inside, your tank measures ${length} long, ${width} front to back and ${height} high.`,
  weight: (weight: string) => `Your full tank weighs about ${weight} without its stand.`,
  withStand: (weight: string) =>
    `Including the estimated weight of the stand, the total is about ${weight}.`,
  weightParts: "Both figures include the water, glass, substrate, rock and wood.",
  floor: {
    fine: "A sound floor carries that without trouble.",
    "place-well": "On a wooden floor, place it across the joists and against a load-bearing wall.",
    "get-advice": "On a wooden floor, ask a structural engineer before you fill it.",
  },
};

const general = {
  covered: (title: string) => `The guide “${title}” covers this.`,
  near: (title: string) => `I couldn’t find an exact answer. The closest guide is “${title}”.`,
  unknown: "The library does not cover that.",
  unknownHint: "Try naming the animal, plant, material or symptom.",
  bestFor: (text: string) => `Best for ${midCase(text)}`,
  help: "Ask about your tank. I’ll use its size, water, plants and animals in my answers.",
  helpWith: [
    "How many animals or plants you can add.",
    "Which animals get along, and what to add next.",
    "Whether a rock, piece of wood or ornament is safe.",
    "What a water test means and what to do about it.",
    "What might be wrong with a fish or plant.",
    "Feeding, water changes, equipment and costs.",
  ],
  attention: (problem: string) => `Check this first. ${problem}.`,
  marine: "No. They need salt water. Waterline covers freshwater tanks only.",
  marineWhy:
    "Marine animals live in salt water. Moving them to fresh water can cause osmotic shock, harm from a sudden change in salt content.",
};

/** What Ask says when it has to ask back, and to questions that need no library. */
/** The first sentences in `basics` that lean on a yes, for a question put the other way round: "is tap water bad". */
const alone = {
  fertiliserSafe: "It’s safe in small doses. Shrimp do best with one that is low in copper.",
  skipFeeding: "One day a week without food does healthy adults no harm.",
  fakePlants: "They’re fine if they’re soft. A sharp plastic plant can tear long fins.",
  hose: "A hose works if you put conditioner in first and match the temperature.",
  tapWater: "It’s fine with conditioner. Chlorine in tap water harms fish and filter bacteria.",
  rainWater: "It’s fine if it’s clean and mixed with tap water. On its own, it lacks minerals.",
  mixing: "Fish get along if their size, temperament and water needs match.",
  electricity:
    "Faulty equipment can give a shock. Use a socket with electric shock protection (RCD or GFCI).",
  children: "It suits children if an adult looks after it. Fix the stand to the wall.",
  quarantine: "Keep new fish apart for 30 days. They can carry illness without showing any signs.",
  usedFilter:
    "It works if that tank is healthy. Its bacteria help your filter break down waste sooner.",
  drowning: "Fish suffocate when the water holds too little oxygen.",
  plantOxygen: "Plants give off oxygen while the light is on. In the dark, they use it up.",
};

const replies = {
  unsure: "I’m not sure what you mean.",
  unsureHint: "Pick a question below, or name the animal, plant or sign you mean.",
  whichAnimal: "Which animal do you mean?",
  whichPlant: "Which plant do you mean?",
  whichValue: "Which value do you mean?",
  nameIt: (example: string) => `Name it in your question, for example “${example}”`,
  thanks: "You’re welcome. Ask me anything else about your tank.",
  offTopic: "I only know about freshwater aquariums.",
  app: "Change your tank in its setup, animals in Stock and water tests in Plan.",
  cannotSee: "I can’t see your fish. Compare it with the animals in the Library, or ask the shop.",
};

/** First sentences for the questions in src/advisor/basics.ts. The library says the rest. */
const basics = {
  cleanTank: "Change a quarter of the water, wipe the glass and siphon the bottom.",
  rockAmount: "There is no set weight. Leave about a third of the view open.",
  floorOld: "Stand it against a load-bearing wall, across the joists, and ask a builder first.",
  bedroom: "Expect a soft hum. A canister filter is a quiet choice.",
  co2Away: "Dim the light to 50% for 6 hours a day. Then plants need less CO2.",
  soapIn: "Change half the water now, and put fresh activated carbon in the filter.",
  powerBack: "Rinse the filter in tank water, warm the tank slowly and test for ammonia.",
  soilAge: "After one to two years it stops holding pH down. Root tabs keep plants fed.",
  soilRinse: "Only if the maker recommends it. Many soils go in dry.",
  bedEasier: "Sand. Waste stays on top, so you can hover the siphon over it.",
  noCo2: "Plants grow more slowly, and a dense carpet may stay thin. Dim the light too.",
  spongeGentle: "No. A sponge filter is the gentlest kind, which suits a betta well.",
  filterTypes: "A sponge or hang-on-back filter below 80 litres, a canister above 120 litres.",
  trimRosette: "Take off whole old leaves at the base. Don’t cut them halfway.",
  ironHelps: "Only if the newest leaves are pale. Red plants need strong light and CO2 first.",
  carpetLifts: "Trim it before it gets 3 to 4 cm thick. Shaded lower layers let go.",
  lowerLeaves: "Usually too little light lower down. Cut the tops and replant them with space.",
  plantNitrate: "It’s a little low if they grow fast. Aim for 10 to 25 ppm.",
  stalledPh: "Quite possibly. The bacteria slow down in acidic water. Raise KH to 4 dKH.",
  feedEmpty: "Yes. The bacteria need ammonia to live on, even without fish.",
  nitriteCycling: "That’s a good sign. The first stage of the cycle is working.",
  bloomCycling: "That’s a harmless bacterial bloom, common in a new tank. Leave it alone.",
  tiredWater: "Your nitrate is high, so this is probably old water. Change some today.",
  roNeeded: "Most keepers don’t need it. If your tap water suits your fish, use it.",
  changeToo: "Change water as well. Conditioner buys time, but only a change takes ammonia out.",
  bicarbDose: "About 3 g in 100 litres raises KH by 1 dKH. Go slowly.",
  tempSpeed: "Slowly, by about 1 °C an hour.",
  phSpeed: "Slowly. Move pH by no more than about 0.3 a day.",
  tdsHard: "For Malawi cichlids and livebearers, 200 to 450 ppm is usual.",
  tdsShrimp: "For cherry shrimp, 150 to 300 ppm is usual. Steady matters more than exact.",
  tds: "There is no single right number. Steady matters more than the exact value.",
  shimmy: "Often the water is too soft or acidic. Test pH, hardness and ammonia today.",
  tailBiting: "Some long-finned bettas bite their own tails. Clean water helps the fins grow back.",
  goldfishSpawning: "Often spawning. Separate them if one hides, tires or loses scales.",
  breedingBumps: "Probably breeding bumps on a male, not ich. Watch before you treat anything.",
  darkHiding: "That points to illness or bullying. Test the water today.",
  hunter: "Suspect any fish with a mouth that is big enough. Most hunt at night.",
  faultToxic: "It happens to many beginners. The filter couldn’t keep up, and you can still help.",
  myFault: "Many beginners go through this. What you do now counts more.",
  othersSafe: "That depends on the cause. Test the water today and watch how they breathe.",
  treatAll: "Only when the illness spreads and you know which one it is.",
  watchFor: "Fast breathing, clamped fins and missed meals. Test the water if you see one.",
  emergency: "Treat gasping, lying on one side or several fish falling ill as an emergency.",
  firstSteps: "Add air, check the temperature and test the water. Take out anything dead.",
  coryBreeding: "A large water change, a few degrees cooler, often sets off spawning.",
  shrimpNoYoung: "The young are tiny and hide for weeks. Cover the filter intake with sponge.",
  youngEaten: "Most likely, yes. Almost any fish eats young that fit in its mouth.",
  pinkEggs: "That’s probably a clutch of snail eggs. Mystery snails lay them above the water.",
  holdAmphibian: "No. Use a container under water instead. Their thin skin is easy to damage.",
  holdFish: "Better not. Hands can harm the slime coat that protects it from infection.",
  holdingTime: "Often two to three weeks. She needs quiet until then.",
  holding: "Leave her in peace. She carries her young in her mouth and eats little.",
  moveLivebearer: "You don’t have to. If you do, move her a few days before the birth.",
  moveShrimp: "No. Leave her where she is. She carries the eggs until they hatch.",
  moveMother: "Only if other fish would eat the eggs or the young.",
  youngReturn: "Wait until they are too big for the adults to swallow.",
  raiseYoung: "Give them clean, warm water, a gentle sponge filter and several tiny meals a day.",
  shrimpColours: "They can live together, but after some generations many young turn brown.",
  guppyEndler: "Yes, freely. Keep only one of the two if you want pure young.",
  beeCherry: "They don’t breed with each other, but they need different water. Keep them apart.",
  crossbreed: "Closely related kinds can, above all livebearers, some corydoras and rainbowfish.",
  inbreeding: "They can live together. Over many generations, inbreeding makes the young weaker.",
  cichlidRatio: "One male with at least three females of each kind.",
  sexRatio: "At least two females for each male, better three.",
  maleGuppies: "They chase and show off. Watch for bullying, above all in a small group.",
  maleCichlids: "Often, yes. Many male cichlids and gouramis can’t share a tank.",
  maleBettas: "Never keep two male bettas together, even in a very large tank.",
  maleFish: "Short chases are normal. Separate them if one is bitten or never left alone.",
  pairs: "That depends on the kind. With livebearers, keep two or three females for each male.",
  sorority: "No. Groups of female bettas often fail and turn violent.",
  bettaPair: "No. Bettas fight their own kind, females too. Keep only one in a tank.",
  beefHeart: "Better not as regular food. Make a good dry food the base.",
  mbunaFood: "Better not. Feed mbuna plant-based food, because rich food is linked to bloat.",
  shrimpFryFood: "They graze on moss and old leaves. Add a pinch of powdered food.",
  moreSpreads: "It can help if there is room. A larger group spreads the chasing.",
  moreNoRoom: "No. Your tank is already full, so more fish would make it worse.",
  noPooEater: "No animal eats fish waste. A gravel cleaner and water changes remove it.",
  plecoGoldfish: "No. Plecos add waste of their own and may rasp at a goldfish’s sides.",
  crampedFriend: "Not in this tank. It’s already too small for the animals you have.",
  goldfishCramped: "Not in this tank. It’s already too small for one. Plan a bigger tank first.",
  buyOnline:
    "You can. Ask for a photo of the actual fish, next-day delivery and a live arrival promise.",
  vet: "Search online for an aquatic vet. A vet for exotic animals can ask one for advice.",
  medicineHow:
    "Follow its label, work out the dose from your tank’s real litres and take out any carbon.",
  catchFish: "Take out the decor and lower the water first. Then use a wide, soft net.",
  freeFish: "Keep the fish under water. Cut the net or take the object out, and never pull.",
  layout: "Pick one outline, such as a slope from one side to the other. Keep the centre free.",
  background: "Plain black suits nearly every tank. It hides cables and brings out colours.",
  level: "Drain it before you adjust anything. Never lift a full tank or push shims under it.",
  blackwater: "Add one dried catappa leaf for every 20 to 75 litres, then wait a week.",
  forgotConditioner: "Add conditioner now, enough for the whole tank.",
  standingWater:
    "Use conditioner instead. Leaving water in a bucket overnight won’t remove chloramine.",
  filterTap:
    "No. Rinse it in a bucket of old tank water. Chlorine in tap water kills its bacteria.",
  fishOut: "No. Catching fish stresses them more than a water change does.",
  skipCycle: "Don’t skip it. In a new filter, waste turns into ammonia, which harms fish.",
  whyCycleLong: "The filter’s helpful bacteria grow slowly, and they need waste to feed on.",
  lightCycle: "With live plants, start with 6 hours a day. Without them, up to about 8 is fine.",
  moreAmmonia: "Never dose with animals present. Dose to 2 ppm. Repeat only below about 0.5 ppm.",
  nitrateHarm:
    "Far less than ammonia or nitrite. Aim for under 40 ppm, or 20 for delicate animals.",
  snailsArrived: "They came in on plants. Most are harmless, and they multiply only on spare food.",
  plantsForFish: "They can live without plants, but most need cover. Wood and caves also help.",
  specialSoil: "No. Many easy plants grow on wood, or in plain sand with root tabs.",
  uv: "Mostly for green water. It does nothing for algae on the glass or plants.",
  outside: "Only common, comet and shubunkin goldfish, in a pond that is deep enough.",
  bucket: "Only for a few hours, covered, in clean tank water that stays warm.",
  fertiliserSafe: "Yes, in small doses. Shrimp do best with one that is low in copper.",
  fertiliserDose: "Start with half the label dose once a week, then judge by the new leaves.",
  feedGrazers: "Yes. In a mature tank, offer a small piece of food two or three times a week.",
  filterNoise:
    "Canister filters run quietly. A rattle or gurgle in any filter means trapped air or dirt.",
  plantsNitrate: "Yes. Floating plants and fast stem plants take up the most.",
  twoChanges: "You can, but one is enough unless ammonia, nitrite or a medicine has to come out.",
  filterAndChange: "Yes. A filter doesn’t remove nitrate. Water changes do.",
  conditionerExtra:
    "Only if the label allows it. Excess conditioner can use up oxygen in the water.",
  adultSize: "Choose a tank for their adult size. Fish don’t stay small to suit a small tank.",
  cycleDone:
    "When ammonia and nitrite both read zero 24 hours after a 2 ppm dose, two days running.",
  cycleDoneFish: "When ammonia and nitrite have both read zero for two weeks, testing every day.",
  fishFoodCycle:
    "It can work, because rotting food releases ammonia. Bottled ammonia is easier to measure.",
  testWhy: "Yes. Clear water can still hold ammonia or nitrite, and only a test shows it.",
  pets: "Fit a firm lid. It keeps paws out and fish in.",
  rinseGravel: "Yes. Rinse sand and gravel in small batches until the water runs clear.",
  sameTemperature: "Match the new water to within about 2 °C of the tank.",
  tapProblem: "Test your tap water for nitrate. Water changes can’t bring the tank below it.",
  ammoniaHarm: "It burns the gills. Fish breathe harder, fall ill more easily and can die.",
  nitriteHarm: "It stops their blood carrying oxygen, so fish suffocate even in fresh water.",
  lightTime: "Choose hours that suit you, and use a timer to keep them the same every day.",
  lightStrength: "Start at 40% to 50% brightness. Raise it by about 10% every week or two.",
  intakeGuard: "Cover the intake with fine sponge. Newborn shrimp and fry can be drawn in.",
  yellowChecker: "Yellow means too much CO2. Turn it off now and add air.",
  blueChecker: "Blue means too little CO2. Raise it a little each day, and watch your fish.",
  measureCo2: "Use a drop checker. Lime green means about 30 mg per litre.",
  co2Worth:
    "Only if you want a dense carpet, red stems or faster growth. Easy plants don’t need it.",
  fertDay: "Dose after the water change, so you don’t remove what you added.",
  bettaRest: "Yes, that’s normal. Bettas often rest on leaves near the surface.",
  shrimpEggs: "She carries them under her tail for about a month. Then tiny shrimp hatch.",
  shrimpDying: "Test GH and KH first. Then think of copper, missed conditioner or low oxygen.",
  eggLayers: "Only livebearers such as guppies and platies get pregnant. Most other fish lay eggs.",
  coryAlgae: "No. Corydoras aren’t cleaners. Give them their own sinking food.",
  frozenDry: "Use both. Make a good dry food the base and add frozen food once or twice a week.",
  begging: "Go by the belly, not the begging. A gently rounded belly is right.",
  outgrown: "Start looking for a new home early. Large fish are hard to place.",
  missingFish: "Look behind the filter, under wood and on the floor. A hidden body raises ammonia.",
  changesNoRoom:
    "No. More filtering and water changes keep water cleaner, but they don’t add swimming space.",
  redPlants: "Most red stem plants need strong light and injected CO2 to stay red.",
  shrimpBabies: "Almost every fish eats baby shrimp. Dense plants or moss help some survive.",
  startHere: "Cycle the filter first, then add animals. That takes about four to eight weeks.",
  saveMoney: "Buy the tank used, and collect or swap plants and rocks. Don’t save on the heater.",
  earlyNitrite: "That’s normal. In weeks one to three, nitrite often still reads zero.",
  stalledCycle:
    "Check KH, pH and temperature first. Falling KH is the most common reason a cycle stops.",
  cycleWarm: "Yes. Without fish, about 27 °C and a filter that runs day and night work best.",
  bagTime: "Float the sealed bag for 15 to 30 minutes, then add tank water a little at a time.",
  bagWater: "No. Net the fish across, and pour the bag water down a drain.",
  shrimpArrive: "Drip tank water into their container for one to three hours.",
  liftFull: "No. Never lift a tank with water, stones or sand inside. Its seams can’t take it.",
  skipChange: "A week now and then is fine in a lightly stocked tank. Skipping months is not.",
  unplugChange:
    "Yes. Unplug the heater and filter first, and check that both run again afterwards.",
  woodPh: "In soft water, wood, peat or leaves lower it gently. In hard water it hardly moves.",
  untilZero: "Test every day until ammonia and nitrite have both read zero for two weeks.",
  ammoniaBinder: "It buys time, but it doesn’t replace water changes. Follow the label dose.",
  pearling: "Plants release oxygen in good light, and bubbles form on the leaves.",
  heaterLight:
    "Read a separate thermometer. If the water is above the set temperature, unplug the heater.",
  shrimpClimb: "Test the water first, and close every gap in the lid. Shrimp can climb out.",
  digging:
    "Digging is normal for many fish. Set rocks on the bottom glass so that they can’t fall.",
  slowPlants:
    "Check the temperature first, then feed the plants. Clean sand holds nothing for them.",
  plantDying: "Take dead leaves out and leave the roots. New plants often melt before they regrow.",
  rhizome: "Tie or glue it to wood or rock. Never bury the thick stem, or it rots.",
  mossThin: "Tie or glue on a thin layer. Thick clumps die underneath.",
  deadLeaves: "Yes. Take dead leaves out, and leave the crown and roots alone.",
  plantBed: "Yes. Fine gravel of 1 to 3 mm is the easiest bed for roots.",
  glassClean:
    "Wipe the inside at each water change. Keep grit out of the pad, because it scratches.",
  overfeeding: "Food left after two minutes means too much. Cut the next portion by a third.",
  spilledFood: "Net out what you can, change 50% of the water and add air. Then test daily.",
  feedTime:
    "Any time of day, as long as it stays the same. Feed night-active catfish after lights out.",
  foodAge:
    "Replace opened dry food after two months at room temperature. Old food loses its vitamins.",
  skipFeeding: "Yes, for healthy adults. One day a week without food does them no harm.",
  heaterPlace: "Where water moves past it, close to the filter’s inlet or outlet.",
  heaterTouch: "No. Keep its glass off the substrate and away from wood.",
  heaterAge: "Many keepers replace budget heaters every two to three years and keep a spare.",
  filterPlace:
    "Put the outlet at one end, near the surface, pointing along the length of the tank.",
  cartridge: "Rinse it in old tank water and use it again. Replace worn media one part at a time.",
  strongFlow: "Turn the outlet to the glass, or soften the jet with a sponge or spray bar.",
  carbonNeeded: "No. Carbon is optional. It takes out medicine or colour, and it runs out.",
  swapGravel: "Move the fish first. Taking out a deep bed at once releases stored waste.",
  sandOnGravel: "Better not. The small grains fill the gaps, and the bed sets hard.",
  bettaMate: "No. A betta by itself isn’t lonely, and bettas fight their own kind.",
  snailPick: "A nerite grazes algae best. Allow one for every 20 litres.",
  smallEggs: "Eggs of small fish species hatch in roughly one to three days.",
  groupTopUp: "Top it up to a proper group, or rehome the rest to someone who has one.",
  shrimpWithFish:
    "Adult shrimp are fairly safe with small, calm fish. Almost every fish eats the young.",
  oneOfEach:
    "They need a proper group of their own. Several kinds in twos and threes stay stressed.",
  shrimpLeaves: "Yes. A film grows on dried leaves, and shrimp graze on it.",
  kitList:
    "A filter, heater, lid, thermometer, water conditioner, test kit, gravel cleaner and a bucket.",
  fakePlants: "Yes, if they’re soft. A sharp plastic plant can tear long fins.",
  effort: "A few minutes a day, and 30 to 60 minutes a week for a water change and a test.",
  dechlorinate:
    "Treat every litre of new tap water with a conditioner. Check that it handles chloramine too.",
  plantGravel: "Fine gravel of 1 to 3 mm. Roots grip it, and water moves through it.",
  liquidFert:
    "For easy plants, yes, once a week. Plants with strong roots also want root tabs every few months.",
  hose: "Yes, if you put conditioner in first and match the temperature. Follow the label for whole tanks.",
  noSpareTank: "A plastic tub of about 40 litres works, with a heater, a lid and a sponge filter.",
  boredBetta: "In bare tanks, bettas pace along the glass more. Plants, shelter and space help.",
  boredFish: "Plants, hiding places, space and company of their own kind keep fish active.",
  deadShrimp:
    "A dead shrimp is pink or cloudy with a body inside. An empty shell is clear and hollow.",
  bubbleRate: "Start with about one bubble a second for 60 to 100 litres. Then go by the pH drop.",
  lightTooStrong:
    "If green dust returns to the glass within two or three days, dim the light first.",
  kitWrong: "It can be. Check the expiry date and the wait time, then test again in daylight.",
  stripsOk: "They’re fine for spotting trends. Check anything worrying with a liquid test.",
  order: "Substrate and decor first, then the plants, then the water.",
  snailEggs:
    "No. Nerite snails leave hard white egg cases that only spoil the look. Scrape them off.",
  plantLight: "Not for easy plants. They manage with 10 to 20 lumens per litre.",
  stand:
    "Better on a stand made for a tank. Drawers, desks and shelves are built for lighter loads.",
  seedGravel: "It helps, because it carries useful bacteria. Used filter sponge works faster.",
  paleMorning: "That’s normal. Colours are often paler until the light has been on for a while.",
  filterSameDay: "A water change is fine that day. Leave the deep gravel clean for another day.",
  finsRegrow: "Fins grow back if the base is unharmed.",
  goldfishCompany: "The best company for a goldfish is another goldfish of the same type.",
  lakeSalt: "No plain salt. In soft water, use a mineral mix made for rift lake tanks.",
  shrimpChange:
    "Change 10% to 15% a week. Match the temperature, and pour the new water in slowly.",
  co2Time: "Start CO2 one to two hours before the light, and switch it off at night.",
  oldWater:
    "It does little. The helpful bacteria live on surfaces such as filter sponge and gravel.",
  filterAfterCut:
    "After more than about four hours off, rinse the media in tank water before you restart it.",
  lakePlants: "Tie Anubias or Java fern to rock, or plant Vallisneria. Those last best.",
  sandClean:
    "Each week, at the water change. Hover just above the sand, so the tube lifts only dirt.",
  cheapPlants: "Ask a local fish club. Members give away trimmings every month.",
  whyChange: "Filters don’t remove nitrate, so it builds up until you change water.",
  liquidCarbon: "Only at the label dose. Too much can harm shrimp, fish and plants.",
  smell: "Look for a dead animal, rotting food or soft wood first, then test the water.",
  poop: "More food means more waste. Feed only what they finish in two minutes.",
  shrimpPlants: "Moss is the best choice. Shrimp graze on the film that grows on it.",
  tapWater: "Yes, with conditioner. Chlorine in tap water harms fish and filter bacteria.",
  conditionerPick: "Use one that removes both chlorine and chloramine. The label says so.",
  conditioner: "Yes. Chlorine in tap water harms fish and filter bacteria.",
  wellWater:
    "Test it first. Well water can contain metals, nitrate or high levels of carbon dioxide.",
  pureWater: "Only after you add minerals or mix it with tap water. Fish need minerals.",
  rainWater: "Yes, if it’s clean and mixed with tap water. On its own, it lacks minerals.",
  bottledWater: "Tap water with conditioner works for most tanks. Distilled water lacks minerals.",
  hotWater: "Only to warm the new water in a bucket. Never pour hot water into the tank.",
  allWater: "No. A full change can shock fish. Change 25% to 50% at a time.",
  clearWater: "Yes. Nitrate can build up even when the water looks clear.",
  neglected: "Start with 10% to 15% water changes. Larger changes could harm your fish.",
  heaterCheck: "Put a separate thermometer at the far end of your tank. Check it daily.",
  heaterOn: "Yes. Leave it plugged in. The thermostat switches it off at the set temperature.",
  whereToPut: "Choose a strong, level stand, away from direct sun, radiators and draughty doors.",
  tankSize: "A tank of 60 to 200 litres suits most beginners. More water cushions mistakes.",
  addAtOnce: "Add one complete group at a time. Wait at least two weeks before adding more.",
  stockingOrder: "Add calm, hardy animals first and territorial fish last.",
  mixing: "Yes, if their size, temperament and water needs match.",
  fishLight: "Room light is enough for fish. They need at least eight hours of darkness.",
  emptyShell: "A clear, hollow shell means your shrimp has shed its skin. Leave it in.",
  snailEaters:
    "Feed less first, because leftover food feeds snails. Assassin snails eat other snails.",
  tooMany: "Ask a shop or an aquarium club to take them. Never release them.",
  evaporation: "A lid slows evaporation. Top up the tank with pure water.",
  testKit: "Buy a liquid kit that tests pH, ammonia, nitrite and nitrate.",
  fallingPh: "Test carbonate hardness (KH). If it falls to zero, pH can drop suddenly.",
  highPh: "Check your tank for limestone, coral or shells. They can slowly raise pH.",
  testOften: "Test weekly once your tank settles. In new tanks, test ammonia and nitrite daily.",
  testHow: "Follow your kit’s wait times exactly, and compare the colours in daylight.",
  routine: "Change some water every week. Rinse the filter sponge every four to eight weeks.",
  vacuum: "Push the tube into exposed gravel to lift waste. Clean a third each week.",
  siphonByMouth: "No. Tank water can carry germs. Use a pump bulb to start the flow.",
  filterNeeded:
    "Animals need a filter. Its bacteria turn poisonous ammonia into far less harmful nitrate.",
  collected: "Check it first. Leave out anything that crumbles, glitters like metal or smells.",
  fumes: "Fumes can poison fish. Keep paint and sprays away, and air the room.",
  vinegar: "Only on removable parts. Rinse them thoroughly before you put them back.",
  soap: "No. Keep soap and cleaning products away from the tank and its equipment.",
  dyed: "Better not. Dye injures the fish, and many die early.",
  rightNitrate: "Under 40 ppm, or under 20 for delicate animals.",
  whichAmmonia:
    "Ammonium chloride sold for aquariums. Other ammonia must be free of perfume, dye and detergent.",
  plantHow: "Bury the roots, but tie Anubias, Java fern and moss to wood or rock.",
  bottledAmmonia: "Yes, as long as no animals are in the tank. It feeds the filter bacteria.",
  bottledBacteria: "It may help, but test the water before you add any animals.",
  plantsFirst: "Plants can go in from the first day. They take up some ammonia.",
  fishInCycle: "Better not. Ammonia harms fish. Use bottled ammonia only in tanks without animals.",
  mouthbrooder: "That’s normal. She carries her eggs in her mouth and eats little for weeks.",
  peopleIll: "A few fish diseases can infect people through cuts in the skin.",
  soreHand: "See a doctor, and mention your aquarium. Some fish diseases can infect cuts.",
  electricity:
    "Yes, if equipment is faulty. Use a socket with electric shock protection (RCD or GFCI).",
  hands: "Unplug the equipment first, and rinse soap and lotion off your hands.",
  medicineShrimp: "Check the label for copper first. It can kill shrimp and snails.",
  children: "Yes, if an adult looks after it. Fix the stand to the wall.",
  noise: "Noise and tapping on the glass stress fish. Keep the tank in a quiet place.",
  euthanasia: "If your fish is suffering and won’t recover, ask a fish vet about euthanasia.",
  flush: "No. A dead fish can spread disease, and a living one would die slowly.",
  release: "No. Most released fish die, and those that survive can harm wildlife.",
  quarantine: "Yes, for 30 days. New fish can carry illness without showing any signs.",
  stressed: "Watch for pale colours, fins held close to the body, hiding and missed meals.",
  company: "Fish that live in groups need company. A betta by itself isn’t lonely.",
  saltForIch: "Only if your tank has no plants, shrimp, snails or salt-sensitive fish.",
  deadFish: "Take the dead animal out at once, then test the water.",
  replaceDead: "Not until you know why it died. Test the water first.",
  sitter: "Ask someone to visit every two or three days. Measure out each meal beforehand.",
  feedingBlocks:
    "Most healthy adult fish can manage a week without one. Feeding blocks can cloud water.",
  fasting: "Most healthy adult fish cope with a week without food.",
  longHoliday: "Set up a feeder, and ask someone to check on the tank regularly.",
  holiday: "A broken heater or filter is a bigger risk than a week without food.",
  moving: "Take your tank apart last and set it up first. Keep the filter material damp.",
  newArrivals: "Float the bag first, then add tank water to it a little at a time.",
  stopBreeding:
    "Keep only males or only females. Females that have already mated can still give birth.",
  broods: "Small livebearers can have about five young. Large ones can have around a hundred.",
  birth: "Livebearers such as guppies and mollies often give birth every four to six weeks.",
  pregnant: "Pregnant livebearers have rounded bellies. Many have a dark patch near the anal fin.",
  raisingFry: "Give fry three to five tiny meals a day, and take out what’s left.",
  newborn: "Adult fish may eat newborn fry. Give the young dense plants to hide in.",
  eggs: "Many fish eat their eggs. Move the adults or the eggs if you want young.",
  vegetables:
    "Yes. Goldfish and plant-eating fish can have vegetables briefly cooked in boiling water.",
  humanFood: "Give them fish food instead, with frozen food or vegetables for variety.",
  smallTank: "Under 20 litres, avoid fish. Small shrimp or snails may suit your tank.",
  bubbleNest: "Some male bettas and gouramis build bubble nests for their eggs. That’s normal.",
  flaring: "Bettas flare at rivals. If yours flares at the glass all day, hide its reflection.",
  newFishHide: "New fish often hide. Check that they breathe normally and eat within three days.",
  asleep: "Watch the gills. A sleeping fish still breathes.",
  sleep: "Yes. Many fish stay still or rest on the bottom at night. Colours can fade.",
  zero: "Ammonia and nitrite should both read zero.",
  topUp: "Pure water is best. Treated tap water slowly makes the tank harder.",
  gardenSoil:
    "Better not. It may contain pesticides. Choose plain organic potting soil and prepare it first.",
  dirtyFilter: "That’s waste and helpful bacteria. Rinse the sponge in a bucket of old tank water.",
  heaterChildren: "Keep the plug out of reach, on a socket with shock protection (RCD or GFCI).",
  droppedIn: "Unplug before you reach in.",
  scratched: "A shallow scratch is usually harmless. If the glass is cracked, replace the tank.",
  waterHeight: "Fill to about 3 cm below the rim. Leave more room for fish that jump.",
  cleaners: "Only a little. They eat algae and scraps but produce waste too.",
  eatingThem: "No. Medicines may have made them unsafe to eat. Find them a new home.",
  heaterFault: "A heater can stop or stick on. Two small ones are safer than one large one.",
  plantQuarantine: "Rinse new plants and remove snail eggs. Keep them apart for two to four weeks.",
  plantPot: "Take the plant out of its pot and tease away the mineral wool first.",
  usedFilter:
    "Yes, if that tank is healthy. Its bacteria help your filter break down waste sooner.",
  conditionerDose:
    "Follow the label. Bucket doses cover new water only. Hose doses cover the whole tank.",
  floatingWood: "Soak it until it sinks, usually one to several weeks, or tie it to slate.",
  salt: "Not as a routine. It helps against nitrite, but can harm shrimp, snails and catfish.",
  heatWave: "Add air, open the lid and point a fan at the water. Never add ice.",
  sunlight: "Keep direct sun off the tank. It heats the water and can turn it green.",
  tankPrice:
    "A simple 75 litre tank costs about $450 to $850, including equipment, plants and fish.",
  drowning: "Yes, in a way. Fish suffocate when the water holds too little oxygen.",
  airPump: "Usually only if your filter doesn’t ripple the surface.",
  plantOxygen: "Yes, while the light is on. In the dark, plants use up oxygen.",
  fertiliser: "Easy plants may need only a little complete fertiliser once a week.",
  floatingPlants: "Scoop some out. Keep at least a third of the surface clear.",
  loosePlants: "Plant each stem about 3 cm deep. Pull the tweezers out sideways.",
  trimming: "Cut stems when they reach the surface, and replant the tops.",
  changeHow:
    "Siphon out about 25%, then refill slowly with conditioned water of the same temperature.",
  saveIt: "I can’t tell from here. Add air and test the water first.",
  isolateSick: "If you can, use a separate tank. You treat fewer fish in less water.",
  catching: "Some illnesses spread. Watch the others for the same signs.",
  moreColour: "Varied food, plants, a darker substrate and stable water keep colours strong.",
  safePh:
    "Freshwater fish generally do well between pH 6.5 and 9. Choose ones that suit your tap water.",
  jungle: "Let large plants reach the surface, and cover wood with moss and fern.",
  bareBottom: "You can, but give the fish cover. Bettas in a bare tank paced the glass more.",
  healthyFish: "Choose a fish with open fins, clear eyes and smooth skin, and watch it eat.",
  corydorasAir: "Corydoras swallow air at the surface now and then. That’s normal for them.",
};

export const advisorCopy = {
  air,
  legal,
  medicines,
  products,
  labels,
  sold,
  reminders,
  basics,
  replies,
  alone,
  actions,
  ask,
  facts,
  words,
  common,
  animals,
  suggest,
  plants,
  materials,
  walstad,
  substrate,
  light,
  co2,
  filter,
  heater,
  temperature,
  water,
  cycle,
  health,
  algae,
  lid,
  cost,
  feeding,
  care,
  compare,
  status,
  contents,
  tasks,
  tank,
  general,
};

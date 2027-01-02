import type {
  Article,
  Equipment,
  Material,
  Plant,
  Problem,
  Product,
  Species,
} from "../data/schema";
import type { Issue } from "../domain/types";
import { names } from "./names";

type Labels<K extends string> = Readonly<Record<K, string>>;
interface Explained {
  label: string;
  /** A function where the advice holds a depth, which arrives in the reader's units. */
  detail: string | ((depth: string) => string);
}

/** What an estimate of the electricity assumes, ready to read. */
interface RunningBasis {
  price: string;
  hours: number;
  room: string;
}

const plural = (n: number, one: string, many: string): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** A label as it stands in the middle of a sentence: names of places and short forms keep their capital. */
const within = (label: string): string =>
  /^(Lake|American|Asian|[A-Z][A-Z])/.test(label)
    ? label
    : label.charAt(0).toLowerCase() + label.slice(1);
/** "24 food" is no count: "24 food products", but "29 heaters". */
const goods = (kind: string): string => (kind.endsWith("s") ? kind : `${kind} products`);

const flags: Readonly<Record<Species["flags"][number], Explained>> = {
  "fin-nipper": {
    label: "Nips fins",
    detail: "Keep it away from slow fish and those with long fins. It bites at trailing fins.",
  },
  "long-fins": {
    label: "Long fins",
    detail: "Its fins tear easily and attract fish that nip them. Strong currents tire it quickly.",
  },
  predator: {
    label: "Hunts other animals",
    detail: "Even when well fed, it eats any animal that fits in its mouth.",
  },
  jumper: { label: "Jumps", detail: "Keep a lid on the tank and close the gaps around hoses." },
  digger: {
    label: "Digs",
    detail:
      "Set rocks directly on the glass. It moves the substrate, the material on the bottom of the tank, and uproots plants.",
  },
  territorial: {
    label: "Defends its territory",
    detail: "It chases others away. Use rocks, wood or plants to block its view of them.",
  },
  "conspecific-aggression": {
    label: "Fights its own kind",
    detail: "They may injure each other. Follow the group size on this page.",
  },
  "needs-cover": {
    label: "Needs cover",
    detail: "Give it plants, wood or caves. In a bare tank it stays pale and hides.",
  },
  "air-breather": {
    label: "Breathes air",
    detail: "Leave a gap between the water and the lid so it can gulp air.",
  },
  scaleless: {
    label: "Few or no scales",
    detail:
      "Before using salt or medicine, follow the label’s advice for scaleless animals. If there is none, ask a vet. This animal can be more sensitive to both.",
  },
  blackwater: {
    label: "From blackwater",
    detail: "It does best in soft, acidic water stained by leaves and wood.",
  },
  "hard-water": {
    label: "Needs hard water",
    detail: "Its health suffers in soft water. The mineral content matters more than an exact pH.",
  },
  brackish: {
    label: "Needs brackish water",
    detail: "It needs some marine salt in the water for part or all of its life.",
  },
  "cool-water": {
    label: "Prefers cool water",
    detail: "It usually needs no heater. Tropical temperatures shorten its life.",
  },
  "fine-sand": {
    label: "Needs fine sand",
    detail:
      "It sifts the bottom for food. Sharp or coarse gravel wears down its mouth and barbels, the whiskers around its mouth.",
  },
  "medication-sensitive": {
    label: "Sensitive to medicines",
    detail: "Before treating the tank, check that the medicine is suitable for this animal.",
  },
  nocturnal: {
    label: "Active at night",
    detail: "Feed it after the lights go out. You may see little of it during the day.",
  },
  "wood-eater": {
    label: "Eats wood",
    detail: "Keep driftwood in the tank at all times. It scrapes off small pieces to eat.",
  },
  "snail-eater": { label: "Eats snails", detail: "Keep snails in a separate tank." },
  "shrimp-eater": {
    label: "Eats shrimp",
    detail: "Keep dwarf shrimp separate. It eats the young first.",
  },
  "plant-eater": {
    label: "Eats plants",
    detail: "It eats soft plants. Tough or bitter plants may survive.",
  },
  "species-only": {
    label: "Best without other species",
    detail: "Keep it with its own species only, unless you know both species well.",
  },
  burrower: {
    label: "Burrows",
    detail: (depth) =>
      `Give it soft, fine sand about ${depth} deep, unless the care advice above says otherwise.`,
  },
  "slow-eater": {
    label: "Eats slowly",
    detail: "Faster animals take its food. Feed it separately or keep it with calm tank mates.",
  },
  "high-oxygen": {
    label: "Needs plenty of oxygen",
    detail: "Keep the water surface moving, especially in warm weather.",
  },
  "escape-artist": {
    label: "Climbs out",
    detail:
      "Cover every opening, including the gap around the filter. It can climb through small gaps.",
  },
  "semi-aquatic": {
    label: "Needs land",
    detail: "Give it a place where it can leave the water and dry off.",
  },
  venomous: {
    label: "Venomous spines or sting",
    detail:
      "Move it in a container. Never use a net or your hands. A sting is painful and may need medical attention.",
  },
  electric: {
    label: "Produces electricity",
    detail:
      "It uses an electric field to find its way. Some species produce shocks strong enough to stun animals and people.",
  },
  hybrid: { label: "Hybrid", detail: "Bred by crossing species. It is not found in the wild." },
  "not-recommended": {
    label: "Unsuitable for most home tanks",
    detail: "Very few home tanks can give it the space or care it needs.",
  },
  "wild-caught": {
    label: "Often wild-caught",
    detail:
      "Ask where it came from. Quarantine it in a separate tank. It may refuse dry food at first.",
  },
  "invasive-regulated": {
    label: "Restricted in some places",
    detail: "Check local rules before you buy. Never release it into the wild.",
  },
  hybridises: {
    label: "May crossbreed",
    detail: "It may breed with closely related species in the same tank.",
  },
  "one-male": {
    label: "Males fight each other",
    detail: "In most home tanks, keep only one male.",
  },
};

const issueTopics: Labels<Issue["topic"]> = {
  temperature: "Temperature outside its range",
  ph: "pH outside its range",
  hardness: "Hardness outside its range",
  space: "Needs more space",
  group: "Needs a larger group",
  aggression: "Risk of fighting",
  predation: "One could eat the other",
  nipping: "Risk of fin nipping",
  plants: "Plants at risk",
  invertebrates: "Shrimp or snails at risk",
  bioload: "Waste load too high",
  flow: "Needs a different current",
  substrate: "Needs a different substrate",
  cover: "Needs more cover",
  level: "Crowding at one level",
  legal: "Restricted in some places",
  cycle: "Filter not ready yet",
  equipment: "Needs different equipment",
};

export const library = {
  title: "Library",
  span: (low: string, high: string) => `${low} to ${high}`,

  /** Beside a name that shops use and science does not. */
  tradeName: "Trade name",

  /** Beside every picture drawn to scale. */
  scale: {
    tall: (size: string) => `${size} tall`,
  },

  kinds: {
    species: "Animals",
    plants: "Plants",
    materials: "Materials",
    equipment: "Equipment",
    products: "Products",
    problems: "Health and algae",
    articles: "Guides",
    glossary: "Glossary",
  },
  kindOne: {
    species: "Animal",
    plants: "Plant",
    materials: "Material",
    equipment: "Equipment",
    products: "Product",
    problems: "Problem",
    articles: "Guide",
    glossary: "Term",
  },
  kindsLabel: "Library sections",

  search: {
    label: "Search the library",
    placeholder: "Fish, products, problems",
    results: (query: string) => `Results for “${query}”`,
    count: (n: number) => plural(n, "result", "results"),
    capped: (n: number) => `Top ${n} results`,
    all: "Everything",
    filterLabel: "Section",
    from: "From",
    allNow: "all sections",
    kindNow: {
      species: "the animals only",
      plants: "the plants only",
      materials: "the materials only",
      equipment: "the equipment only",
      products: "the products only",
      problems: "health and algae only",
      articles: "the guides only",
      glossary: "the glossary only",
    },
    noneTitle: (query: string) => `No results for “${query}”`,
    noneBody: "Check the spelling or try a scientific or trade name.",
    ask: "Ask about this",
    /** A search that describes a list: "Browse 81 plants for low light". */
    offer: (n: number, what: string) => `Browse ${n.toLocaleString("en-US")} ${what}`,
    /** The same for equipment and products: "Browse 12 types: heaters". */
    types: (kind: string) => `types of ${kind}`,
    sold: (kind: string) => `${goods(kind)} on sale`,
    fromBrand: (brand: string) => `products from ${brand}`,
    variety: (name: string) => `Variety: ${name}`,
  },

  home: {
    intro: (animals: number, plants: number, guides: number) =>
      `Browse ${animals.toLocaleString("en-US")} animals, ${plants} plants and ${guides} guides. Compare equipment and products or check signs of trouble.`,
    lineUp: "Possible matches for your tank",
    lineUpSample: "Possible matches for the sample tank",
    lineUpNote:
      "Shown at adult size to the same scale. They suit the tank and get along with each other.",
    /** With water that would harm them now. The water itself is spoken of above. */
    lineUpLater: "For later",
    lineUpLaterNote:
      "They suit the tank and each other once the water is safe. Shown at adult size to the same scale.",
    lineUpNone: (full: boolean) =>
      full
        ? "Your tank has no room for new animals"
        : "No easy fish or shrimp suits your tank as it is",
    lineUpNoneNote: "These suit many other home tanks, shown at adult size to the same scale.",
    lineUpNoneLink: "See what lives in yours",
    allAnimals: (n: number) => `Browse all ${n.toLocaleString("en-US")} animals`,
    plants: "Easy plants to grow",
    plantsNote: "Plants shown to the same scale at full height.",
    allPlants: (n: number) => `Browse all ${n} plants`,
    signs: "What do you see?",
    signsNote: "Check possible causes and how soon to act.",
    allProblems: (n: number) => `Browse all ${n} problems`,
    guides: "Your first tank",
    guidesNote:
      "Six guides to choosing a tank, planning costs and getting ready for your first animals.",
    allGuides: (n: number) => `Browse all ${n} guides`,
    materials: "Soil, sand, rock and wood",
    materialsNote: "How each material affects your water.",
    allMaterials: (n: number) => `Browse all ${n} materials`,
    equipment: "Equipment",
    equipmentNote: "How to choose the right size, compare costs and care for your equipment.",
    allEquipment: (n: number) => `Browse all ${n} items`,
    products: "Products in US shops",
    productsNote: "Check what each product does, what it costs and whether it suits your tank.",
    allProducts: (n: number) => `Browse all ${n} products`,
    glossary: "Glossary",
    glossaryNote: (n: number) => `${n} terms explained in a sentence or two.`,
    letter: (letter: string) => `Terms starting with ${letter}`,
    method: "See how Waterline researches the library",
  },

  index: {
    /** Several choices of one filter in the sentence over a list: "peaceful or pushy". */
    either: (labels: readonly string[]) => labels.map(within).join(" or "),
    showResults: (text: string) => `Show ${text}`,
    clear: "Clear filters",
    clearSearch: "Clear search",
    order: "Order",
    more: (n: number) => `Show ${n} more`,
    shown: (n: number, total: number) => `${n} of ${total.toLocaleString("en-US")} shown`,
    name: "Search",
    namePlaceholder: "Search by name",
    searchAll: (query: string) => `Search all sections for “${query}”`,
    noneTitle: "No results match these filters",
    noneBody: "Remove a filter or clear them all.",
    emptyTitle: "No entries yet",
    emptyBody: "Browse another section while this one is being written.",
    checking: (done: number, total: number) =>
      `Checking your tank (${done.toLocaleString("en-US")} of ${total.toLocaleString("en-US")})`,
    animals: (n: number) => plural(n, "animal", "animals"),
    plants: (n: number) => plural(n, "plant", "plants"),
    materials: (n: number) => plural(n, "material", "materials"),
    equipment: (n: number) => plural(n, "item", "items"),
    products: (n: number) => plural(n, "product", "products"),
    problems: (n: number) => plural(n, "problem", "problems"),
    guides: (n: number) => plural(n, "guide", "guides"),
    terms: (n: number) => plural(n, "term", "terms"),
  },

  fit: {
    label: "Tank fit",
    filter: { any: "Any tank", yes: "Suits your tank", maybe: "Now or with changes" },
    now: {
      any: "All results",
      yes: "For your tank",
      maybe: "For your tank, now or with changes",
    },
    yesShort: "Suits your tank",
    maybeShort: "Possible with changes",
    noShort: "Unsuitable for your tank",
    topics: issueTopics,
  },

  products: {
    placeholder: "Brand or product name",
    price: "Price",
    kind: "Kind",
    allKinds: "All kinds",
    brand: "Brand",
    allBrands: "All brands",
    treats: "Sold for",
    anyProblem: "Any problem",
    /** In the order in which somebody sets up a tank. */
    kinds: {
      kit: "Starter kits",
      filter: "Filters",
      heater: "Heaters",
      light: "Lights",
      air: "Air pumps",
      co2: "CO2",
      conditioner: "Water conditioners",
      bacteria: "Filter bacteria",
      test: "Tests and meters",
      "water-additive": "Water additives",
      media: "Filter media",
      fertiliser: "Fertilisers",
      food: "Food",
      tool: "Tools",
      medicine: "Medicines",
      substrate: "Soil, sand and gravel",
      ornament: "Ornaments and hides",
      "plastic-plant": "Artificial plants",
    } satisfies Labels<Product["kind"]>,
    kindOne: {
      kit: "Starter kit",
      filter: "Filter",
      heater: "Heater",
      light: "Light",
      air: "Air pump",
      co2: "CO2 equipment",
      conditioner: "Water conditioner",
      bacteria: "Filter bacteria",
      test: "Test or meter",
      "water-additive": "Water additive",
      media: "Filter media",
      fertiliser: "Fertiliser",
      food: "Food",
      tool: "Tool",
      medicine: "Medicine",
      substrate: "Substrate (material on the bottom)",
      ornament: "Ornament or hide",
      "plastic-plant": "Artificial plant",
    } satisfies Labels<Product["kind"]>,
    now: {
      allKinds: "All kinds",
      allBrands: "from any brand",
      brand: (name: string) => `from ${name}`,
      anyTank: "for any tank",
      mine: (size: string) => `suited to your ${size} tank`,
      /** No medicine is called suitable. */
      mineMedicine: "with no known risk to your animals",
      anyProblem: "for any problem",
      treats: (problem: string) => `sold for ${problem}`,
      sorts: { size: "smallest first", name: "in alphabetical order", price: "lowest price first" },
    },
    sorts: { size: "Smallest first", name: "Name", price: "Lowest price first" },
    tank: "Tank",
    anyTank: "Any tank",
    mine: (size: string) => `Suits your ${size} tank`,
    mineMedicine: "No known risk to your animals",
    yourTank: "Your tank",
    noneWithoutRisk: "No medicine here is without risk to your animals",
    noneWithoutRiskNote: "Each may harm your animals or hasn’t been shown safe for them.",
    separateTank: "How to treat a fish in a separate tank",
    examples: "These are examples from US shops. Waterline doesn’t recommend any brand.",
    care: "For the water and the animals",
    medicine: "Medicines",
    medicineNote:
      "Identify the problem first. The wrong medicine can delay treatment by days and harm healthy animals.",
    bed: "On the bottom",
    byProblem: "Choose by problem",
    allMedicines: (n: number) => `Browse all ${n} medicines`,
    /** A row with many of its kind, folded after the first ones. */
    others: "Other types",

    pack: "Sold as",
    size: "Size",
    sizeNote: "Length, width and height",
    opening: "Widest opening",
    flow: "Rated flow",
    flowNote:
      "The maker measures flow with an empty filter. Filter material and trapped dirt slow the flow.",
    flowValue: (volume: string) => `${volume} an hour`,
    watts: "Power",
    wattsValue: (watts: number) => `${watts} W`,
    makerTank: "Tank size on the box",
    makerTankNote: "The maker gives this size. Waterline checks what your own tank needs.",
    upTo: (size: string) => `up to ${size}`,
    forTanks: (size: string) => `for tanks of ${size}`,
    lasts: "Total water treated per pack",
    lastsNote: "The maker’s estimate for the whole pack at the usual rate on the label.",
    active: "What is in it",
    priceNote: (month: string) => `US shop prices, checked in ${month}`,
    facts: "Details",
    goodFor: "When to choose it",
    watchOut: "What to watch out for",
    lowConfidence: "Check the label carefully. Sources are limited or disagree about this product.",
    typePicture: "Shows the type, not this exact model.",
    piecePicture: "Waterline’s 3D model shows a similar item. This isn’t a product photo.",
    aboutType: (name: string) => `How to choose: ${name}`,
    aboutMaterial: (name: string) => `What it does to the water: ${name}`,
    more: (kind: string) => `More ${kind}`,
    alternatives: "Others for the same job",
    alsoSold: (names: string) => `Also sold as ${names}.`,

    soldAs: "Sold as",
    soldAsNote: "Examples from US shops. Those that suit your tank come first.",
    soldAsPlain: "Examples from US shops.",
    allSold: (n: number, kind: string) => `Browse all ${n} ${goods(within(kind))}`,

    fit: {
      size: "Made for tanks your size",
      tooSmall: "Made for smaller tanks",
      tooLarge: "Made for larger tanks",
      flow: "The flow suits your tank",
      weakFlow: "Too little flow for your tank",
      strongFlow: "More flow than your tank needs",
      heat: (count: number) =>
        count > 1
          ? `Use ${count} heaters for the power your tank needs`
          : "The right power for your tank",
      weakHeat: (count: number) =>
        count > 1 ? `Too weak for your tank, even with ${count}` : "Too weak for your tank",
      strongHeat: "More power than your tank needs",
      anyPower: (watts: number) => `Several versions are available. Choose ${watts} W`,
      sameTank: "The size of your tank",
      smallerTank: "Smaller than your tank",
      largerTank: "Larger than your tank",
      noHeater: "Your tank also needs a heater",
      light: "Suits your light level and length",
      lightAnyLength: "Suits your light level. Choose the length",
      otherLight: "A different light level from your plan",
      dimLight: "Too dim for your plants",
      tooLong: "Too long for your tank",
      tooShort: "Leaves the ends of your tank dark",
      material: "No clash found with your animals",
      piece: "Fits in your tank",
      tooWide: "Too large for your tank",
      tooTall: "Taller than your water is deep",
      chloramine: "Choose a conditioner that also binds ammonia",
      harm: "May harm something in your tank",
    },
    why: {
      flow: (rated: string, need: string) =>
        `It is rated at ${rated} an hour. Your tank needs ${need} an hour.`,
      calm: (names: string) => `Turn the outlet to the glass. Your ${names} prefer still water.`,
      heat: (count: number, watts: number) =>
        count > 1
          ? `Your tank needs ${count} heaters at ${watts} W each.`
          : `Your tank needs a heater of ${watts} W.`,
      tank: (size: string) => `Your tank holds ${size}.`,
      maker: (size: string) => `The maker lists this for tanks of ${size}.`,
      light: (level: string) => `Your plan has ${level.toLowerCase()} light.`,
      length: (length: string) => `Your tank is ${length} long.`,
      piece: (size: string, tank: string) => `It measures ${size}. Your tank is ${tank}.`,
      chloramine:
        "Your tap water contains chloramine. Choose a conditioner that also binds the ammonia left behind when chloramine breaks down.",
      none: "Your tank makes no difference to this choice.",
    },

    medicinePage: {
      /** The answer over the page: who is at risk, by name. */
      danger: (names: string) => `May harm your ${names}`,
      poison: "Poison to the animals in your tank",
      plants: "May harm your plants",
      filter: "May harm the bacteria in your filter",
      air: "Can lower oxygen levels in your tank",
      clear: "No listed warning names anything in your tank",
      unknown: "No warnings are listed. That doesn’t mean it’s safe",
      clearNote:
        "Watch every animal closely after the first dose. A missing warning doesn’t mean it’s safe.",
      emptyNote: "Your tank has no animals yet.",
      risks: "What it can harm",
      risksNote: "From the label and the sources below.",
      /** Something the text speaks of without a clear warning on record. */
      mentioned: (names: string) => `The notes below mention your ${names}. Read them first.`,
      readNotes: "Read the notes below first",
      readFirst: (names: string) => `Read the notes on your ${names} first`,
      unproven: (names: string) => `Not proven safe for your ${names}`,
      filterWord: "filter",
      unlisted: "Not on record",
      unlistedNote: (what: string) =>
        `The sources list no risk to ${what}. That doesn’t prove it’s safe.`,
      sensitive: (names: string) =>
        `No warning names your ${names}, but they often react badly to medicines.`,
      treats: "What it is sold for",
      treatsNone: "Sources do not confirm that it cures any problem in this library.",
      notFor: "What it does not treat",
      before: "Before you start",
      label:
        "Follow the label for dose, treatment length and water changes. Waterline doesn’t give doses.",
      carbonOut:
        "Remove carbon and other chemical filter media first. They take the medicine out of the water.",
      carbonStays: "Carbon can stay in the filter. It does not remove this medicine.",
      carbonUnknown:
        "Check the label for advice on carbon. It’s unclear whether carbon removes this medicine.",
      vet: "Ask a vet who treats fish before you use it.",
      hospital:
        "Treat the fish in a separate tank if you can. This protects the rest of your tank.",
    },
    risks: {
      ammonia: {
        title: "Every animal",
        here: (names: string) =>
          `Never add this product while your ${names} are in the tank. It’s ammonia.`,
        none: "Add animals only when both ammonia and nitrite test at zero. This product is ammonia.",
      },
      shrimp: {
        title: "Shrimp, crabs and crayfish",
        here: (names: string) =>
          `Do not use it with your ${names} in the tank. It can harm or kill them.`,
        none: "It can harm or kill shrimp, crabs and crayfish. Your tank has none of these.",
      },
      snails: {
        title: "Snails and clams",
        here: (names: string) =>
          `Do not use it with your ${names} in the tank. It can harm or kill them.`,
        none: "It can harm or kill snails and clams. Your tank has neither.",
      },
      salt: {
        title: "Animals sensitive to salt",
        here: (names: string) => `Salt can harm your ${names}.`,
        none: "Salt harms catfish, loaches, shrimp and snails. You keep none.",
      },
      "scaleless-fish": {
        title: "Catfish, loaches and fish without scales",
        here: (names: string) =>
          `Your ${names} can be more sensitive to it than other fish. Check what the label says about them.`,
        none: "These fish can be more sensitive to this product than other fish. Your tank has none of them.",
      },
      "labyrinth-fish": {
        title: "Bettas and gouramis",
        here: (names: string) =>
          `It can harm fish that breathe at the surface, including your ${names}.`,
        none: "It can harm fish that breathe at the surface. Your tank has no bettas or gouramis.",
      },
      plants: {
        title: "Plants",
        here: (names: string) => `It can damage your ${names}.`,
        none: "It can damage plants. Your tank has none.",
      },
      "lowers-oxygen": {
        title: "Oxygen in the water",
        here: (names: string) =>
          `Run an air stone throughout treatment. This product lowers oxygen levels, affecting your ${names} first.`,
        none: "Run an air stone throughout treatment. This product lowers oxygen levels.",
      },
      "filter-bacteria": {
        title: "Bacteria in the filter",
        here: () => "",
        none: "Test for ammonia and nitrite every day. This product can kill the bacteria that break down waste.",
      },
      "stains-silicone": {
        title: "Silicone seams",
        here: () => "",
        none: "It can permanently stain silicone seams and light-coloured ornaments.",
      },
      /** Only ever with the animals that the text speaks of. */
      named: {
        title: "Named in the notes",
        here: () => "",
        none: "",
      },
    },
    /** What the sources say nothing about: "shrimp, snails and plants". */
    unlisted: {
      shrimp: "shrimp",
      snails: "snails",
      "scaleless-fish": "scaleless fish",
      plants: "plants",
      "filter-bacteria": "filter bacteria",
    },
    /** Products on the page of a problem. */
    forProblem: {
      title: "Medicines sold for this",
      note: "Follow the first steps above before buying anything. Medicines with the fewest known risks to your tank appear first.",
      notFor: (names: string) =>
        `People also buy these for it, but they do not treat it: ${names}.`,
      harm: (names: string) => `May harm your ${names}`,
    },
  },

  animals: {
    title: "Animals",
    filters: {
      group: names.group,
      allGroups: "All groups",
      temperament: names.temper,
      difficulty: names.care,
      size: "Adult size",
      upTo: (size: string) => `Up to ${size}`,
      anySize: "Any size",
      level: names.zone,
      tank: "Minimum tank size",
      anyTank: "Any tank size",
      water: "Water",
      activity: "Activity",
    },
    water: {
      any: "Any water",
      mine: "Your water",
      soft: "Soft and acidic",
      hard: "Hard and alkaline",
      cool: "Cool, no heater",
      brackish: "Brackish",
    },
    activity: { calm: "Calm", steady: "Steady", lively: "Lively" },
    sorts: {
      best: "Best match",
      name: "Name",
      small: "Smallest first",
      large: "Largest first",
      tank: "Smallest tank first",
      easy: "Easiest first",
      price: "Lowest price first",
    },
    /** The filters as a sentence: "For any tank, all groups, any size, easiest first." */
    now: {
      allGroups: "all groups",
      anySize: "any size",
      upTo: (size: string) => `up to ${size}`,
      anyTank: "in any tank size",
      tankUpTo: (size: string) => `at home in ${size} or less`,
      water: {
        any: "in any water",
        mine: "suited to your water",
        soft: "for soft, acidic water",
        hard: "for hard, alkaline water",
        cool: "for cool water",
        brackish: "for brackish water",
      },
      temper: { peaceful: "peaceful", "semi-aggressive": "pushy", aggressive: "aggressive" },
      care: (level: string) => `${level} to keep`,
      sorts: {
        best: "best match first",
        name: "in alphabetical order",
        small: "smallest first",
        large: "largest first",
        tank: "smallest tank first",
        easy: "easiest first",
        price: "lowest price first",
      },
    },
    line: (size: string, tank: string) => `${size}, tank of at least ${tank}`,
    pictures:
      "Larger animals have larger pictures. Animals without a picture are engraved in their own shape, colours and markings.",
    table: { size: "Adult size", tank: "Smallest tank" },
    groups: names.groups,
  },

  animal: {
    alsoSold: (names: string) => `Also known as ${names}.`,
    varieties: "Varieties",
    varietiesNote: "Bred for different colours or fins, these varieties need the same care.",
    lowConfidence: "Treat these figures as a starting point. Few sources cover this animal.",
    unsuitable:
      "Avoid keeping this animal at home. Very few home tanks can give it the space or care it needs.",
    law: "Some countries and states restrict or ban this animal. Check local rules before you buy. Never release it into the wild.",
    size: "Size and space",
    adult: "Adult size",
    adultWide: "Adult width",
    adultShell: "Shell length",
    tank: "Minimum tank size",
    tankLength: (length: string) => `At least ${length} long`,
    group: "Group size",
    groupValue: (n: number) => (n === 1 ? "Can live alone" : `${n} or more`),
    lifespan: "Lifespan",
    years: (low: number, high: number) =>
      low === high ? (low === 1 ? "1 year" : `${low} years`) : `${low} to ${high} years`,
    price: "Price each",
    priceNote: "Typical US shop price",
    origin: "Origin",
    share: "Share of tank capacity",
    shareValue: (litres: string) => `About ${litres} each`,
    shareNote: "Used to estimate stocking level from waste load",
    water: "Water",
    behaviour: "Behaviour and tank mates",
    temperament: names.temper,
    level: names.zone,
    activity: "Activity",
    flow: "Current",
    plants: "With plants",
    shrimp: "With dwarf shrimp",
    difficulty: names.care,
    traits: "Care and safety",
    food: "Food",
    diet: "Diet",
    foods: "Eats",
    waste: "Waste load",
    breeding: "Breeding",
    breedingLevel: "Difficulty",
    sexing: "Telling the sexes apart",
    companions: "Possible tank mates",
    companionsNote: (n: number, total: number) =>
      `Of ${total.toLocaleString("en-US")} other animals in the library, ${plural(n, "passes", "pass")} the checks for water, behaviour and tank size.`,
    adultSize: (size: string) => `${size} as an adult`,
    /** Turtles, whose shell is what the other figures measure. */
    wholeSize: (size: string) => `${size} from nose to tail as an adult`,
    /** The two things that decide whether it can be kept at all. */
    needs: (group: number, tank: string) =>
      group === 1
        ? `It can live alone, in a tank of at least ${tank}.`
        : `Keep ${group} or more, in a tank of at least ${tank}.`,
    care: "What it needs",
    /** `apart` is for animals the library says to keep without other species. */
    companionsNone: (apart: boolean, group: number): string => {
      const answer = apart
        ? "Keep it without other species."
        : "No other animal in the library passes the checks for water, behaviour and tank size.";
      return group > 1 ? `${answer} It needs its own kind: keep ${group} or more.` : answer;
    },
    companionsBusy: "Checking possible tank mates",
    companionLine: (size: string, zone: string) => `${size}, lives ${zone}`,
    more: (group: string) => `Browse ${within(group)}`,
    guides: "Related guides",
  },

  yours: {
    title: "In your tank",
    titleSample: "In the sample tank",
    sampleLine: (volume: string) => `The sample tank holds about ${volume} of water.`,
    setUp: "Set up your own tank",
    tankLine: (name: string, volume: string) => `${name}, ${volume}`,
    /** Which tank the answer is about, for the middle of a sentence. */
    here: { own: "your tank", sample: "the sample tank" },
    checked: (where: string) => `Checked for the animals in ${where}.`,
    kept: (what: string, planned: boolean) =>
      planned ? `Your plan already has ${what}.` : `You already keep ${what}.`,
    plantYes: (where: string) => `Yes, it would grow well in ${where}.`,
    plantMaybe: (where: string) => `With changes, it could grow in ${where}.`,
    plantNo: (where: string) => `No, ${where} doesn’t meet the plant’s needs.`,
    planted: (what: string) => `You already have ${what}.`,
    plantClear: "The light, CO2, water and substrate all suit it.",
    /** A plant that is in the plan but not in the 3D tank yet. */
    place: "Place in the 3D tank",
    outsize: "The adult and the tank are shown to the same scale.",
    outsizeLabel: (animal: string, size: string, tank: string) =>
      `${animal}, adult size ${size}, shown above the tank. The tank is ${tank} long.`,
    add: (what: string) => `Add ${what}`,
    /** The same button where there is little room. */
    addShort: (count: number) => `Add ${count}`,
    addAnyway: (what: string) => `Add ${what} anyway`,
    addAnywayShort: (count: number) => `Add ${count} anyway`,
    added: (what: string) => `Added ${what}`,
    notes: (n: number) => plural(n, "note", "notes"),
    openStock: "Open Stock",
    ask: "Ask about adding this",
    askQuestion: (what: string) => `Can I add ${what} to my tank?`,
  },

  water: {
    inside: (value: string) => `Your tank is within range at ${value}.`,
    above: (value: string, by: string) => `At ${value}, your tank is ${by} above this range.`,
    below: (value: string, by: string) => `At ${value}, your tank is ${by} below this range.`,
    confirm: "Test your water to confirm.",
    temperature: "Temperature",
    ph: "pH",
    gh: "Hardness",
    tempWords: ["Cool", "Warm", "Hot"],
    phWords: ["Acidic", "Neutral", "Alkaline"],
    ghWords: ["Soft", "Medium", "Hard"],
  },

  plantsIndex: {
    title: "Plants",
    filters: {
      light: "Light",
      co2: "Added CO2",
      growth: "Growth rate",
      difficulty: names.care,
      place: "Position in the tank",
      form: "Plant type",
      allForms: "All types",
      tough: "Withstands goldfish and cichlids",
    },
    sorts: {
      best: "Best match",
      name: "Name",
      short: "Shortest first",
      tall: "Tallest first",
      easy: "Easiest first",
      hungry: "Highest nitrate uptake first",
      price: "Lowest price first",
    },
    now: {
      allForms: "all types",
      form: {
        rosette: "rosettes",
        stem: "stem plants",
        carpet: "carpeting plants",
        epiphyte: "plants for rock and wood",
        moss: "mosses",
        floating: "floating plants",
        bulb: "bulbs and tubers",
        fern: "ferns",
        "algae-ball": "algae balls",
      } satisfies Labels<Plant["form"]>,
      light: (level: string) => `for ${level} light`,
      co2: {
        "not-needed": "no added CO2",
        helpful: "better with added CO2",
        required: "needs added CO2",
      } satisfies Labels<Plant["co2"]>,
      growth: (speed: string) => `${speed} growth`,
      care: (level: string) => `${level} to grow`,
      place: {
        foreground: "for the front",
        midground: "for the middle",
        background: "for the back",
        floating: "floating",
        hardscape: "on rock or wood",
      } satisfies Labels<Plant["placement"][number]>,
      tough: "tough enough for goldfish and cichlids",
      sorts: {
        best: "best match first",
        name: "in alphabetical order",
        short: "shortest first",
        tall: "tallest first",
        easy: "easiest first",
        hungry: "highest nitrate uptake first",
        price: "lowest price first",
      },
    },
    line: (height: string, light: string) => `Up to ${height} tall, ${light.toLowerCase()} light`,
    pictures: "Taller plants have taller pictures. Each shows the plant at full height.",
    table: { height: "Height", light: "Light", co2: "Added CO2" },
  },

  plant: {
    alsoSold: (names: string) => `Also known as ${names}.`,
    lowConfidence: "Treat these figures as a starting point. Few sources cover this plant.",
    tall: (size: string) => `Up to ${size} tall`,
    patch: (size: string) => `A patch ${size} wide`,
    depth: (size: string) => `The water is ${size} deep.`,
    /** For small plants, beside a ruler that shows their real size. */
    enlarged: "Shown larger than life.",
    /** The two things that decide whether it can be grown at all. */
    needsLight: {
      low: "Low light is enough.",
      medium: "It needs medium light.",
      high: "It needs high light.",
    } satisfies Labels<Plant["light"]>,
    needsCo2: {
      "not-needed": "It grows without added CO2.",
      helpful: "Added CO2 helps.",
      required: "It needs added CO2.",
    } satisfies Labels<Plant["co2"]>,
    growing: "How to grow it",
    shape: "Size and position",
    light: "Light",
    par: (range: string) => `${range} PAR at the leaves. PAR measures the light plants can use.`,
    co2: "Added CO2",
    growth: "Growth rate",
    difficulty: names.care,
    place: "Position in the tank",
    form: "Plant type",
    height: "Height",
    width: "Width",
    colour: "Colour",
    feeding: "Takes in nutrients through",
    soil: "Substrate (material on the bottom)",
    soilRich: "Rich soil or root tabs (fertiliser tablets)",
    soilAny: "Any substrate",
    nitrate: "Nitrate uptake",
    fish: "With digging or plant-eating fish",
    fishTough: "Usually survives",
    fishSoft: "Gets eaten or uprooted",
    price: "Price",
    priceNote: "Typical US price per pot or bunch",
    water: "Water",
    problems: "Common problems",
    propagation: "How to grow more",
  },

  plantFit: {
    lightLow: (needs: string, have: string) =>
      `It needs ${needs.toLowerCase()} light. Your tank has ${have.toLowerCase()} light.`,
    lightFix: "Use a stronger lamp or choose a plant that needs less light.",
    co2: "This plant needs added carbon dioxide (CO2). Your tank has no CO2 system.",
    co2Fix: "Install a CO2 kit or choose a plant that grows without one.",
    co2Helps: "Without added CO2, it grows more slowly and less densely.",
    soil: "This plant feeds through its roots. The substrate on the bottom of your tank is low in nutrients.",
    soilFix:
      "Push root tabs (fertiliser tablets) into the substrate beside the roots every two or three months.",
    height: (height: string, water: string) =>
      `It can grow to ${height}. The water is ${water} deep, so expect to trim it.`,
    tooTall: (height: string, water: string) =>
      `It grows to at least ${height}. The water is only ${water} deep. The leaves would spread across the surface and shade everything below.`,
    tooTallFix: "Choose a shorter plant.",
    water: (what: string, range: string, have: string) =>
      `Your tank is at ${have}. The best ${what} range for this plant is ${range}.`,
    waterFix:
      "Small differences slow growth. Large differences can cause the leaves to break down.",
    titles: {
      light: "Not enough light",
      co2: "No added CO2",
      soil: "Substrate low in nutrients",
      height: "May outgrow the water depth",
      water: (what: string) => `Check your ${what}`,
    },
  },

  material: {
    types: {
      substrate: "Soil, sand and gravel",
      rock: "Rock",
      wood: "Wood",
      botanical: "Leaves, cones and pods",
      "decor-material": "Decor and building materials",
    } satisfies Labels<Material["type"]>,
    typeOne: {
      substrate: "Substrate (material on the bottom)",
      rock: "Rock",
      wood: "Wood",
      botanical: "Plant material",
      "decor-material": "Decor or building material",
    } satisfies Labels<Material["type"]>,
    placeholder: "Sand, rock, wood",
    typeFilter: "Type",
    allTypes: "All types",
    effectFilter: "Effect on the water",
    effects: {
      any: "Any",
      none: "No change",
      hard: "Raises pH or hardness",
      soft: "Lowers pH or hardness",
      tint: "Tints the water",
    },
    now: {
      allTypes: "All types",
      effects: {
        any: "with any effect on the water",
        none: "that leave the water unchanged",
        hard: "that raise pH or hardness",
        soft: "that lower pH or hardness",
        tint: "that tint the water",
      },
    },
    summaryNone: "No change in pH, hardness or colour",
    alsoSold: (names: string) => `Also known as ${names}.`,
    does: "Effect on the water",
    ph: "pH",
    hardness: "Hardness",
    tannins: "Colour",
    bothValues: { raises: "Raises pH and hardness", lowers: "Lowers pH and hardness" },
    phValues: {
      raises: "Raises pH",
      neutral: "No effect on pH",
      lowers: "Lowers pH",
    } satisfies Labels<Material["ph"]>,
    hardnessValues: {
      raises: "Raises hardness",
      neutral: "No effect on hardness",
      lowers: "Lowers hardness",
    } satisfies Labels<Material["hardness"]>,
    tanninValues: {
      none: "Does not tint the water",
      light: "Tints the water slightly",
      heavy: "Tints the water like tea",
    } satisfies Labels<Material["tannins"]>,
    lasts: "How long it lasts",
    lastsForever: "Does not wear out",
    lastsMonths: (months: number) =>
      `About ${months >= 24 ? plural(Math.round(months / 12), "year", "years") : plural(months, "month", "months")}`,
    lastsNote: "Until it stops affecting the water or runs out of nutrients",
    avoid: "When to avoid it",
    prep: "How to prepare it",
    facts: "Details",
    grain: "Grain size",
    grainValue: (low: number, high: number) =>
      low === high ? `${low} mm` : `${low} to ${high} mm`,
    nutrients: "Feeds plant roots",
    bottom: "Bottom-dwelling animals",
    density: "Weight by volume",
    densityValue: (kg: string) => `${kg} per litre`,
    densityGallon: (lb: string) => `${lb} per gallon`,
    price: "Price",
    priceValue: (range: string) => `${range} per kg`,
    pricePound: (range: string) => `${range} per lb`,
    bottomValues: {
      yes: "Safe for bellies and barbels (whiskers)",
      caution: "Take care with sharp or loose pieces",
      no: "Not safe",
    },
    amount: (depth: string, litres: string, weight: string, cost: string) =>
      `For a layer ${depth} deep, you’ll need about ${litres} or ${weight}. Expect to pay ${cost}.`,
    cappedAmount: (soil: string, sand: string, cost: string) =>
      `Allow about ${soil} of potting soil and ${sand} of quartz sand to cover it. Together they cost about ${cost}.`,
    use: "Use this substrate",
    chosen: "Changed your substrate",
    current: "You already use this substrate.",
    fits: "Yes, no clash found with your animals.",
    fitsWithCare: "Yes, if you choose the pieces carefully.",
    thinkTwice: "Not the best choice. It may not suit some of your animals.",
    unsafe: "No, do not put this in your tank.",
    clash: {
      /** What to test for a material that changes both, only pH or only hardness. */
      tests: { both: "pH and hardness", ph: "pH", hardness: "hardness" },
      raises: (names: string, tests: string) =>
        `You keep animals that do best in soft water: ${names}. If you use it, test ${tests} every week.`,
      lowers: (names: string, tests: string, need: string) =>
        `You keep animals that need ${need}: ${names}. If you use it, test ${tests} every week.`,
      needs: {
        both: "hard water or a pH of at least 7",
        ph: "a pH of at least 7",
        hardness: "hard water",
      },
      unsafe: {
        title: "Unsafe for tank animals",
        detail:
          "The library suggests this material only for dry use, if at all. The section “When to avoid it” explains the risk.",
      },
      rough: {
        title: "Check for sharp edges",
        detail: (names: string) =>
          `Feel each piece and leave out sharp ones. Your ${names} sift, dig or rest on the bottom.`,
      },
    },
    lowConfidence: "Test a piece before you use it. Few sources describe this material.",
  },

  equipment: {
    categories: {
      tank: "Tanks",
      stand: "Stands",
      lid: "Lids",
      filter: "Filters",
      air: "Air pumps",
      heater: "Heaters",
      chiller: "Chillers",
      light: "Lights",
      co2: "CO2",
      test: "Test kits and meters",
      conditioner: "Water conditioners",
      fertiliser: "Fertilisers",
      food: "Food",
      sterilizer: "UV sterilisers",
      tool: "Tools",
    } satisfies Labels<Equipment["category"]>,
    /** Things that come in several sizes, by the id of one of them. The text holds for every size. */
    kinds: {
      "stand-38": {
        title: "Aquarium stands",
        text: "A cabinet or frame made to carry a tank of a given size.",
      },
      "canister-filter-small": {
        title: "Canister filters",
        text: "A sealed bucket that sits below the tank and pushes water through trays of media.",
      },
      "hang-on-back-filter-small": {
        title: "Hang-on-back filters",
        text: "Hangs on the rim, draws water up a tube, passes it through media and spills it back into the tank.",
      },
      "internal-filter-small": {
        title: "Internal power filters",
        text: "A pump and media case that attaches inside the tank.",
      },
      "matten-filter-small": {
        title: "Matten filters",
        text: "A full height sheet of foam across a corner or end of the tank. Air or a small pump moves water through it.",
      },
      "sponge-filter-nano": {
        title: "Sponge filters",
        text: "A foam block driven by an air pump. Bacteria living in the foam process ammonia and nitrite.",
      },
      "sump-kit-diy": {
        title: "Sumps",
        text: "A second tank below the display, with a pump that returns the water.",
      },
      "undergravel-filter-small": {
        title: "Undergravel filters",
        text: "A slotted plate under the gravel. An air pump or powerhead pulls water down through the gravel, where bacteria process the waste.",
      },
      "heater-50w": {
        title: "Submersible heaters",
        text: "Heats the water from inside the tank. Two smaller ones do the job of a large one with more safety.",
      },
      "air-pump-small": {
        title: "Air pumps",
        text: "Pushes air through a tube to a sponge filter or air stone. The bubbles stir the surface, where most of the oxygen enters.",
      },
      "chiller-small": {
        title: "Chillers",
        text: "Takes heat out of the tank water in hot weather.",
      },
      "light-led-budget": {
        title: "LED bars",
        text: "Budget bars give low light at the bottom of the tank. Planted lights are stronger.",
      },
      "uv-inline-small": {
        title: "Inline UV sterilisers",
        text: "Fits into the hose of a canister filter or pump, outside the tank.",
      },
      "gravel-vacuum-small": {
        title: "Gravel vacuums",
        text: "A tube and hose that lift waste from the bottom while they drain water into a bucket.",
      },
      "magnet-cleaner-small": {
        title: "Magnetic glass cleaners",
        text: "Two magnets hold a scrubbing pad against the inside of the glass, so your hands stay dry.",
      },
    },
    around: "Around the tank",
    scale: "Shown to the same scale, at the usual length for their volume.",
    category: "Category",
    allCategories: "All categories",
    placeholder: "Filter, heater, test kit",
    mine: (volume: string) => `For tanks holding ${volume}`,
    size: "Tank size",
    anySize: "Any tank size",
    now: {
      allCategories: "All categories",
      any: "for any tank size",
      mine: (volume: string) => `for tanks holding ${volume}`,
    },
    fits: "Yes, it’s the right size for your tank.",
    tooSmall: "No, it’s for smaller tanks.",
    tooBig: "No, it’s for larger tanks.",
    holds: (volume: string) => `Your tank holds ${volume} when full.`,
    rightSize: "Find equipment for your tank size",
    numbers: "Size and costs",
    forTank: "Tank size",
    price: "Price",
    power: "Power",
    watts: (range: string) => `${range} W`,
    noPower: "Uses no electricity",
    runningValue: (cost: string) => `About ${cost} a month for electricity`,
    runningBasis: {
      always: ({ price }: RunningBasis) => `Assumes continuous use at ${price} per kWh.`,
      light: ({ price, hours }: RunningBasis) => `Assumes ${hours} h a day at ${price} per kWh.`,
      heater: ({ price, room }: RunningBasis) =>
        `Based on the heat your tank loses in a room at ${room}, with electricity at ${price} per kWh. Heat from your light and filter lowers the cost. So does a lid.`,
    },
    parts: "Replacement parts",
    partsValue: (range: string) => `${range} a year`,
    partsNone: "None",
    bestFor: "Best for",
    drawbacks: "Drawbacks",
    sizing: "Choosing the right size",
    maintenance: "Maintenance",
    lowConfidence: "Check the label. Few sources give prices or figures for this item.",
  },

  problem: {
    placeholder: "Describe what you see",
    categories: {
      disease: "Disease",
      parasite: "Parasites",
      "water-quality": "Water quality",
      behaviour: "Behaviour",
      algae: "Algae",
      "plant-deficiency": "Plant problems",
      pest: "Pests",
      equipment: "Equipment problems",
    } satisfies Labels<Problem["category"]>,
    category: "Category",
    allCategories: "All categories",
    now: {
      allCategories: "All problems",
      urgency: {
        any: "of any urgency",
        "act-today": "to act on today",
        "act-this-week": "to act on this week",
        watch: "to watch for changes",
      } satisfies Labels<Problem["urgency"] | "any">,
    },
    table: { name: "Problem", signs: "Signs" },
    urgencyFilter: "Urgency",
    anyUrgency: "Any urgency",
    urgency: {
      "act-today": "Act today",
      "act-this-week": "Act this week",
      watch: "Watch for changes",
    } satisfies Labels<Problem["urgency"]>,
    alsoSold: (names: string) => `Also known as ${names}.`,
    signs: "Signs to look for",
    first: "Do this first",
    cause: "Possible causes",
    treatment: "Treatment",
    prevention: "Prevention",
    cautions: "Precautions",
    sensitive: (animals: string) => `${animals} can react badly to some treatments.`,
    sensitiveNote:
      "Before adding any treatment, check the label for warnings about each of these animals.",
    sensitiveNone:
      "None of your animals are known to be sensitive to medicines. Check the label before treatment.",
    similar: "Other possible causes",
    ask: "Ask what to do next",
    question: (name: string) => `Could “${name}” be the problem in my tank? What should I do?`,
    vet: "Contact a vet who treats fish if you’re unsure. This page cannot replace veterinary advice.",
    lowConfidence: "Go slowly and watch closely. Sources are limited or disagree.",
    lowConfidenceUrgent:
      "Start the first steps below now. Sources are limited or disagree, so watch closely as you go.",
    guides: "Related guides",
  },

  guide: {
    categories: {
      "getting-started": "Getting started",
      water: "Water",
      "fish-care": "Animal care",
      plants: "Plants",
      equipment: "Equipment",
      aquascaping: "Layout and decor",
      health: "Health",
      maintenance: "Maintenance",
      "special-tanks": "Special tanks",
      "ethics-safety": "Safety and ethics",
      costs: "Costs",
    } satisfies Labels<Article["category"]>,
    placeholder: "New tanks, water changes",
    topic: "Topic",
    allTopics: "All topics",
    byline: (category: string, minutes: string) => `${category}. ${minutes}.`,
    minutes: (n: number) => (n === 1 ? "1 minute to read" : `${n} minutes to read`),
    keyFacts: "Key facts",
    contents: "In this guide",
    words: "Terms in this guide",
    questions: "Ask about your tank",
    questionsNote: "Choose a question to get an answer based on your tank.",
    related: "Read next",
    lowConfidence: "Sources disagree on some points in this guide.",
  },

  term: {
    placeholder: "Find a term",
    table: { term: "Term", meaning: "Meaning" },
    letters: "Browse by letter",
    /** At the foot of a letter, on phones. */
    nextLetter: (letter: string) => `Go to ${letter}`,
    see: "See also",
    ask: "Ask how this affects your tank",
    question: (term: string) => `What does ${term} mean for my tank?`,
    related: "Related terms",
    guides: "Guides using this term",
  },

  missing: {
    title: "Page not found",
    body: "This page may have been renamed or merged. Search the library or browse a section.",
    search: "Search the library",
    action: (kind: string) => `Browse ${kind.toLowerCase()}`,
  },

  values: {
    temperament: names.tempers,
    difficulty: names.cares,
    breeding: {
      easy: "Easy",
      moderate: "Moderate",
      advanced: "Advanced",
      "not-in-aquaria": "Not bred in home tanks",
    } satisfies Labels<Species["breeding"]>,
    diet: {
      herbivore: "Plants and algae",
      omnivore: "Plants and animals",
      carnivore: "Meat and live food",
      detritivore: "Debris and leftovers",
      "filter-feeder": "Particles in the water",
    } satisfies Labels<Species["diet"]>,
    level: names.zones,
    levelNow: names.zonesNow,
    flow: { low: "Gentle", moderate: "Moderate", high: "Strong" } satisfies Labels<Species["flow"]>,
    plantSafe: {
      yes: "Leaves plants alone",
      caution: "May nibble or uproot some",
      no: "Eats or uproots plants",
    } satisfies Labels<Species["plantSafe"]>,
    shrimpSafe: {
      yes: "Leaves dwarf shrimp alone",
      caution: "Eats young shrimp",
      no: "Eats dwarf shrimp",
    } satisfies Labels<Species["shrimpSafe"]>,
    activity: ["Hardly moves", "Unhurried", "Steady", "Lively", "Always on the move"],
    light: { low: "Low", medium: "Medium", high: "High" } satisfies Labels<Plant["light"]>,
    co2: {
      "not-needed": "Not needed",
      helpful: "Helps",
      required: "Needed",
    } satisfies Labels<Plant["co2"]>,
    growth: { slow: "Slow", medium: "Medium", fast: "Fast" } satisfies Labels<Plant["growth"]>,
    form: {
      rosette: "Rosette",
      stem: "Stem plant",
      carpet: "Carpeting plant",
      epiphyte: "Grows on rock and wood",
      moss: "Moss",
      floating: "Floating plant",
      bulb: "Bulb or tuber",
      fern: "Fern",
      "algae-ball": "Algae ball",
    } satisfies Labels<Plant["form"]>,
    placement: {
      foreground: "Front",
      midground: "Middle",
      background: "Back",
      floating: "Floating",
      hardscape: "On rock or wood",
    } satisfies Labels<Plant["placement"][number]>,
    feeding: {
      roots: "Roots",
      "water-column": "Leaves, from the water",
      both: "Roots and leaves",
    } satisfies Labels<Plant["feeding"]>,
    colour: {
      green: "Green",
      red: "Red",
      bronze: "Bronze",
      purple: "Purple",
      variegated: "Variegated",
    } satisfies Labels<Plant["colour"]>,
    uptake: ["Hardly any", "A little", "A fair amount", "A lot", "More than most plants"],
    yes: "Yes",
    no: "No",
    flags,
    waste: {
      low: "Low for its size",
      typical: "Typical for its size",
      high: "High for its size",
    },
  },
} as const;

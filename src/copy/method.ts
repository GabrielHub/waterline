import type { KbKind } from "../data/schema";
import type { StockingBand } from "../domain/stocking";
import type { Severity } from "../domain/types";

/** The page that explains how answers are worked out: src/pages/method. */
export const method = {
  contents: "On this page",
  summary:
    "Waterline bases its answers on research from the library. The rules and calculations run on your device, so the same tank details give you the same results.",
  caution:
    "Use these estimates for planning. Trust your water tests and your animals’ behaviour over any advice here.",

  /** Only where the optional backend is switched on. docs/backend.md says the same, and the code is in src/advisor/remote.ts. */
  sent: [
    "When you ask a question, Waterline’s server passes it to Claude, an AI model by Anthropic. Answers written by Claude are marked. Claude also receives up to four earlier questions with their answers, the tank’s size, water, equipment, animals and plants, your last five water tests, and the experience and time you entered. Anthropic may keep this for 30 days.",
    "The server receives the rest of the tank’s plan as well, including its name, for the calculations Claude asks for. It stores no questions or answers. Your diary, notes on water tests, finished jobs, the dates you added animals and your other tanks are never sent.",
  ],

  sampleName: "the sample tank",

  stocking: {
    title: "Stocking level",
    lead: "Your stocking level estimates how much of your tank’s capacity your animals use as adults. The default method, Waste load, allows for both waste and swimming space.",
    waste: "Water to dilute waste",
    wasteBody:
      "Waterline estimates adult weight from length and body shape. It raises that weight to the power of 0.8 to estimate food intake and waste. In this calculation, one large fish produces less waste than small fish of the same combined weight, but far more than small fish of the same combined length. Active animals count a little more, and messy eaters can count a lot more.",
    room: "Room to swim",
    roomBody:
      "Longer fish need more room, but a fish twice as long needs less than twice the space. Solitary fish get the full allowance. Fish that swim in groups share space, so each gets a smaller allowance. For shrimp, snails and other animals that crawl, only waste counts.",
    sum: "Your tank holds less water than the size on the label suggests. The gap below the rim, stones and substrate (the material on the bottom) all take up space. Waterline estimates capacity from the water volume, with extra allowances for stronger filtration and plants. It adds up the volume all your animals need and shows it as a percentage of that capacity.",

    compareTitle: "One adult, three figures",
    compareNote: (oscar: string, rule: string) =>
      `One oscar counts as about ${oscar} neon tetras by waste load and about ${rule} by length alone. Length rules count shrimp, snails and other animals that crawl at a tenth of their length.`,
    compareColumns: {
      animal: "Animal",
      size: "Adult length",
      model: "Waste load",
      rule: { L: "1 cm per litre", gal: "1 inch per US gallon" },
    },

    yoursTitle: (name: string) => `Stocking level for ${name}`,
    each: "Per animal",
    together: "Total",
    animals: "All animals",
    water: "Estimated water volume",
    filter: (percent: number) => `Stronger filter (+${percent}%)`,
    plants: (percent: number) => `Plants (+${percent}%)`,
    capacity: "Estimated capacity",
    level: "Stocking level",
    emptyTank: "Add animals to see how much of your tank’s capacity each one uses.",
    lengthRule: (name: string) =>
      `This table uses your chosen rule of ${name}. Waterline uses Waste load by default.`,

    bandsTitle: "What the levels mean",
    range: (from: number, to: number | null) =>
      to === null ? `Over ${from}%` : from === 0 ? `Up to ${to}%` : `Over ${from}% to ${to}%`,
    bands: {
      comfortable:
        "Aim for this level in your first tank. It leaves some leeway if a water change is late.",
      moderate: "Normal for a settled tank with regular water changes.",
      full: "There’s little room to spare. Water quality can suffer if you miss a week’s water change.",
      high: "Keep fewer animals or choose smaller species. A stronger filter and more plants only help a little.",
      severe:
        "Reduce the number of animals now. Waste is likely to build up faster than your tank can deal with it.",
    } satisfies Record<StockingBand, string>,

    limits: {
      adults:
        "Waterline uses adult sizes. If your animals are young, your tank may look empty for a long time even when the estimate says it’s full.",
      fitted:
        "The allowances for waste and space are estimates. They were adjusted to match how most keepers would rate the same stocking plans.",
      margin:
        "A few percentage points make little difference. Treat 85% and 90% as the same estimate.",
      separate:
        "Waterline checks separately whether your animals can live together and whether your tank is long enough for them.",
    },
  },

  company: {
    title: "What can live together",
    lead: "When you add an animal or plant, Waterline checks whether it suits your tank and everything in it. You’ll see an explanation for each problem it finds. There’s no overall score.",
    levelsTitle: "What the messages mean",
    levelsNote:
      "There are three kinds. Stock shows these for an oscar and 10 neon tetras in the sample tank.",
    levels: {
      stop: "Don’t go ahead. An animal is likely to get hurt or go without something it needs.",
      warn: "Fix this first. The message explains the risk and what to change.",
      note: "Worth reading before you go ahead. It doesn’t rule out your plan.",
    } satisfies Record<Severity, string>,
    checksTitle: "What Waterline checks",
    checks: {
      water: {
        name: "Water",
        body: "Do the temperature, pH and hardness ranges for your animals overlap? Does your water suit your animals and plants?",
      },
      space: {
        name: "Space",
        body: "Does your tank meet each animal’s minimum volume and length? Waterline also checks the stocking level, group sizes and crowding at the top, middle and bottom.",
      },
      predators: {
        name: "Predators and prey",
        body: "Could one animal eat another? Waterline compares their length and bulk as adults, checks the predator’s diet and flags risks to adult shrimp, young shrimp and snails.",
      },
      behaviour: {
        name: "Behaviour",
        body: "Could animals fight over territory, bully others or nip fins? Waterline checks for rivals of the same or similar species and for species that need a tank of their own. It also says when to limit the number of males.",
      },
      equipment: {
        name: "Equipment",
        body: "Do the heater, filter, water flow and surface movement suit your animals? Is there a lid for animals that jump? Is the filter still building up the bacteria that break down waste, or did your latest water test show ammonia or nitrite?",
      },
      layout: {
        name: "Plants and layout",
        body: "Could animals eat or dig up plants? Waterline also checks for hiding places, substrate that is too coarse or shallow, and soil, wood or stones that change the water chemistry.",
      },
      safety: {
        name: "Safety and local laws",
        body: "Could an animal harm you with venom or an electric shock? Waterline also checks for animals that react badly to medicines and species restricted in some places.",
      },
    },
    limits: {
      individuals:
        "Even animals of the same species behave differently. One betta may ignore shrimp while another eats them.",
      unseen:
        "The checks can’t account for how you arrange your tank, how well you feed your animals or the order you add them in. All three can affect how they get on.",
      silence:
        "If you see no messages, the checks found no known problems. That’s no guarantee your animals will get on.",
    },
  },

  forecast: {
    title: "Water quality forecast",
    lead: "Waterline calculates how your tank water may change in steps of half an hour. The forecast shows one estimate per day for each reading.",
    steps: {
      food: "Your animals release ammonia as they digest food. How much they release depends on their weight and how much protein is in the food.",
      bacteria:
        "One group of bacteria turns ammonia into nitrite. Another turns nitrite into nitrate. Both groups grow when they have food and shrink without it. The space available on filter material, substrate, glass and plants limits their growth. They work more slowly in cold or acidic water, or when oxygen is low.",
      plants:
        "Plants take up nitrogen, starting with ammonia. They take up more when there’s more light and carbon dioxide.",
      hardness:
        "Carbonate hardness helps keep pH stable. As bacteria break down waste, they use up some of that hardness. Waterline estimates pH from the carbonate hardness left and the carbon dioxide in the water.",
      gases:
        "Oxygen and carbon dioxide move between the water and the air at the surface. Water flow and air stones speed this up.",
      dilution:
        "A water change dilutes waste and adds whatever is dissolved in your tap water. As water evaporates, it leaves dissolved substances behind, so they become more concentrated.",
    },
    chartTitle: "Ammonia and nitrite in a new tank",
    chartNote: (name: string) =>
      `This example shows ${name} with a new filter and leaves out any water tests. It starts without animals and uses bottled ammonia to feed the bacteria. Once the filter clears a dose within a day twice in a row, any animals in the plan are added in groups. Some groups may arrive after the chart ends.`,
    ammonia: "Ammonia",
    nitrite: "Nitrite",
    dayLabel: "Day",
    day: (n: number) => `Day ${n}`,
    ppm: (value: string) => `${value} ppm`,
    numbersTitle: "Values used in the forecast",
    numbersNote:
      "The values in bold come from the library. Each range shows how far the true value may differ, based on sources or an estimate. A wider range means less certainty in that part of the forecast.",
    numbers: {
      "dry-feed-protein-fraction": { label: "Protein in dry food", unit: "% by weight" },
      "tan-per-kg-protein": {
        label: "Ammonia from food",
        unit: " g of nitrogen per kg of protein eaten",
      },
      "oxygen-use-per-kg-feed": {
        label: "Oxygen used by animals",
        unit: " kg per kg of food",
      },
      "nitrification-rate-sponge": {
        label: "Ammonia removal by mature filters",
        unit: " g of nitrogen per m² of filter surface per day",
      },
      "aob-half-saturation-oxygen": {
        label: "Ammonia breakdown at half speed",
        unit: " mg/L of oxygen",
      },
      "nob-half-saturation-oxygen": {
        label: "Nitrite breakdown at half speed",
        unit: " mg/L of oxygen",
      },
      "aob-temperature-theta": {
        label: "Ammonia breakdown in warmer water",
        unit: (degree: string) => `% faster per ${degree}`,
      },
      "nob-temperature-theta": {
        label: "Nitrite breakdown in warmer water",
        unit: (degree: string) => `% faster per ${degree}`,
      },
      "plant-n-uptake-medium-light": {
        label: "Plant uptake in medium light",
        unit: " mg of nitrogen per m² of tank floor per day",
      },
    },
    limits: {
      timing:
        "A new filter usually takes four to eight weeks to build up enough bacteria without animals in the tank. The growth rates of both groups were set together to give a similar time. Your filter may be ready weeks earlier or later.",
      unseen:
        "The forecast can’t account for medicines, a dead animal behind the filter or a clogged sponge.",
      readings:
        "The forecast on the Plan page starts from the water details you enter and is corrected by your recent water tests. If those details are estimates, it can show the overall trend but can’t predict exact values.",
      tests: "Never skip a water test because the forecast looks good.",
    },
  },

  research: {
    title: "Research and sources",
    lead: "AI agents compiled the library records from published species databases, care guides, veterinary manuals, university papers and manufacturers’ documentation. No vet, biologist or other human expert has reviewed the records.",
    recordsTitle: "Evidence for library records",
    kinds: {
      species: "Animals",
      plants: "Plants",
      materials: "Materials",
      equipment: "Equipment",
      products: "Products",
      problems: "Health and algae",
      articles: "Guides",
      glossary: "Glossary",
      parameters: "Reference values",
    } satisfies Record<KbKind, string>,
    columns: {
      kind: "Category",
      records: "Records",
      high: "Good",
      medium: "Fair",
      low: "Limited",
    },
    noConfidence: "Not rated",
    confidenceNote:
      "Each rated record says how good its evidence is, beside its sources. If the evidence is limited, use the record as a starting point and get a second opinion before you act. Glossary entries have no rating.",
    checkTitle: "How AI checked the records",
    check: (checked: string, records: string, corrections: string) =>
      `A second AI model checked ${checked} of ${records} records, searching the web for errors in each one. Waterline made ${corrections} corrections. Each correction had to cite a page that supported it.`,
    estimatesTitle: "What Waterline estimates",
    estimates:
      "Prices, waste factors and activity levels are estimates. A waste factor describes how much waste an animal produces for its size. An activity level describes how much it swims. Both affect your stocking level when you use Waste load. Waste factors also affect the forecast.",
    limits: {
      mistakes:
        "Check the sources before you make a decision that’s hard to undo. Both AI models can make the same mistake.",
      local:
        "Prices are estimates for US shops and change often. Laws vary by country and state. Check local rules before you keep a restricted species.",
      pictures:
        "Pictures of animals and plants show 3D models made for Waterline, not photos. Living ones can look different.",
      illness: "If an animal is ill, contact a vet who treats fish.",
    },
    sitesTitle: "Most cited sites",
    sitesNote: (sites: string, pages: string) =>
      `The library cites ${pages} different pages across ${sites} sites. The number beside each site shows how many records cite it.`,
    allSites: (n: string) => `Show all ${n} sites`,
    newTab: "opens in a new tab",
    parametersTitle: (n: string) => `Show all ${n} reference values`,
    parameterRange: (low: string, high: string) => `Range ${low} to ${high}`,
  },

  limitsTitle: "Limits",
} as const;

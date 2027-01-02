import type { Plant } from "../data/schema";

const many = (count: number, one: string, more: string): string =>
  count === 1 ? `1 ${one}` : `${count} ${more}`;

/** How a shop sells each form of plant. */
const SOLD_AS: Partial<Record<Plant["form"], readonly [one: string, more: string]>> = {
  stem: ["bunch", "bunches"],
  moss: ["portion", "portions"],
  floating: ["portion", "portions"],
  "algae-ball": ["ball", "balls"],
};

/** Ornaments whose id is not their name on the shelf of the Tank page, in public/assets/decor/index.json. */
const ORNAMENTS: Readonly<Record<string, string>> = {
  "amphora-broken": "Broken amphora",
  "amphora-whole": "Roman amphora",
  "barnacle-barrel": "Barrel with barnacles",
  "betta-log": "Floating betta log",
  "brass-diving-helmet": "Diving helmet",
  "broken-marble-column": "Broken column",
  "bronze-lion-head-spout": "Lion head spout",
  "cichlid-stone": "Hollow ceramic stone",
  "coconut-hide": "Coconut shell hide",
  "glass-floats": "Glass net floats",
  "marble-arch-ruin": "Ruined arch",
  "marble-steps": "Worn steps",
  "moss-bridge": "Mossy stone bridge",
  "pleco-tube": "Pleco breeding tube",
  "resin-castle": "Castle with two towers",
  "rock-cave": "Layered rock cave",
  "ship-bow-wreck": "Shipwreck bow",
  "ships-wheel": "Ship’s wheel",
  "stone-well": "Old stone well",
  "sunken-chest": "Treasure chest",
  "terracotta-pot-tipped": "Tipped terracotta pots",
  "travertine-temple-ruin": "Ruined temple",
  "victorian-iron-gate-piece": "Iron gate fragment",
};

/** Words for the list to take to the shop: src/domain/shopping.ts. */
export const SHOPPING_COPY = {
  plant: (name: string, form: Plant["form"] | undefined, count: number) => {
    const [one, more] = (form && SOLD_AS[form]) ?? ["pot", "pots"];
    return `${name}, ${many(count, one, more)}`;
  },
  ornament: (asset: string, count: number) => {
    const words = asset.replaceAll("-", " ");
    const name = ORNAMENTS[asset] ?? words.charAt(0).toUpperCase() + words.slice(1);
    return count === 1 ? name : `${name}, ${count}`;
  },
  scape: {
    weight: (name: string, weight: string, count: number) =>
      `${name}, about ${weight} in ${many(count, "piece", "pieces")}`,
    pieces: (name: string, count: number) => `${name}, ${many(count, "piece", "pieces")}`,
    packs: (name: string, count: number) => `${name}, ${many(count, "pack", "packs")}`,
  },
  bags: (name: string, count: number, size: string) =>
    `${name}, ${count === 1 ? `1 bag of ${size}` : `${count} bags of ${size}`}`,
  tools: {
    vacuum: "Gravel vacuum",
    net: "Fish net",
    thermometer: "Thermometer",
    bucket: "Bucket used only for your tank",
    pad: "Algae pad for the glass",
  },

  trips: {
    now: {
      title: "Buy now",
      note: "This is what it takes to set up, plant and start your tank. Leave the animals in the shop for now.",
      /** For a tank that holds water. */
      missing: "Still to buy",
      missingNote: "Your plan has these, but you have not ticked them off as yours.",
    },
    planting: {
      title: "Planting day",
      note: "Buy plants on the day you plant them.",
    },
    ready: {
      title: "Once the filter is ready",
      /** For animals that wait for an older tank. */
      settled: "Once your tank has settled",
      note: (week: number) => `Around week ${week}.`,
      unsure: "Your tests tell you when.",
    },
    later: {
      title: (week: number) => `From week ${week}`,
      unsure: (weeks: number) =>
        `${weeks === 1 ? "1 week" : `${weeks} weeks`} after the first animals`,
    },
  },

  lines: {
    tank: (size: string) => `Tank, ${size}`,
    kit: (size: string) => `Starter kit, ${size}`,
    /** `tank` arrives as "a 20-gallon long tank". */
    stand: (tank: string) => `Stand for ${tank}`,
    lid: (length: string, width: string) => `Glass lid, ${length} × ${width}`,
    filters: {
      sponge: "Sponge filter",
      hob: "Hang-on-back filter",
      internal: "Internal filter",
      canister: "Canister filter",
      matten: "Mat filter",
      sump: "Sump",
      none: "Filter",
    },
    lights: {
      low: "Basic LED light",
      medium: "LED light for plants",
      high: "Strong LED light for plants",
    },
    ammoniaBinder: "Water conditioner that also binds ammonia",
  },
  details: {
    sides: (size: string) => `The inside measures ${size}.`,
    lid: "Measure the rim of your tank before you buy it.",
    flow: (range: string) => `Look for ${range} per hour on the box.`,
    /** `tank` as above. */
    sponge: (tank: string) => `Choose one sold for ${tank} or a larger one.`,
    light: (length: string) => `For a tank ${length} long.`,
    air: "Buy airline tubing and a check valve with it.",
    chloramine: "Your tap water contains or may contain chloramine, so a basic one is not enough.",
    testKit: "It has to show ammonia, nitrite, nitrate and pH. Drops are more exact than strips.",
    order: "Shops seldom have these in stock. Ask them to order, or buy online.",
    specialist: "Try an aquarium shop. Chain pet shops seldom have these.",
  },
  text: {
    box: "[ ]",
    total: (amount: string) => `Left to pay: ${amount}`,
  },
} as const;

import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import { inSentence, names } from "../../../copy/names";
import type { Kb, Plant, Species } from "../../../data";
import { classIn, isEquipmentOf } from "../../../data/classes";
import type { WaterSpec } from "../../../domain/types";
import { matchesAnimal, readAnimalFilters, sortAnimals } from "./animalFilters";
import { patched } from "./params";
import type { Patch } from "./params";
import { libraryPath } from "./paths";
import { matchesPlant, readPlantFilters, sortPlants } from "./plantFilters";

/* A search such as "low light plants" or "heater" asks for a list, not for one record. */

type Listed = "species" | "plants";

interface Rule {
  kind: Listed;
  asks: RegExp;
  patch: Patch;
  /** What the filter is called: in place of "animals" or "plants", before it, or after it. */
  noun?: string;
  before?: string;
  after?: string;
}

const animals = library.animals.now;
const plants = library.plantsIndex.now;

const plant = (asks: RegExp, patch: Patch, words: Omit<Rule, "kind" | "asks" | "patch">): Rule => ({
  kind: "plants",
  asks,
  patch,
  ...words,
});
const animal = (
  asks: RegExp,
  patch: Patch,
  words: Omit<Rule, "kind" | "asks" | "patch">,
): Rule => ({ kind: "species", asks, patch, ...words });

const RULES: readonly Rule[] = [
  plant(/\blow[ -]?light\b/g, { light: "low" }, { after: plants.light("low") }),
  plant(/\b(high|bright)[ -]?light\b/g, { light: "high" }, { after: plants.light("high") }),
  plant(
    /\b(no|without) (added )?co2\b/g,
    { co2: "not-needed" },
    { after: plants.co2["not-needed"] },
  ),
  plant(/\bfast[ -]growing\b/g, { growth: "fast" }, { after: plants.growth("fast") }),
  plant(/\b(easy|beginners?)\b/g, { care: "easy" }, { after: plants.care("easy") }),
  plant(/\b(carpet|carpeting)\b/g, { form: "carpet" }, { noun: plants.form.carpet }),
  plant(/\bfloating\b/g, { form: "floating" }, { noun: plants.form.floating }),
  plant(/\bstem\b/g, { form: "stem" }, { noun: plants.form.stem }),
  plant(/\bmoss(es)?\b/g, { form: "moss" }, { noun: plants.form.moss }),
  plant(/\bferns?\b/g, { form: "fern" }, { noun: plants.form.fern }),
  plant(/\bforeground\b/g, { place: "foreground" }, { after: plants.place.foreground }),
  plant(/\bbackground\b/g, { place: "background" }, { after: plants.place.background }),
  animal(/\bpeaceful\b/g, { temper: "peaceful" }, { before: animals.temper.peaceful }),
  animal(
    /\b(easy|easiest) (to|for) (breed|breeding)\b/g,
    { breeding: "easy" },
    { after: living.animals.easyToBreed.words },
  ),
  animal(/\b(easy|beginners?)\b/g, { care: "easy" }, { after: animals.care("easy") }),
  animal(/\b(cold|cool)[ -]?water\b/g, { water: "cool" }, { after: animals.water.cool }),
  animal(/\bhard[ -]?water\b/g, { water: "hard" }, { after: animals.water.hard }),
  animal(/\bsoft[ -]?water\b/g, { water: "soft" }, { after: animals.water.soft }),
  animal(/\bbrackish\b/g, { water: "brackish" }, { after: animals.water.brackish }),
  ...(Object.keys(names.groups) as (keyof typeof names.groups)[]).map((group) => {
    const label = names.groups[group];
    return animal(
      new RegExp(`\\b${label.replace(/s$/, "")}s?\\b`, "gi"),
      { group },
      {
        noun: inSentence(label),
      },
    );
  }),
];

/** What a search calls a list as a whole, and the words that carry no meaning in it. */
const WHOLE: Readonly<Record<Listed, RegExp>> = {
  species: /\b(fish|fishes|animals?|species)\b/g,
  plants: /\bplants?\b/g,
};
const FILLER = /\b(a|the|for|with|and|to|keep|grow|aquarium|tank|best|good|water)\b|[^a-z0-9]/g;

export interface Offer {
  kind: Listed | "equipment" | "products";
  to: string;
  text: string;
  /** The first few of the list, to show what is in it. Empty where the results under it do that. */
  first: readonly (Species | Plant)[];
  /** The same thing as shops sell it. */
  also?: { to: string; text: string };
}

const FIRST = 5;

function offerOf(kind: Listed, query: string, kb: Kb, mine: WaterSpec): Offer | null {
  let rest = query;
  const used = RULES.filter((rule) => {
    if (rule.kind !== kind) return false;
    const next = rest.replace(rule.asks, " ");
    const said = next !== rest;
    rest = next;
    return said;
  });
  // One word that is not understood, and the list would not be what was asked for.
  if (!used.length || rest.replace(WHOLE[kind], "").replace(FILLER, "")) return null;
  const params = used.reduce((all, rule) => patched(all, rule.patch), new URLSearchParams());
  const found =
    kind === "plants"
      ? sortPlants(
          kb.plants.filter((p) => matchesPlant(p, readPlantFilters(params))),
          "easy",
        )
      : sortAnimals(
          kb.species.filter((s) => matchesAnimal(s, readAnimalFilters(params), mine)),
          "easy",
        );
  if (!found.length) return null;
  const words = [
    ...used.flatMap((rule) => rule.before ?? []),
    used.find((rule) => rule.noun)?.noun ?? inSentence(library.kinds[kind]),
    ...used.flatMap((rule) => rule.after ?? []),
  ];
  return {
    kind,
    to: `${libraryPath(kind)}?${params.toString()}`,
    text: library.search.offer(found.length, words.join(" ")),
    first: found.slice(0, FIRST),
  };
}

const lowered = (label: string): string => (/^[A-Z]{2}/.test(label) ? label : inSentence(label));
const productOffer = (
  patch: Patch,
  count: number,
  what: string,
): Omit<Offer, "first" | "kind"> => ({
  to: `${libraryPath("products")}?${patched(new URLSearchParams(), patch).toString()}`,
  text: library.search.offer(count, what),
});

/** "Heater" asks for the heaters: how to choose one, and those on sale. "Fluval" asks for all of a brand. */
function shopOffer(query: string, kb: Kb): Offer | null {
  const brand = kb.products.find((p) => p.brand.toLowerCase() === query.trim())?.brand;
  if (brand) {
    const count = kb.products.filter((p) => p.brand === brand).length;
    const offer = productOffer({ brand }, count, library.search.fromBrand(brand));
    return { kind: "products", first: [], ...offer };
  }
  const asked = classIn(query);
  // Salt is one thing among the medicines, and its own entry says more than a list.
  if (!asked || asked.rest.length || asked.of.active) return null;
  const { of } = asked;
  const kind = of.product;
  const sold = kb.products.filter((p) => p.kind === kind);
  const also = sold.length
    ? productOffer(
        { kind },
        sold.length,
        library.search.sold(lowered(library.products.kinds[kind])),
      )
    : undefined;
  const category = kb.equipment.find((e) => isEquipmentOf(of, e))?.category;
  // Kits stand among the tanks and have no list of their own.
  if (!category || category === "tank")
    return also ? { kind: "products", first: [], ...also } : null;
  const count = kb.equipment.filter((e) => e.category === category).length;
  return {
    kind: "equipment",
    to: `${libraryPath("equipment")}?category=${category}`,
    text: library.search.offer(
      count,
      library.search.types(lowered(library.equipment.categories[category])),
    ),
    first: [],
    also,
  };
}

/** The filtered list that a search describes, where every word of it is understood. */
export function offerFor(query: string, kb: Kb, mine: WaterSpec): Offer | null {
  // Without a question the parts of the library that answer it may not be there.
  if (!query.trim()) return null;
  const asked = query.toLowerCase();
  const [first, second]: readonly Listed[] =
    asked.search(WHOLE.plants) >= 0 ? ["plants", "species"] : ["species", "plants"];
  return (
    offerOf(first, asked, kb, mine) ?? offerOf(second, asked, kb, mine) ?? shopOffer(asked, kb)
  );
}

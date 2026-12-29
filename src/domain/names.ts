import type { Species } from "../data/schema";

/** Words that keep their capital in the middle of a sentence. People and places, not facts about animals. */
const PROPER = new Set(
  "Adonis Africa African Agassiz Ajamaru Alenquer Amano Amazon America American Angostura Annie Apollo Araguaia Aru Asia Asian Assamese Australia Australian Axelrod Barito Bengal Bintan Boeseman Bolivian Bordeaux Borneo Brazilian Brichard Brunei Bulgarian Burma Burmese Burton Cajun Cameroon Canadian Canara Celebes Ceylon China Chinese Chilumba Chitande Christmas Colombian Congo Cope Costa Cuba Cuban Cupid Cutter Daisy Dempsey Denison Desana Dinghani Dutch Egyptian Endler Epsom Eurasian European Everglades Florida Fowler Freiberg Fuller Gangetic German Gosse Guapore Guyana Heckel Hendra Honduran Hongi Horseman Howong Icana Inca India Indian Indonesian Israeli Jack Jamaican Japan Japanese Java Javan Javanese Jenny Kamaka Kansu Kanu Katibas Kedagang Krabi Kubuna Kutubu Kyburz Kyoga Lacerda Laos Loreto Louisiana Lwanda MacMaster Madagascar Mahachai Maingano Malawi Malaysian Malili Mandor Manten Marlier Matano Mayan Medusa Mexican Midas Miguelito Misool Moscow Mozambique Myanmar Nanjenshan Napo Nicaragua Nile Odessa Orinoco Ortega Osiris Pacific Panduro Para Paraguay Penang Peru Philippine Poso Raphael Reni Rosemary Salvin Salween Sanga Schwartz Selangor Senegal Siamese Singapore Spanish Sterba Sulawesi Sumatra Sumbu Sunda Taiwan Tanganyika Tanganyikan Tapajos Tequila Texas Thai Thailand Tibee Toba Toraja Trewavas Trinidad Tropica Unzan Uruguay Venezuelan Vesuvius Vietnamese Vulcan Walstad Windelov Xingu Yoma Zaire".split(
    " ",
  ),
);

/** Names of several words, where a word alone would be written small: "river", "lake", "black". */
const PHRASES = [
  "Aqua Soil Amazonia",
  "Black Diamond blasting",
  "Bloody Mary",
  "Buenos Aires",
  "CaribSea Eco-Complete",
  "Cross River",
  "Fluval Stratum",
  "Fly River",
  "Hippo Point",
  "JBL Manado",
  "Kali Tawa",
  "Kleiner B\u00e4r",
  "Lake Inle",
  "Lake Kutubu",
  "Lake Malawi",
  "Lake Tebera",
  "Lake Wanam",
  "Mi Oya",
  "Monte Carlo",
  "Murray River",
  "Sao Paulo",
  "Seachem Flourite",
  "South American",
  "Tropica Aquarium Soil",
  "Tropica Plant Growth Substrate",
  "UNS Controsoil",
  "West African",
  "White Cloud Mountain",
] as const;
const PHRASE = new RegExp(`(?<!\\p{L})(?:${PHRASES.join("|")})(?!\\p{L})`, "gu");

/** Possessives that are not a person: the plant called parrot's feather. */
const COMMON_OWNERS = /^parrot['\u2019]s$/i;

const isProper = (word: string): boolean => {
  if (COMMON_OWNERS.test(word)) return false;
  if (/['\u2019]s$|s['\u2019]$/.test(word)) return true;
  return PROPER.has(word) || PROPER.has(word.replace(/s$/, ""));
};

/** Only plain capitalised words change. Codes and units such as "CO2", "pH" and "T" stay as they are. */
const lowerWord = (word: string): string =>
  /^\p{Lu}\p{Ll}[^\p{Lu}\d]*$/u.test(word) && !isProper(word) ? word.toLowerCase() : word;

const lowerWords = (text: string): string =>
  text.replace(/[\p{L}\d]+(?:['\u2019][\p{L}\d]+)*(?:(?<=s)['\u2019])?/gu, lowerWord);

/** Kinds whose plural is the same word, and names already in the plural. */
const INVARIABLE = /(fish|shrimp|corydoras|apistogramma|koi|trout|s)$/i;
/** A genus before a species or cultivar keeps its capital and takes no plural: "6 Cryptocoryne wendtii". */
const GENUS =
  /^(alternanthera|anubias|aponogeton|blyxa|bucephalandra|crinum|cryptocoryne|danionella|echinodorus|eriocaulon|fissidens|hydrocotyle|hygrophila|lagenandra|lamontichthys|marsilea|nesaea|nymphaea|parotocinclus|pogostemon|rotala|salvinia|sicyopus|staurogyne|utricularia|vallisneria) \S/;
const NO_PLURAL = /^(?:opae ula$|(?:hap|Java fern|HC) \S)/;

export function pluralWord(word: string): string {
  if (INVARIABLE.test(word) || word === "") return word;
  if (/leaf$/i.test(word)) return `${word.slice(0, -1)}ves`;
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(ch|sh|x|z)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

/** What a sentence calls the animals whose full name does not work there, by that full name. */
const SHORT = new Map<string, string>();
/** createKb passes every animal on, so that each sentence in the app uses the same short name. */
export function learnShortNames(species: readonly Pick<Species, "name" | "shortName">[]): void {
  for (const { name, shortName } of species) if (shortName) SHORT.set(name, shortName);
}

/** The code that plecos are sold under. It belongs in titles: "L001 / L022 marbled sailfin pleco". */
const TRADE_CODE = /^(?:L|LDA)\d+[a-z]?(?: \/ L\d+)? /;

/** Common name without trade codes and asides: "Zebra pleco (L046)" and "L046 zebra pleco" become "zebra pleco". */
const baseName = (name: string): string =>
  SHORT.get(name) ??
  (name
    .replace(/\s*\([^)]*\)/g, "")
    .replace(TRADE_CODE, "")
    .trim() ||
    name);

/** A check of a full tank asks for the same few names hundreds of times. */
const LOWERED = new Map<string, string>();

function lowerText(name: string): string {
  const known = LOWERED.get(name);
  if (known !== undefined) return known;
  let text = "";
  let from = 0;
  for (const found of name.matchAll(PHRASE)) {
    text += lowerWords(name.slice(from, found.index)) + found[0];
    from = found.index + found[0].length;
  }
  text += lowerWords(name.slice(from));
  if (GENUS.test(text)) text = sentence(text);
  LOWERED.set(name, text);
  return text;
}

/** Name for the middle of a sentence: "cardinal tetra", "Siamese algae eater". */
export const lowerName = (name: string): string => lowerText(baseName(name));

/** The full name for titles and lists, with capitals only where they belong: "Cryptocoryne parva", "L046 zebra pleco". */
export const titleName = (name: string): string => sentence(lowerText(name));

export function pluralName(name: string): string {
  const lower = lowerName(name);
  if (GENUS.test(lower.toLowerCase()) || NO_PLURAL.test(lower)) return lower;
  const parts = lower.split(" ");
  parts.push(pluralWord(parts.pop() ?? ""));
  return parts.join(" ");
}

/** A capital at the start, except for "pH", which keeps its small letter everywhere. */
export const sentence = (text: string): string =>
  /^pH\b/.test(text) ? text : text.charAt(0).toUpperCase() + text.slice(1);

/** "1 betta", "6 tiger barbs". */
export const countName = (item: Pick<Species, "name">, count: number): string =>
  `${count} ${count === 1 ? lowerName(item.name) : pluralName(item.name)}`;

/** "a", "a and b", "a, b and c". Long lists end in "and 3 others". */
export function listNames(names: readonly string[], limit = 4): string {
  const unique = [...new Set(names)];
  const shown = unique.length > limit ? unique.slice(0, limit - 1) : unique;
  const rest = unique.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} others`;
  if (shown.length < 2) return shown[0] ?? "";
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/** Longest name of a tank, in characters. */
export const TANK_NAME_LIMIT = 40;

/** The name itself, or with the next free number behind it when another tank already has it. */
export function freeTankName(name: string, taken: readonly string[]): string {
  const key = (text: string): string => text.trim().toLowerCase();
  const used = new Set(taken.map(key));
  if (!name.trim() || !used.has(key(name))) return name;
  const base = name.trim().replace(/ \(\d+\)$/, "");
  for (let n = 2; ; n++) {
    const number = ` (${n})`;
    const next = base.slice(0, TANK_NAME_LIMIT - number.length).trimEnd() + number;
    if (!used.has(key(next))) return next;
  }
}

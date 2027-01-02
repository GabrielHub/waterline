import type { Kb } from "../data/kb";
import { editDistance, singular } from "../data/names";
import type { Product } from "../data/schema";
import { lowerName } from "../domain/names";

/**
 * Finds things with a brand on them in a question: "will an aquaclear 50 do", "ich-x with shrimp". It reads the words as
 * they were typed, because the spelling correction knows no brands and would make fish of some.
 */
export interface Goods {
  /** What was named, in that order. Several when "or" stands between them, or when a name has no size: "aquaclear". */
  products: readonly Product[];
  /** One name covers all of them, and the size is missing. */
  line: boolean;
  /**
   * A brand of the library without a model that the library has. `products` are what it knows of that brand. `named` is
   * set when the question gives a model all the same: "fluval 507", but not "a fluval filter".
   */
  unknown?: { brand: string; kind: Product["kind"] | null; named: boolean };
  /** The question with each product cut to what it is: "will a hang on back filter do". */
  plainly: string;
  /** The same with a mark in its place, to read what is asked about it. */
  marked: string;
}

/** Stands for a product in `marked`. */
export const MARK = "xprod";

interface Word {
  text: string;
  start: number;
  end: number;
}

const SAME: Readonly<Record<string, string>> = {
  watt: "w",
  gal: "gallon",
  color: "colour",
  fertilizer: "fertiliser",
  coop: "co op",
};

/** Each character keeps its place, so that a match can be cut out of the question. */
const lowered = (raw: string): string =>
  raw
    .split("")
    .map((c) => {
      const plain = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return (plain.length === c.length ? plain : c).toLowerCase();
    })
    .join("")
    .replace(/[\u2018\u2019`]/g, "'");

/** Letters and figures are words of their own, so that "aquaclear50", "AC 50" and "HW-302" match in any spacing. */
function wordsIn(raw: string): Word[] {
  // "Tim's" is one word, as it is in the names.
  const text = lowered(raw).replace(/([a-z])'(?=[a-z])/g, "$1\u0001");
  const found: Word[] = [];
  for (const m of text.matchAll(/[a-z\u0001]+|\d+/g))
    found.push({
      text: m[0].replaceAll("\u0001", ""),
      start: m.index,
      end: m.index + m[0].length,
    });
  return found.map((w) => ({ ...w, text: SAME[singular(w.text)] ?? singular(w.text) }));
}
const keyOf = (text: string): string[] => wordsIn(text).map((w) => w.text);

/** Brands that are also ordinary words. They only count as part of a longer name. */
const ORDINARY_BRANDS = new Set(
  "glofish tetra python flipper marina current galapagos equate safe guard weco xtreme ada uns black diamond universal rock underwater gallery treasure exotic environment".split(
    " ",
  ),
);

/** Names that are everyday words. Beside them stands the brand, or a word that only goes with a bottle. */
const EVERYDAY_NAMES = new Set([
  "prime",
  "safe",
  "matrix",
  "focus",
  "excel",
  "stability",
  "equilibrium",
  "flourish",
  "thrive",
  "complete",
  "metro",
]);
const USES =
  /^(v|vs|versus|use|using|used|add|added|adding|dose|dosed|dosing|put|buy|bought|get|need|with|without|of|some|more|much|like|skip|stop|seachem)$/;
/** As `singular` leaves them, so "does" has lost its end. */
const ASKS_ABOUT = /^(is|are|doe|do|will|would|can|what|whats|and|or)$/;
const SAYS_MORE =
  /^(safe|ok|okay|good|bad|kill|harm|hurt|work|remove|detoxify|help|do|doe|affect|fertiliser|conditioner|bacteria|powder|liquid|tab|drop|water|raise|lower|expire|worth|toxic|every|daily|for|in|with|and|or|dose|bottle|a|an)$/;

/** Words that many products share and none is called by. */
const COMMON = new Set(
  "a an the of and with in for to on off i ii iii iv v s e m q u ac ad co op no plus pro mini nano small medium large extra big standard regular original new basic classic premium complete freshwater aquarium fish tank water tropical filter filtration canister sponge internal external underwater hang back heater adjustable electronic submersible preset titanium tube watt w light led bar plant planted spectrum programmable auto air pump battery backup usb series quiet kit starter gallon glass portrait test strip meter pen multi tds gh kh ph down up lowerer raiser increaser decreaser buffer conditioner tap dechlorinator bacteria nitrifying ammonia ammonium chloride bottled fishless cycling fertiliser food root tab tablet capsule liquid carbon co2 nutrition specialised specialized all one medicine treatment remedy natural herbal parasite fungus egg dye powder packet granule dip salt epsom freshwater magnesium sulfate bloat dropsy bath copper white spot blue green algae killer fixer planaria dog dewormer wormer worm camallanus broad finrot fin rot body tea tree oil bay antifungal binder medicated betta pleco cory corydora shrimp snail bristlenose cichlid wafer flake pellet micro sinking floating crisp colour tropical community formula bottom feeder frozen bloodworm blood brine baby egg hatchery cube pack flat gel gravel sand soil substrate black brown volcanic river rock pool silica blasting stone wood driftwood log stump cave hide hut hideaway hideout coconut ceramic castle skull ship shipwreck barrel bridge treasure chest diver helmet column ruin volcano pagoda urn anchor moss ball fake artificial plastic silk leaf hammock bonsai background media bio activated charcoal phosphate remover bag vacuum siphon gravel cleaner magnet magnetic float hose feeder automatic controller temperature thermometer regulator dual stage drop checker indicator diy generator citric acid pressurised pressurized moai head island extract blackwater tannin mineral booster gh shell wonder bee quick cure replacement red lizard tail glowing neon ornament terracotta round branchy dark malaysian mopani spider azalea root cholla choya cactus seiryu dragon kit sink sinkable african two tone mm oz ml g kg l lb cm inch halo shield life guard lamp bed sensor badge alert regulator neutral"
    .split(/\s+/)
    .map(singular),
);

/** Names of everyday words that mean one product all the same. */
const TELLING = [
  "general cure",
  "epsom salt",
  "stress coat",
  "leaf zone",
  "bug bite",
  "easy green",
  "easy root tab",
  "easy flow",
  "ammonia alert",
  "wonder shell",
  "turbo start",
  "safe start",
  "shrimp king",
  "neutral regulator",
  "master test kit",
  "master kit",
  "eco complete",
  "quick start",
  "super ick cure",
  "fin and body cure",
  "salty shrimp",
  "spec v",
  "one and only",
  "rid ich",
  "rid ick",
  "ich x",
  "ick x",
  "ick guard",
  "ich guard",
  "fix ick",
  "fix ich",
  "para guard",
  "poly guard",
  "betta fix",
  "algae fix",
  "aqua sky",
  "easy strip",
  "methylene blue",
  "furan 2",
  "quiet flow",
  "aqua clear",
];
/** Series that go by a letter or an everyday word and a number. */
const NUMBERED = /^(ac|fx|penguin|whisper|tidal|ht|hw|spec|fluval|bio wheel) \d+$/;

/** What is left of a name without its sizes: "aquaclear", "jager trutemp". */
const SIZE =
  /^(\d+|w|ml|g|kg|l|lb|oz|cm|mm|gallon|i|ii|iii|v|small|medium|large|canister|filter|heater)$/;

interface Entry {
  products: Product[];
  /** The phrase names a product without the brand beside it. */
  alone: boolean;
}

interface Index {
  phrases: ReadonlyMap<string, Entry>;
  lines: ReadonlyMap<string, Product[]>;
  brands: ReadonlyMap<string, string>;
  /** What a word that only products have stands for: "osmocote". */
  telling: ReadonlyMap<string, readonly Product[]>;
  /** Words that only products have, for slips of the finger. */
  coined: readonly string[];
  known: ReadonlySet<string>;
  longest: number;
}

const indexes = new WeakMap<Kb, Index>();

function indexOf(kb: Kb): Index {
  const cached = indexes.get(kb);
  if (cached) return cached;
  const phrases = new Map<string, Entry>();
  const lines = new Map<string, Product[]>();
  const brands = new Map<string, string>();
  for (const { brand } of kb.products) brands.set(keyOf(brand).join(" "), brand);
  brands.set("ehiem", "Eheim");
  brands.set("drtim", "DrTim's Aquatics");
  brands.set("aquarium coop", "Aquarium Co-Op");
  const brandWords = new Set([...brands.keys()].flatMap((b) => b.split(" ")));
  const known = new Set<string>([...brandWords, ...COMMON]);
  const coined = new Set<string>();
  const telling = new Map<string, Product[]>();
  const isCoined = (w: string): boolean =>
    w.length > 3 && !COMMON.has(w) && !brandWords.has(w) && !EVERYDAY_NAMES.has(w);

  const isAlone = (words: readonly string[], product: Product): boolean => {
    const phrase = words.join(" ");
    if (EVERYDAY_NAMES.has(phrase)) return false;
    // "Flourish Excel": two of them in a row are no coincidence.
    if (words.length > 1 && words.every((w) => EVERYDAY_NAMES.has(w))) return true;
    // The shops' own brands: "petco castle".
    if (words.length > 1 && /^(petco|petsmart)$/.test(words[0])) return true;
    if (/^\d{4}$/.test(phrase)) return product.kind === "filter";
    if (TELLING.some((name) => ` ${phrase} `.includes(` ${name} `)) || NUMBERED.test(phrase))
      return true;
    if ([...brands.keys()].some((b) => phrase.startsWith(`${b} `)))
      return words.length > 1 || !ORDINARY_BRANDS.has(phrase);
    // Shops describe ornaments and plastic plants in words that fit a hundred others.
    if (product.kind === "ornament" || product.kind === "plastic-plant") return false;
    return words.some((w) => /^[a-z]{4,}$/.test(w) && isCoined(w));
  };
  const add = (words: readonly string[], product: Product): void => {
    const key = words.join(" ");
    if (!key || brands.has(key) || /^\d{1,3}$/.test(key)) return;
    const entry = phrases.get(key);
    if (!entry) phrases.set(key, { products: [product], alone: isAlone(words, product) });
    else if (!entry.products.includes(product)) entry.products.push(product);
  };
  for (const product of kb.products) {
    const brand = keyOf(product.brand);
    const model = product.model.split(",")[0];
    const names = [model, model.replace(/\([^)]*\)/g, " "), ...product.aliases].map(keyOf);
    // "Seachem Purigen 100 mL" and "AquaClear 50 filter" are also called by less.
    const short = names.map((name) => {
      const cut = name.findIndex((w, i) => i > 0 && /^(ml|g|kg|lb|oz|mm)$/.test(name[i + 1] ?? w));
      return cut > 0 && /^\d+$/.test(name[cut]) ? name.slice(0, cut) : name;
    });
    const bare = [...names, ...short].map((name) =>
      name.filter((w, i) => i === 0 || !/^(powder|tablet|canister|filter|underwater)$/.test(w)),
    );
    for (const name of [...names, ...short, ...bare]) {
      add(name, product);
      if (!name.join(" ").startsWith(brand.join(" "))) add([...brand, ...name], product);
      for (const w of name) {
        known.add(w);
        if (!isCoined(w)) continue;
        coined.add(w);
        const members = telling.get(w) ?? [];
        if (!members.includes(product) && !/^(ornament|plastic-plant)$/.test(product.kind))
          telling.set(w, [...members, product]);
      }
      const line = name.filter((w) => !SIZE.test(w));
      for (const key of [line, [...brand, ...line]].map((l) => l.join(" "))) {
        if (!line.length || key === brand.join(" ") || line.length === name.length) continue;
        const members = lines.get(key) ?? [];
        if (!members.includes(product)) members.push(product);
        lines.set(key, members);
      }
    }
  }
  // A brand with one thing in the library stands for that thing: "repashy for plecos".
  for (const [key, brand] of brands) {
    const own = kb.products.filter((p) => p.brand === brand);
    if (own.length === 1 && !ORDINARY_BRANDS.has(key) && !phrases.has(key))
      phrases.set(key, { products: own, alone: true });
  }
  for (const [key, members] of lines)
    if (members.length < 2 || key.split(" ").every((w) => COMMON.has(w) || ORDINARY_BRANDS.has(w)))
      lines.delete(key);
  const longest = Math.max(1, ...[...phrases.keys()].map((k) => k.split(" ").length));
  const index = { phrases, lines, brands, telling, coined: [...coined], known, longest };
  indexes.set(kb, index);
  return index;
}

/** One slip in a name that only a product has: "purogen", "paragaurd", "aquaclaer". */
function corrected(word: Word, index: Index, isEnglish: (word: string) => boolean): Word {
  const { text } = word;
  if (text.length < 6 || index.known.has(text) || /^\d/.test(text) || isEnglish(text)) return word;
  const limit = text.length >= 9 ? 2 : 1;
  const near = index.coined
    .filter((w) => w.length > 5)
    .map((w) => ({ w, off: editDistance(text, w, limit) }))
    .filter(({ off }) => off <= limit)
    .sort((a, b) => a.off - b.off)
    .at(0);
  return near ? { ...word, text: near.w } : word;
}

interface Hit {
  products: readonly Product[];
  line: boolean;
  start: number;
  end: number;
  /** The series is known, and not in the size that was asked for. */
  strange?: true;
}

/** "Whisper 10" is a filter and an air pump. The words around it tell which. */
function sortedOut(hit: Hit, text: string): Hit {
  if (new Set(hit.products.map((p) => p.kind)).size < 2) return hit;
  const wanted = /\bair\b/.test(text) ? "air" : "filter";
  if (hit.line) {
    const own = hit.products.filter((p) => p.kind === wanted);
    return own.length ? { ...hit, products: own, line: own.length > 1 } : hit;
  }
  return { ...hit, products: [hit.products.find((p) => p.kind === wanted) ?? hit.products[0]] };
}

/** A number that says how big a product is, and not how big the tank. */
const isSize = (word: Word | undefined, after: Word | undefined): word is Word =>
  word !== undefined &&
  /^\d+$/.test(word.text) &&
  !/^(gallon|l|litre|liter|inch|in|cm|dollar)$/.test(after?.text ?? "");

/** What things of a kind are called, for the calculations that know no brands. */
function plainName(p: Product, kb: Kb): string {
  const material = p.materialId ? kb.materialsById.get(p.materialId) : undefined;
  if (material && (p.kind === "substrate" || p.kind === "ornament"))
    return lowerName(material.name);
  switch (p.kind) {
    case "filter": {
      const type = /^(sponge|canister|internal|hang-on-back)/.exec(p.equipmentId ?? "")?.[1];
      return type ? `${type.replaceAll("-", " ")} filter` : "filter";
    }
    case "heater":
      return "heater";
    case "light":
      return "light";
    case "kit":
      return "aquarium kit";
    case "air":
      return "air pump";
    case "co2":
      return "co2 kit";
    case "test":
      return "test kit";
    case "conditioner":
      return "water conditioner";
    case "bacteria":
      return "bottled bacteria";
    case "fertiliser":
      return /carbon/i.test(p.aliases.join(" ")) ? "liquid carbon" : "fertiliser";
    case "medicine":
      // Copper in the water is an emergency for shrimp and snails, so the rules have to hear of it.
      if (/\bcopper\b/i.test(p.active?.join(" ") ?? "")) return "copper medicine";
      return /^(sodium chloride|magnesium)/i.test(p.active?.[0] ?? "") ? "salt" : "medicine";
    case "food":
      return "fish food";
    case "media":
      return "filter media";
    case "plastic-plant":
      return "plastic plant";
    default:
      return /clear/i.test(p.model) ? "water clarifier" : "product";
  }
}

/** Words that say what kind of thing of a brand is meant. */
const KINDS: readonly (readonly [RegExp, Product["kind"]])[] = [
  [/\b(sponge|canister|internal|hob|hang on|filters?)\b/, "filter"],
  [/\bheaters?\b/, "heater"],
  [/\b(lights?|lamps?|led)\b/, "light"],
  [/\b(air ?pumps?|air ?stones?)\b/, "air"],
  [/\b(kits?|tanks? (set|kit))\b/, "kit"],
  [/\b(test (kits?|strips?)|strips)\b/, "test"],
  [/\b(conditioners?|dechlorinators?)\b/, "conditioner"],
  [/\bbacteria\b/, "bacteria"],
  [/\b(fertili[sz]ers?|root tabs?|plant food)\b/, "fertiliser"],
  [/\b(medicines?|medications?|meds|cure|treatment)\b/, "medicine"],
  [/\b(foods?|flakes?|pellets?|wafers?|granules?)\b/, "food"],
  [/\b(substrate|sand|gravel|soil)\b/, "substrate"],
  [/\b(media|carbon)\b/, "media"],
  [/\bco2\b/, "co2"],
];

/** The things with a brand in a question, or null. `isEnglish` keeps ordinary words from being corrected into names. */
export function goodsIn(kb: Kb, raw: string, isEnglish: (word: string) => boolean): Goods | null {
  if (!kb.products.length) return null;
  const index = indexOf(kb);
  const words = wordsIn(raw).map((w) => corrected(w, index, isEnglish));
  const at = (from: number, n: number): string =>
    words
      .slice(from, from + n)
      .map((w) => w.text)
      .join(" ");
  const brandAt = (i: number): { name: string; length: number } | null => {
    for (const n of [4, 3, 2, 1]) {
      const name = i + n <= words.length ? index.brands.get(at(i, n)) : undefined;
      if (name) return { name, length: n };
    }
    return null;
  };
  const ownBrand = words.flatMap((_, i) => brandAt(i) ?? []).map((b) => b.name.toLowerCase());
  const hasBrand = (p: Product): boolean =>
    ownBrand.some((b) => p.brand.toLowerCase().startsWith(b));

  /** "Prime" is a bottle in "how much prime" and none in "the prime spot". */
  const isBottle = (i: number, n: number): boolean => {
    const before = words[i - 1]?.text ?? "";
    const after = words[i + n]?.text ?? "";
    if (words.length === n) return true;
    if (words[i].text === "safe" || words[i].text === "complete") return false;
    if (USES.test(before)) return !/^(on|time|of)$/.test(after);
    return (before === "" || ASKS_ABOUT.test(before)) && SAYS_MORE.test(after);
  };

  /** "Is Seachem Cupramine safe": only right behind its maker is Safe a bottle. */
  const isPlainWord = (i: number, n: number): boolean =>
    n === 1 &&
    /^(safe|complete)$/.test(words[i].text) &&
    ![1, 2, 3, 4].some((back) => i >= back && brandAt(i - back)?.length === back);

  const named: Hit[] = [];
  for (let i = 0; i < words.length;) {
    let taken = 0;
    for (let n = Math.min(index.longest, words.length - i); n > 0 && !taken; n--) {
      const entry = index.phrases.get(at(i, n));
      if (!entry || isPlainWord(i, n)) continue;
      const branded = entry.products.filter(hasBrand);
      const sure =
        entry.alone ||
        branded.length > 0 ||
        (EVERYDAY_NAMES.has(at(i, n)) && at(i, n) !== "metro" && isBottle(i, n));
      if (!sure) continue;
      named.push({
        products: branded.length ? branded : entry.products,
        line: false,
        start: i,
        end: i + n,
      });
      taken = n;
    }
    for (let n = Math.min(5, words.length - i); n > 0 && !taken; n--) {
      const line = index.lines.get(at(i, n));
      if (!line) continue;
      named.push({ products: line, line: true, start: i, end: i + n });
      taken = n;
    }
    const own = taken || isEnglish(words[i].text) ? undefined : index.telling.get(words[i].text);
    if (own) {
      named.push({ products: own, line: own.length > 1, start: i, end: i + 1 });
      taken = 1;
    }
    i += taken || 1;
  }

  const text = lowered(raw);
  const said = KINDS.find(([pattern]) => pattern.test(text))?.[1];
  const hits = named.map((hit): Hit => {
    // "The 29 gallon aqueon kit": a kit goes by its gallons, wherever they stand.
    const ofSize = hit.products.filter(
      (p) =>
        p.kind === "kit" &&
        words.some((w) => /^\d+$/.test(w.text) && keyOf(p.model).includes(w.text)),
    );
    const inFront = hit.products.filter(
      (p) =>
        p.kind === "heater" &&
        words.some(
          (w, n) => /^watts?$|^w$/.test(words[n + 1]?.text ?? "") && w.text === String(p.watts),
        ),
    );
    if (hit.line && inFront.length) return { ...hit, products: inFront, line: inFront.length > 1 };
    if (hit.line && ofSize.length) return { ...hit, products: ofSize, line: ofSize.length > 1 };
    // "Jager 100w" has its size behind the name, and "aquaclear 90" one that nobody makes.
    const size = words[hit.end];
    if (!hit.line || !isSize(size, words[hit.end + 1])) return sortedOut(hit, text);
    const own = hit.products.filter((p) => keyOf(p.model).includes(size.text));
    const end = hit.end + (/^[a-z]$/.test(words[hit.end + 1]?.text ?? "") ? 2 : 1);
    return own.length
      ? { ...hit, products: own, line: own.length > 1, end }
      : { ...hit, end, strange: true };
  });
  // "Whisper 40 filter": only the air pump comes in that size.
  const other = hits.find(
    ({ products: [p], line }) =>
      !line && p.kind === "air" && said === "filter" && !/\bair\b/.test(text),
  );
  const strange = other ?? hits.find((h) => h.strange);
  if (strange) {
    const [{ brand, kind }] = strange.products;
    const wanted = other ? "filter" : kind;
    return {
      products: other
        ? kb.products.filter((p) => p.brand === brand && p.kind === wanted)
        : strange.products,
      line: true,
      unknown: { brand, kind: wanted, named: true },
      ...cut(raw, words, hits, kb),
    };
  }
  if (!hits.length) {
    const i = words.findIndex((_, n) => {
      const brand = brandAt(n);
      if (!brand) return false;
      const name = at(n, brand.length);
      if (!name.split(" ").every((w) => ORDINARY_BRANDS.has(w))) return true;
      // "Tetra" is a fish first. With a filter or flakes after it, and no "neon" before, it is the brand.
      return (
        KINDS.some(([pattern]) => pattern.test(at(n + brand.length, 3))) &&
        !kb.mentions(raw).species.some((m) => m.text !== name && m.text.includes(name))
      );
    });
    const brand = i < 0 ? null : brandAt(i);
    if (!brand) return null;
    // A model is a number, or a word that nothing else explains: "fluval 507", "seachem foo".
    const next = words[i + brand.length];
    const isModel = (w: Word | undefined): boolean =>
      w !== undefined &&
      (/^\d+$/.test(w.text) ||
        (w.text.length > 2 && !index.known.has(w.text) && !isEnglish(w.text)));
    const end = i + brand.length + (isModel(next) ? 1 : 0);
    const ofBrand = kb.products.filter((p) =>
      p.brand.toLowerCase().startsWith(brand.name.toLowerCase()),
    );
    // A brand that makes one kind of thing says by itself what it is.
    const kinds = new Set(ofBrand.map((p) => p.kind));
    const only = kinds.size === 1 ? ofBrand[0].kind : null;
    // "GloFish kit": the library knows that brand for its plastic plants.
    const kind = said ?? only;
    const own = ofBrand.filter((p) => !kind || p.kind === kind);
    // "Fluval filter 307": the number stands apart from the brand.
    // A kit goes by its gallons, and "29 gallon aqueon kit" has them in front.
    const isFigure = (w: Word, after: Word | undefined): boolean =>
      kind === "kit" ? /^\d+$/.test(w.text) : isSize(w, after);
    const sized = own.filter((p) =>
      words.some((w, n, near) => isFigure(w, near[n + 1]) && keyOf(p.model).includes(w.text)),
    );
    // "Bloodworms hikari": the words of the name stand in another order.
    const shared = (p: Product): number =>
      keyOf(p.model).filter(
        (w) => w.length > 4 && words.some((x) => x.text === w) && !kb.findSpecies(w),
      ).length;
    const most = Math.max(0, ...own.map(shared));
    const named = words.slice(i + brand.length, i + brand.length + 3);
    const meant = sized.length
      ? sized
      : said && own.length === 1 && !named.some((w) => /^\d+$/.test(w.text))
        ? own
        : most
          ? own.filter((p) => shared(p) === most)
          : [];
    if (meant.length && meant.length <= 3)
      return {
        products: meant,
        line: false,
        ...cut(raw, words, [{ products: meant, line: false, start: i, end: i + brand.length }], kb),
      };
    return {
      products: own,
      line: true,
      unknown: {
        brand: brand.name,
        kind: kind ?? (named.some((w) => /^\d+$/.test(w.text)) ? "filter" : null),
        named: isModel(next),
      },
      ...cut(raw, words, [{ products: own.slice(0, 1), line: true, start: i, end }], kb),
    };
  }
  // "Matrix in an aquaclear" is about the Matrix. Which AquaClear does not matter.
  const single = hits.filter((h) => !h.line);
  const meant =
    single.length && !/\b(v|vs|versus|or|and|better|compared?)\b/.test(text) ? single : hits;
  const found = [...new Set(meant.flatMap((h) => (h.line ? h.products : h.products.slice(0, 1))))];
  return {
    products: found,
    line: meant.length === 1 && meant[0].line,
    ...cut(raw, words, hits, kb),
  };
}

const brandBefore = (words: readonly Word[], start: number, kb: Kb): number => {
  const { brands } = indexOf(kb);
  for (const n of [4, 3, 2, 1])
    if (
      start >= n &&
      brands.has(
        words
          .slice(start - n, start)
          .map((w) => w.text)
          .join(" "),
      )
    )
      return n;
  return 0;
};

/** "Ick guard tetra": the last word is the maker, and no fish. */
const brandAfter = (words: readonly Word[], { products, end }: Hit, kb: Kb): number => {
  const maker = indexOf(kb).brands.get(words[end]?.text ?? "");
  return maker !== undefined && products.some((p) => p.brand === maker) ? 1 : 0;
};

/** The question with other words where the products stand. */
function cut(
  raw: string,
  words: readonly Word[],
  hits: readonly Hit[],
  kb: Kb,
): Pick<Goods, "plainly" | "marked"> {
  const replaced = (by: (hit: Hit) => string): string => {
    let out = "";
    let from = 0;
    for (const hit of hits) {
      const start = words[hit.start - brandBefore(words, hit.start, kb)].start;
      const last = hit.end - 1 + brandAfter(words, hit, kb);
      const name = by(hit);
      // "AquaClear 50 filter" would end in "filter filter".
      const rest = raw.slice(words[last].end);
      const word = name.split(" ").at(-1) ?? "";
      const doubled = new RegExp(`^[\\s+]*${word}s?\\b`, "i").exec(rest);
      out += `${raw.slice(Math.min(from, start), start)}${name}`;
      from = words[last].end + (doubled?.[0].length ?? 0);
    }
    return (out + raw.slice(from)).replace(/\+/g, " ").replace(/\s+/g, " ").trim();
  };
  const plainly = replaced(({ products: [first] }) => (first ? plainName(first, kb) : "product"));
  return {
    plainly: plainly
      .replace(
        /\ban (?=(hang|filter|heater|light|test|water|bottled|fertiliser|medicine|fish|product)\b)/gi,
        "a ",
      )
      .replace(/\ba (?=(internal|aquarium|air)\b)/gi, "an "),
    marked: lowered(replaced(() => MARK)),
  };
}

/** The same product in another size: "what about the 70", after one that was too small. */
export function siblingOf(kb: Kb, before: Product, raw: string): Product | null {
  const { lines } = indexOf(kb);
  const figures: readonly string[] = raw.match(/\d+/g) ?? [];
  const family = [...lines.values()].find((members) => members.includes(before));
  return (
    family?.find((p) => p !== before && keyOf(p.model).some((w) => figures.includes(w))) ?? null
  );
}

/** Others of the same series, to name the size that would do. */
export const seriesOf = (kb: Kb, product: Product): readonly Product[] => {
  const members = [...indexOf(kb).lines.values()].filter((list) => list.includes(product));
  const kin = members.toSorted((a, b) => a.length - b.length)[0] ?? [product];
  return kin.filter((p) => p.kind === product.kind);
};

/**
 * Finding a record from what people actually type: plurals, trade names, L-numbers, hobby slang,
 * strains ("cobra guppy") and small typing mistakes.
 */

/** One word in the form used for matching. Applied to both the records and the query, so it only has to be consistent. */
export function singular(word: string): string {
  if (word.length < 4) return word;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(ss|sh|ch|x)es$/.test(word)) return word.slice(0, -2);
  if (/(ss|us)$/.test(word)) return word;
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

/** Trade codes such as L046, CW-010 or C 121 become l46, cw10 and c121. */
const TRADE_CODE = /\b(lda|cw|l|c)[\s-]?0*(\d{1,3})\b/g;

const ACCENTS = /[\u0300-\u036f]/g;
const PLAIN = /^[\x20-\x7e\n]*$/;

/** Lower-case, accent-free, singular words. */
export function words(text: string): string[] {
  const plain = PLAIN.test(text) ? text : text.normalize("NFD").replace(ACCENTS, "");
  const clean = plain
    .toLowerCase()
    .replace(/['\u2018\u2019`]/g, "")
    .replace(TRADE_CODE, "$1$2")
    .match(/[a-z0-9]+/g);
  return clean ? clean.map(singular) : [];
}

/** Hobby shorthand and the full name, both written the way `words` leaves them. The longest phrase wins. */
const SLANG = new Map<string, readonly string[]>(
  Object.entries({
    cory: "corydora",
    "cory cat": "corydora",
    "cory catfish": "corydora",
    "corydora cat": "corydora",
    "corydora catfish": "corydora",
    plec: "pleco",
    plecostomus: "pleco",
    "bn pleco": "bristlenose pleco",
    "bn plec": "bristlenose pleco",
    "bristle nose": "bristlenose",
    "bushy nose": "bristlenose",
    bushynose: "bristlenose",
    oto: "otocinclus",
    otto: "otocinclus",
    "oto cat": "otocinclus",
    "oto catfish": "otocinclus",
    rummynose: "rummy nose",
    rummynosed: "rummy nose",
    "rummy nosed": "rummy nose",
    cpd: "celestial pearl danio",
    "galaxy rasbora": "celestial pearl danio",
    "red cherry shrimp": "cherry shrimp",
    rcs: "cherry shrimp",
    crs: "crystal red shrimp",
    cbs: "crystal black shrimp",
    wcmm: "white cloud mountain minnow",
    wcm: "white cloud mountain minnow",
    "white cloud": "white cloud mountain minnow",
    "white cloud minnow": "white cloud mountain minnow",
    "white cloud mountain minnow": "white cloud mountain minnow",
    gbr: "german blue ram",
    ebr: "electric blue ram",
    ebjd: "electric blue jack dempsey",
    jd: "jack dempsey",
    gt: "green terror",
    bgk: "black ghost knifefish",
    mts: "malaysian trumpet snail",
    sae: "siamese algae eater",
    adf: "african dwarf frog",
    acf: "african clawed frog",
    gsp: "green spotted puffer",
    pufferfish: "puffer",
    "puffer fish": "puffer",
    khuli: "kuhli",
    guppie: "guppy",
    mollie: "molly",
    platie: "platy",
    goldie: "goldfish",
    "gold fish": "goldfish",
    "angel fish": "angelfish",
    killy: "killifish",
    "killy fish": "killifish",
    "cat fish": "catfish",
    "rainbow fish": "rainbowfish",
    beta: "betta",
    "beta fish": "betta",
    "betta fish": "betta",
    "fighting fish": "betta",
    "siamese fighting fish": "betta",
    "siamese fighter": "betta",
    crypt: "cryptocoryne",
    val: "vallisneria",
    valli: "vallisneria",
    vallis: "vallisneria",
    buce: "bucephalandra",
    dhg: "dwarf hairgrass",
    color: "colour",
    gray: "grey",
  }).map(([short, full]) => [short, full.split(" ")]),
);
const SLANG_WORDS = Math.max(...[...SLANG.keys()].map((k) => k.split(" ").length));

const expanded = new Map<string, readonly string[]>();

/** Normalised words with hobby shorthand written out. Use for names and queries, not for long text. */
export function terms(text: string): readonly string[] {
  const cached = expanded.get(text);
  if (cached) return cached;
  const list = words(text);
  const out: string[] = [];
  for (let i = 0; i < list.length;) {
    let step = 0;
    for (let n = Math.min(SLANG_WORDS, list.length - i); n > 0 && !step; n--) {
      const full = SLANG.get(n === 1 ? list[i] : list.slice(i, i + n).join(" "));
      if (full) {
        out.push(...full);
        step = n;
      }
    }
    if (!step) out.push(list[i]);
    i += step || 1;
  }
  // Names repeat across the two indexes. Free text from the search box does not need to be kept.
  if (expanded.size < 40_000) expanded.set(text, out);
  return out;
}

/** Words that never identify an animal or a plant on their own. */
const FILLER = new Set(
  "a an the my our some few couple pair of and with to for more new baby adult juvenile male female boy girl fish freshwater tropical aquarium tank live sp species var variety strain breed type kind"
    .split(" ")
    .map(singular),
);
const isCount = (w: string): boolean => /^\d+$/.test(w);
const meaningful = (list: readonly string[]): string[] =>
  list.filter((w) => !FILLER.has(w) && !isCount(w));

/** Everyday words that are also strain or short names. They only count next to a second matching word. */
const TOO_COMMON = new Set(
  "red blue green gold golden yellow orange black white silver purple pink platinum copper bronze ruby lemon chocolate chilli cherry fire ice sunset sunshine rainbow tiger leopard panda zebra koi kitty lipstick coffee bean marble marbled spotted striped banded glass albino wild wood grass rock sand lace wag hi fin tail head eye eyed nose dwarf giant mini pygmy common fancy show royal king queen emperor clown angel flame diamond crystal bee star starlight pearl pea water light lamp food test big small long short high low plain solid half moon halfmoon crown crowntail butterfly mickey mouse cobra snakeskin mosaic tuxedo flash magnum adult size hybrid eater cat cloud plant"
    .split(" ")
    .map(singular),
);

export interface NamedRecord {
  id: string;
  name: string;
  scientific: string;
  aliases: readonly string[];
  /** Strains of the same animal. A match on one of these is reported back. */
  varieties: readonly string[];
  /** Kebab-case trade slugs that this record also answers for. */
  slugs: readonly string[];
  /** Kinds this belongs to, so that a bare "tetras" can still suggest something sensible. */
  groups: readonly string[];
  /** Higher means more likely to be meant when a name is shared. */
  commonness: number;
}

export interface NameMatch<T> {
  item: T;
  /** Set when the text named a particular strain. */
  variety?: string;
  /** The text only named a kind ("tetras"), so this is a typical example and not a definite match. */
  generic: boolean;
  /** Close, but not letter for letter. Worth confirming with the user. */
  approximate: boolean;
}

export interface Mention<T> extends NameMatch<T> {
  /** The words of the query that matched, normalised. */
  text: string;
  /** Word positions in the normalised query, end exclusive. */
  start: number;
  end: number;
}

interface Entry<T> {
  item: T;
  variety?: string;
  rank: number;
  commonness: number;
}

const RANK = {
  name: 6,
  alias: 5,
  scientific: 5,
  code: 5,
  slug: 4,
  strain: 3,
  short: 2,
  strainAlone: 1,
};

/** Edit distance with an early exit; transposed neighbours count as one slip. */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, before[j - 2] + 1);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > limit) return limit + 1;
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/** The name without a trade code or second name in brackets. */
const mainName = (name: string): readonly string[] => terms(name.replace(/\([^)]*\)/g, " "));

const slips = (word: string): number => (word.length >= 9 ? 2 : word.length >= 5 ? 1 : 0);
const sortedKey = (list: readonly string[]): string => [...list].sort().join(" ");

export class NameIndex<T> {
  private readonly phrases = new Map<string, Entry<T>>();
  /** Same phrases with their words sorted, so "guppy cobra" works too. */
  private readonly bags = new Map<string, Entry<T>>();
  private readonly byWord = new Map<string, Set<string>>();
  private readonly groups = new Map<string, Entry<T>>();
  private longest = 1;

  /**
   * `shortNames` lets "neon" stand for "neon tetra". It suits animals, whose names end in a kind that many share,
   * and not plants, whose names begin with it.
   */
  constructor(
    items: readonly T[],
    describe: (item: T) => NamedRecord,
    { shortNames = false }: { shortNames?: boolean } = {},
  ) {
    const heads = new Map<string, number>();
    if (shortNames)
      for (const item of items) {
        const head = mainName(describe(item).name).at(-1) ?? "";
        heads.set(head, (heads.get(head) ?? 0) + 1);
      }
    for (const item of items) {
      const r = describe(item);
      const add = (list: readonly string[], rank: number, variety?: string): void =>
        this.add(list, { item, rank, commonness: r.commonness, variety });
      const name = mainName(r.name);
      const head = name.at(-1);

      add(name, RANK.name);
      add(terms(r.name), RANK.name);
      // "Fire & ice snakehead" is also written with the word.
      if (r.name.includes("&")) add(terms(r.name.replace(/&/g, " and ")), RANK.name);
      add(terms(r.scientific), RANK.scientific);
      for (const alias of r.aliases) add(terms(alias), RANK.alias);
      for (const text of [r.name, ...r.aliases, ...r.slugs, ...r.varieties])
        for (const w of words(text)) if (/^(lda|cw|l|c)\d+$/.test(w)) add([w], RANK.code);
      if (name.length > 1 && head && (heads.get(head) ?? 0) > 1) add(name.slice(0, -1), RANK.short);

      const strains = new Map(r.varieties.map((v) => [v, meaningful(terms(v))]));
      for (const [variety, list] of strains) {
        const own = list.filter((w) => !name.includes(w));
        if (!own.length) continue;
        add(own, RANK.strainAlone, variety);
        add([...own, ...name], RANK.strain, variety);
        if (head) add([...own, head], RANK.strain, variety);
        for (const alias of r.aliases) add([...own, ...terms(alias)], RANK.strain, variety);
      }
      for (const slug of [r.id, ...r.slugs]) {
        const list = terms(slug);
        const extra = list.filter((w) => !name.includes(w));
        const variety = [...strains].find(
          ([, own]) => own.length > 0 && own.every((w) => list.includes(w)) && extra.length > 0,
        )?.[0];
        add(list, RANK.slug, variety);
      }

      // The last word of a name is the kind of animal: "ram", "gourami", "loach".
      for (const kind of new Set([
        ...r.groups.flatMap(terms),
        ...(name.length > 1 ? name.slice(-1) : []),
      ])) {
        const best = this.groups.get(kind);
        if (!best || r.commonness > best.commonness)
          this.groups.set(kind, { item, rank: 0, commonness: r.commonness });
      }
    }
  }

  private add(list: readonly string[], entry: Entry<T>): void {
    if (!list.length) return;
    const wins = (old: Entry<T> | undefined): boolean =>
      !old ||
      entry.rank > old.rank ||
      (entry.rank === old.rank && entry.commonness > old.commonness);
    const key = list.join(" ");
    if (wins(this.phrases.get(key))) this.phrases.set(key, entry);
    const bag = sortedKey(list);
    if (wins(this.bags.get(bag))) this.bags.set(bag, entry);
    this.longest = Math.max(this.longest, list.length);
    for (const w of list) {
      const keys = this.byWord.get(w);
      if (keys) keys.add(bag);
      else this.byWord.set(w, new Set([bag]));
    }
  }

  /** The best record for a phrase, or null when nothing is close. */
  find(text: string): NameMatch<T> | null {
    const all = terms(text);
    for (const list of [all, meaningful(all)]) {
      const hit = this.phrases.get(list.join(" ")) ?? this.bags.get(sortedKey(list));
      // "Red" alone is a colour, even though "red shiner" shortens to it.
      const vague = hit && hit.rank <= RANK.short && list.every((w) => TOO_COMMON.has(w));
      if (hit && !vague) return result(hit, false, false);
    }
    const list = meaningful(all);
    if (!list.length) return null;
    return this.closest(list) ?? this.typical(list);
  }

  /** Every record named in a longer sentence, longest names first, without overlaps. */
  mentions(text: string): Mention<T>[] {
    const list = terms(text);
    const found: Mention<T>[] = [];
    let i = 0;
    while (i < list.length) {
      let taken = 0;
      for (let n = Math.min(this.longest, list.length - i); n > 0 && !taken; n--) {
        const part = list.slice(i, i + n);
        const hit =
          this.phrases.get(part.join(" ")) ?? (n > 1 ? this.bags.get(sortedKey(part)) : undefined);
        const vague =
          !hit ||
          // Koi are animals as well as a pattern, so a whole name counts even when it is an everyday word.
          (n === 1 && hit.rank < RANK.name && (TOO_COMMON.has(part[0]) || FILLER.has(part[0]))) ||
          (hit.rank <= RANK.strainAlone && part.every((w) => TOO_COMMON.has(w) || FILLER.has(w)));
        if (hit && !vague) {
          found.push({ ...result(hit, false, false), text: part.join(" "), start: i, end: i + n });
          taken = n;
        }
      }
      if (!taken) {
        const known = !TOO_COMMON.has(list[i]) && !FILLER.has(list[i]);
        const group = known ? this.groups.get(list[i]) : undefined;
        if (group)
          found.push({ ...result(group, true, false), text: list[i], start: i, end: i + 1 });
      }
      i += taken || 1;
    }
    return found;
  }

  /** Allows typing slips, missing words and extra words, and scores by how much of the text is explained. */
  private closest(list: readonly string[]): NameMatch<T> | null {
    const similar = list.map((w) => this.similarWords(w));
    const candidates = new Set<string>();
    for (const options of similar)
      for (const option of options.keys())
        for (const bag of this.byWord.get(option) ?? []) candidates.add(bag);

    let best: { entry: Entry<T>; score: number } | null = null;
    for (const bag of candidates) {
      const entry = this.bags.get(bag);
      if (!entry || entry.rank === RANK.strainAlone) continue;
      const target = bag.split(" ");
      let explained = 0;
      let strong = false;
      const used = new Set<string>();
      for (const options of similar) {
        let top = 0;
        let topWord = "";
        for (const w of target) {
          const s = used.has(w) ? 0 : (options.get(w) ?? 0);
          if (s > top) {
            top = s;
            topWord = w;
          }
        }
        if (!topWord) continue;
        used.add(topWord);
        explained += top;
        if (!TOO_COMMON.has(topWord) && !this.groups.has(topWord)) strong = true;
      }
      const score = (2 * explained) / (list.length + target.length);
      // Two everyday words together can still be a name ("cherry barb"), one alone is not.
      if (!strong && (score < 0.95 || list.length < 2)) continue;
      // Extra words are fine around a full name ("super red bristlenose pleco"), but half a name is a guess:
      // "neon rainbowfish" must not become a neon tetra.
      const complete =
        target.length > 1
          ? explained >= target.length * 0.85
          : entry.rank >= RANK.alias && similar[similar.length - 1].has(target[0]);
      if (score < 0.75 && !complete) continue;
      const better =
        !best ||
        score > best.score + 1e-9 ||
        (Math.abs(score - best.score) <= 1e-9 &&
          (entry.rank > best.entry.rank ||
            (entry.rank === best.entry.rank && entry.commonness > best.entry.commonness)));
      if (better) best = { entry, score };
    }
    return best ? result(best.entry, false, true) : null;
  }

  private similarWords(word: string): Map<string, number> {
    const out = new Map<string, number>();
    if (this.byWord.has(word)) out.set(word, 1);
    const limit = slips(word);
    if (!limit) return out;
    for (const known of this.byWord.keys()) {
      if (known === word) continue;
      const d = editDistance(word, known, limit);
      if (d <= limit) out.set(known, 1 - d / Math.max(word.length, known.length));
      else if (word.length >= 4 && known.startsWith(word))
        out.set(known, (0.95 * word.length) / known.length);
    }
    return out;
  }

  /** "Tetras" or "a small pleco": suggest the most widely kept member. Words that name something else rule it out. */
  private typical(list: readonly string[]): NameMatch<T> | null {
    for (const w of [...list].reverse()) {
      const hit = this.groups.get(w);
      if (hit && list.every((other) => other === w || TOO_COMMON.has(other)))
        return result(hit, true, false);
    }
    return null;
  }
}

function result<T>(entry: Entry<T>, generic: boolean, approximate: boolean): NameMatch<T> {
  return entry.variety === undefined
    ? { item: entry.item, generic, approximate }
    : { item: entry.item, variety: entry.variety, generic, approximate };
}

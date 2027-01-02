import { compatibilityCopy as copy } from "../copy/compatibility";
import type { IssueText } from "../copy/compatibility";
import type { KbFacts } from "../data/kb";
import type { Material, Plant, Species } from "../data/schema";
import { flowNeed, stillWaterLimit } from "./flow";
import { grossLitres, hasBed, waterLitres } from "./geometry";
import { nitrateTarget, outside, parameterWindow, sharedRange, WATER_SLACK } from "./limits";
import type { RangeKey } from "./limits";
import { countName, listNames, lowerName, pluralName } from "./names";
import { materialOfPiece } from "./pieces";
import { animalsInside, poorReading, toxinSeverity, toxinState } from "./readings";
import type { ToxinState } from "./readings";
import { headroom, stocking, stockRows, tankFit } from "./stocking";
import { DIRT_ID, disturbsCap, findSubstrate } from "./substrate";
import { CLEAR_PPM, FREE_AMMONIA_LIMITS, SMALL_CHANGE, unionisedFraction } from "./toxins";
import type { Issue, Livestock, Planting, Preferences, Severity, TankDesign } from "./types";
import { fmt, fmtLength, fmtRange, fmtTemp, fmtVolume, fmtWater, METRIC } from "./units";
import { isMeasured } from "./water";

export { parameterWindow } from "./limits";
export type { ParameterWindow, SharedRange } from "./limits";

type Range = readonly [number, number];
type Topic = Issue["topic"];
type Parameter = RangeKey;

interface Row {
  species: Species;
  count: number;
}

interface Context {
  design: TankDesign;
  kb: KbFacts;
  prefs: Preferences;
  rows: Row[];
  fish: Row[];
  plants: Plant[];
  substrate: Material | undefined;
  /** Ammonia and nitrite as last tested. */
  toxins: ToxinState;
  /** Rock and wood in the scene that the knowledge base knows. */
  hardscape: Material[];
  hasWood: boolean;
  /** Animals that are in the water already, so that nobody can choose others in their place. */
  living: ReadonlySet<string>;
  /** Pairs already explained by a stronger rule. Later rules skip them so nobody reads the same thing twice. */
  explained: Set<string>;
}

type Rule = (c: Context) => Issue[];

const SEVERITY_ORDER: Record<Severity, number> = { stop: 0, warn: 1, note: 2 };
/** Within one severity, what most needs attention first. */
const TOPIC_ORDER: readonly Topic[] = [
  "cycle",
  "space",
  "predation",
  "temperature",
  "aggression",
  "bioload",
  "ph",
  "hardness",
  "invertebrates",
  "nipping",
  "equipment",
  "group",
  "flow",
  "substrate",
  "plants",
  "cover",
  "level",
  "legal",
];

const pairKey = (a: Species, b: Species): string =>
  a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
const has = (s: Species, flag: Species["flags"][number]): boolean => s.flags.includes(flag);
const all = (items: readonly Species[], limit?: number): string =>
  listNames(
    items.map((s) => pluralName(s.name)),
    limit,
  );
/** Close relatives read each other as rivals and can interbreed. */
const sameGenus = (a: Species, b: Species): boolean =>
  a.scientific.split(" ")[0].toLowerCase() === b.scientific.split(" ")[0].toLowerCase();
const uniq = <T>(items: readonly T[]): T[] => [...new Set(items)];
const speciesOf = (rows: readonly Row[]): Species[] => rows.map((r) => r.species);
const worst = (items: readonly Severity[]): Severity =>
  items.includes("stop") ? "stop" : items.includes("warn") ? "warn" : "note";
const percentText = (n: number): string => `${Math.round(n)}%`;

function issue(
  rule: string,
  severity: Severity,
  topic: Topic,
  species: readonly Species[],
  text: IssueText,
): Issue {
  const speciesIds = uniq(species.map((s) => s.id));
  return { id: [rule, ...speciesIds].join(":"), severity, topic, speciesIds, ...text };
}

/* ---------------------------------------------------------------- pairs */

interface Finding {
  severity: Severity;
  actor: Species;
  target: Species;
}

/** Runs a check over every ordered pair of different species that no earlier rule has explained. */
function findPairs(
  c: Context,
  test: (actor: Species, target: Species) => Severity | null,
  explains = false,
): Finding[] {
  const found: Finding[] = [];
  for (const { species: actor } of c.rows)
    for (const { species: target } of c.rows) {
      if (actor === target) continue;
      const severity = test(actor, target);
      if (severity && !c.explained.has(pairKey(actor, target)))
        found.push({ severity, actor, target });
    }
  if (explains) for (const f of found) c.explained.add(pairKey(f.actor, f.target));
  return found;
}

interface Group {
  severity: Severity;
  actors: Species[];
  targets: Species[];
}

/** One issue per culprit, and culprits with the same victims share an issue. */
function mergeFindings(found: readonly Finding[]): Group[] {
  const byActor = new Map<string, Group>();
  for (const f of found) {
    const key = `${f.severity}|${f.actor.id}`;
    const g = byActor.get(key);
    if (g) g.targets.push(f.target);
    else byActor.set(key, { severity: f.severity, actors: [f.actor], targets: [f.target] });
  }
  const merged = new Map<string, Group>();
  for (const g of byActor.values()) {
    const key = `${g.severity}|${g.targets
      .map((t) => t.id)
      .sort()
      .join("|")}`;
    const same = merged.get(key);
    if (same) same.actors.push(...g.actors);
    else merged.set(key, g);
  }
  return [...merged.values()];
}

const groupSpecies = (g: Group): Species[] => [...g.actors, ...g.targets];

/** Symmetric version: both species play the same part, so each pair is reported once. */
function mergeSymmetric(found: readonly Finding[]): { severity: Severity; species: Species[] }[] {
  const groups: { severity: Severity; species: Species[] }[] = [];
  for (const f of found) {
    const near = groups.find((g) => g.species.includes(f.actor) || g.species.includes(f.target));
    if (near) {
      near.species = uniq([...near.species, f.actor, f.target]);
      near.severity = worst([near.severity, f.severity]);
    } else groups.push({ severity: f.severity, species: [f.actor, f.target] });
  }
  return groups;
}

/* ------------------------------------------------- mixes that explain everything else */

const speciesOnly: Rule = (c) => {
  const loners = c.rows.filter((r) => has(r.species, "species-only"));
  if (!loners.length || c.rows.length < 2) return [];
  for (const { species } of loners)
    for (const other of c.rows)
      if (other.species.id !== species.id) c.explained.add(pairKey(species, other.species));
  return loners.map(({ species }) => {
    const others = speciesOf(c.rows.filter((r) => r.species.id !== species.id));
    const hunts = has(species, "predator") || species.temperament === "aggressive";
    return issue(
      "species-only",
      hunts ? "stop" : "warn",
      "aggression",
      [species, ...others],
      copy.speciesOnly({ loners: pluralName(species.name), others: all(others), hunts }),
    );
  });
};

export const isGoldfish = (s: Species): boolean => s.group === "goldfish-koi";
const shared = (items: readonly Species[], p: Parameter): Range => [
  Math.max(...items.map((s) => s[p][0])),
  Math.min(...items.map((s) => s[p][1])),
];
/** The shared range, or the full spread when the animals do not agree with each other. */
const sharedOrSpread = (items: readonly Species[], p: Parameter): Range => {
  const r = shared(items, p);
  if (r[0] <= r[1]) return r;
  return [Math.min(...items.map((s) => s[p][0])), Math.max(...items.map((s) => s[p][1]))];
};

const goldfishMix: Rule = (c) => {
  const goldfish = speciesOf(c.fish.filter((r) => isGoldfish(r.species)));
  const others = speciesOf(
    c.fish.filter(
      ({ species: s }) =>
        !isGoldfish(s) && (s.group === "pleco" || !has(s, "cool-water")) && s.tempC[0] >= 20,
    ),
  ).filter((s) => goldfish.some((g) => !c.explained.has(pairKey(g, s))));
  if (!goldfish.length || !others.length) return [];
  for (const g of goldfish) for (const o of others) c.explained.add(pairKey(g, o));
  const size = Math.max(...goldfish.map((s) => s.sizeCm));
  const swallows = goldfish.some((g) => others.some((o) => eats(g, o) === "stop"));
  const overlap = shared([...goldfish, ...others], "tempC");
  const severity: Severity = swallows || overlap[1] - overlap[0] < 1 ? "stop" : "warn";
  return [
    issue(
      "goldfish-tropical",
      severity,
      "temperature",
      [...goldfish, ...others],
      copy.goldfish({
        goldfish: all(goldfish),
        others: all(others),
        goldfishTemp: fmtRange("temp", sharedOrSpread(goldfish, "tempC"), c.prefs),
        othersTemp: fmtRange("temp", sharedOrSpread(others, "tempC"), c.prefs),
        size: fmtLength(size, c.prefs),
        swallows,
        plecos: others.some((s) => s.group === "pleco"),
      }),
    ),
  ];
};

type CichlidOrigin = Exclude<keyof typeof copy.cichlidOrigins, "lakes">;
const CICHLID_ORIGIN: Partial<Record<Species["group"], CichlidOrigin>> = {
  "malawi-cichlid": "malawi",
  "tanganyika-cichlid": "tanganyika",
  "american-cichlid": "american",
  "angelfish-discus": "american",
  "other-african-cichlid": "african",
  "asian-cichlid": "asian",
};
const cichlidOrigin = (s: Species): CichlidOrigin | undefined => {
  if (s.group !== "dwarf-cichlid") return CICHLID_ORIGIN[s.group];
  return /africa|congo|cameroon|nigeria|guinea/i.test(s.origin) ? "african" : "american";
};

/** Only mixes with a Rift Lake side are judged here. Other cichlids are left to the temper and size rules. */
const cichlidMix: Rule = (c) => {
  const from = (...origins: CichlidOrigin[]): Species[] =>
    speciesOf(c.fish).filter((s) => {
      const origin = cichlidOrigin(s);
      return origin !== undefined && origins.includes(origin);
    });
  const compare = (as: Species[], bs: Species[], bothLakes: boolean): Issue[] => {
    const open = as.some((a) => bs.some((b) => !c.explained.has(pairKey(a, b))));
    if (!open) return [];
    for (const a of as) for (const b of bs) c.explained.add(pairKey(a, b));
    const origin = (list: Species[]): string => {
      const places = uniq(list.map(cichlidOrigin)).flatMap((o) => o ?? []);
      const lakes = places.includes("malawi") && places.includes("tanganyika");
      return lakes
        ? copy.cichlidOrigins.lakes
        : listNames(places.map((o) => copy.cichlidOrigins[o]));
    };
    const ph = shared([...as, ...bs], "ph");
    const text = copy.cichlidMix({
      a: all(as),
      b: all(bs),
      originA: origin(as),
      originB: origin(bs),
      phA: fmtRange("ph", sharedOrSpread(as, "ph"), c.prefs),
      phB: fmtRange("ph", sharedOrSpread(bs, "ph"), c.prefs),
    });
    const severity: Severity = !bothLakes && ph[1] - ph[0] < 0.4 ? "stop" : "warn";
    return [issue("cichlid-mix", severity, "aggression", [...as, ...bs], text)];
  };
  return [
    ...compare(from("malawi", "tanganyika"), from("american", "african", "asian"), false),
    ...compare(from("malawi"), from("tanganyika"), true),
  ];
};

const isLakeCichlid = (s: Species): boolean =>
  s.group === "malawi-cichlid" || s.group === "tanganyika-cichlid";
const fromRiftLake = (s: Species): boolean =>
  isLakeCichlid(s) || /\blake (malawi|tanganyika)\b/i.test(s.origin);

/** Whether the tank holds cichlids from the rift lakes. The best company for them is other fish from there. */
export const isRiftTank = (residents: readonly Species[]): boolean => residents.some(isLakeCichlid);

/**
 * Whether an animal is worth suggesting beside these. Some hardy strangers get by beside goldfish, and some of the
 * smaller rift lake cichlids beside livebearers, but both do best among their own.
 */
export const goesWith = (residents: readonly Species[], s: Species): boolean =>
  s.kind !== "fish" ||
  residents.every(
    (o) =>
      o.kind !== "fish" ||
      (isGoldfish(o) === isGoldfish(s) &&
        (!isLakeCichlid(o) || fromRiftLake(s)) &&
        (!isLakeCichlid(s) || fromRiftLake(o))),
  );

/** Notes about the company or the current. Suggestions avoid them where they can. */
const TO_WATCH: ReadonlySet<string> = new Set([
  "tank-size",
  "pushy",
  "nipping-slow",
  "territory",
  "hybrids",
  "outfed",
  "snail-risk",
  "flow-mix",
  "flow-strong",
  "substrate-grain",
]);
export const isToWatch = (i: Issue): boolean => i.severity === "note" && TO_WATCH.has(ruleOf(i));

/** Notes about buying, care and handling. They are worth reading, but nothing in the tank has to change for them. */
const ADVICE: ReadonlySet<string> = new Set([
  "bioload",
  "brackish",
  "conspecific",
  "cover",
  "cycle-plan",
  "electric",
  "legal",
  "level-crowding",
  "male-ratio",
  "medicine",
  "plant-water",
  "plants-dug",
  "plants-eaten",
  "rock-soft-fish",
  "shrimp-risk",
  "soil-hard-water",
  "spines",
  "temp-narrow",
  "wood-eaters",
  "wood-hard-fish",
]);
/**
 * A note about something that a change could settle: animals that get in each other's way, or a setting that does not
 * suit them. It is part of what to fix, and a reason to think twice about animals that someone does not have yet.
 */
export const isCaution = (i: Issue): boolean => i.severity === "note" && !ADVICE.has(ruleOf(i));

/** Malawi cichlids chase all day, which only their neighbours from the rift lakes are made for. */
const malawiCompany: Rule = (c) => {
  const found = findPairs(
    c,
    (a, b) => {
      if (a.group !== "malawi-cichlid" || a.temperament === "peaceful") return null;
      // Rules of their own cover other cichlids, shrimp and snails.
      if (b.kind === "shrimp" || isMollusc(b) || cichlidOrigin(b)) return null;
      if (b.temperament === "aggressive" || fromRiftLake(b)) return null;
      // Armoured or much larger fish shrug it off.
      if (b.group === "pleco" || b.sizeCm >= a.sizeCm * 1.5) return null;
      return b.sizeCm < a.sizeCm ? "stop" : "warn";
    },
    true,
  );
  return mergeFindings(found).map((g) =>
    issue(
      "malawi-company",
      g.severity,
      "aggression",
      groupSpecies(g),
      copy.malawiCompany({ bullies: all(g.actors), victims: all(g.targets) }),
    ),
  );
};

const brackish: Rule = (c) => {
  const salty = speciesOf(c.rows.filter((r) => has(r.species, "brackish")));
  if (!salty.length) return [];
  const fresh = speciesOf(c.rows).filter(
    (s) => !has(s, "brackish") && salty.some((b) => !c.explained.has(pairKey(b, s))),
  );
  const names = all(salty);
  if (!fresh.length)
    return [issue("brackish", "note", "hardness", salty, copy.brackishAlone({ salty: names }))];
  for (const s of salty) for (const f of fresh) c.explained.add(pairKey(s, f));
  return [
    issue(
      "brackish-mix",
      "warn",
      "hardness",
      [...salty, ...fresh],
      copy.brackishMix({ salty: names, fresh: all(fresh) }),
    ),
  ];
};

/* ---------------------------------------------------------------- shared water */

const gapBetween = (a: Range, b: Range): number => Math.max(a[0] - b[1], b[0] - a[1]);

interface Split {
  odd: Species[];
  rest: Species[];
  gap: number;
}

/**
 * Finds the setting that suits the most species and returns the ones left out. Naming the odd ones out is
 * far more useful than listing every pair that disagrees.
 */
function splitByRange(c: Context, p: Parameter, includeExplained = false): Split | null {
  const items = speciesOf(c.rows);
  if (items.length < 2) return null;
  const inside = (v: number): Row[] =>
    c.rows.filter(({ species: s }) => s[p][0] <= v && v <= s[p][1]);
  const animals = (rows: readonly Row[]): number => rows.reduce((n, r) => n + r.count, 0);
  const best = speciesOf(
    uniq(items.flatMap((s) => s[p]))
      .map(inside)
      .reduce((a, b) =>
        b.length > a.length || (b.length === a.length && animals(b) > animals(a)) ? b : a,
      ),
  );
  const clashes = (s: Species): Species[] =>
    best.filter(
      (m) => gapBetween(s[p], m[p]) > 0 && (includeExplained || !c.explained.has(pairKey(s, m))),
    );
  const odd = items.filter((s) => !best.includes(s) && clashes(s).length > 0);
  if (!odd.length) return null;
  const rest = uniq(odd.flatMap(clashes));
  const gap = Math.max(...odd.flatMap((s) => rest.map((m) => gapBetween(s[p], m[p]))));
  return { odd, rest, gap };
}

const QUANTITY = { tempC: "temp", ph: "ph", gh: "gh" } as const;

function overlapIssue(
  c: Context,
  rule: string,
  topic: Topic,
  severity: Severity,
  split: Split,
  params: readonly Parameter[],
  noun: keyof typeof copy.overlap,
): Issue {
  const range = (items: readonly Species[]): string =>
    params.map((p) => fmtRange(QUANTITY[p], sharedOrSpread(items, p), c.prefs)).join(" and ");
  const oddIds = new Set(split.odd.map((s) => s.id));
  const keepers = speciesOf(c.rows).filter((s) => !oddIds.has(s.id));
  const agreed = params.every((p) => {
    const r = shared(keepers, p);
    return r[0] <= r[1];
  });
  return issue(
    rule,
    severity,
    topic,
    [...split.odd, ...split.rest],
    copy.overlapConflict({
      odd: all(split.odd),
      rest: all(split.rest),
      topic: copy.overlap[noun],
      ranges: [split.odd, split.rest]
        .map((items) => copy.overlapRange({ animals: all(items), range: range(items) }))
        .join(" "),
      keep: agreed ? range(keepers) : null,
      evenSplit: split.odd.length === split.rest.length && keepers.length === split.rest.length,
      living: liveHere(c, [...split.odd, ...split.rest]),
    }),
  );
}

const sameSpecies = (a: readonly Species[], b: readonly Species[]): boolean =>
  a.length === b.length && a.every((s) => b.includes(s));

const temperatureOverlap: Rule = (c) => {
  const split = splitByRange(c, "tempC");
  if (split)
    return [
      overlapIssue(
        c,
        "temp-overlap",
        "temperature",
        split.gap >= 2 ? "stop" : "warn",
        split,
        ["tempC"],
        "temperature",
      ),
    ];
  const window = sharedRange(speciesOf(c.rows), "tempC");
  const low = window && c.kb.speciesById.get(window.lowFrom);
  const high = window && c.kb.speciesById.get(window.highFrom);
  if (!window?.overlaps || !low || !high || low.id === high.id || window.high - window.low >= 1)
    return [];
  if (c.explained.has(pairKey(low, high))) return [];
  return [
    issue(
      "temp-narrow",
      "note",
      "temperature",
      [high, low],
      copy.narrowTemperature({
        low: pluralName(high.name),
        high: pluralName(low.name),
        range: fmtRange("temp", [window.low, window.high], c.prefs),
        heater: c.design.equipment.heater,
      }),
    ),
  ];
};

const chemistryOverlap: Rule = (c) => {
  const ph = splitByRange(c, "ph");
  const gh = splitByRange(c, "gh");
  const phSeverity: Severity = ph && ph.gap >= 0.7 ? "stop" : "warn";
  const ghSeverity: Severity = gh && gh.gap >= 5 ? "stop" : "warn";
  // Soft water is acidic and hard water alkaline, so one mismatch usually shows up in both numbers.
  if (ph && gh && (sameSpecies(ph.odd, gh.odd) || sameSpecies(ph.odd, gh.rest))) {
    const both = {
      ...ph,
      rest: uniq([...ph.rest, ...(sameSpecies(ph.odd, gh.odd) ? gh.rest : gh.odd)]),
    };
    return [
      overlapIssue(
        c,
        "water-overlap",
        "ph",
        worst([phSeverity, ghSeverity]),
        both,
        ["ph", "gh"],
        "chemistry",
      ),
    ];
  }
  return [
    ...(ph ? [overlapIssue(c, "ph-overlap", "ph", phSeverity, ph, ["ph"], "ph")] : []),
    ...(gh ? [overlapIssue(c, "gh-overlap", "hardness", ghSeverity, gh, ["gh"], "hardness")] : []),
  ];
};

/* ---------------------------------------------------------------- the user's own water */

type Problem = Exclude<keyof typeof copy.waterOff, "both">;

interface Deviation {
  parameter: Parameter;
  problem: Problem;
  species: Species[];
  size: number;
}

/** Species that already disagree with the rest cannot be helped by changing the water, so they are left out. */
function deviations(c: Context, p: Parameter, low: Problem, high: Problem): Deviation[] {
  const odd = new Set(splitByRange(c, p, true)?.odd.map((s) => s.id));
  const have = c.design.water[p];
  const under: Deviation = { parameter: p, problem: low, species: [], size: 0 };
  const over: Deviation = { parameter: p, problem: high, species: [], size: 0 };
  for (const { species } of c.rows) {
    if (odd.has(species.id)) continue;
    const side = have < species[p][0] ? under : over;
    const off = outside(have, species[p]);
    if (off <= WATER_SLACK[p]) continue;
    side.species.push(species);
    side.size = Math.max(side.size, off);
  }
  return [under, over].filter((d) => d.species.length > 0);
}

const scale = (size: number, warn: number, stop: number): Severity =>
  size > stop ? "stop" : size > warn ? "warn" : "note";

const waterTemperature: Rule = (c) =>
  deviations(c, "tempC", "tooCool", "tooWarm").map((d) => {
    const ok = sharedRange(d.species, "tempC");
    const everyone = sharedRange(speciesOf(c.rows), "tempC");
    const target = everyone?.overlaps ? everyone : ok?.overlaps ? ok : null;
    const range = target && fmtRange("temp", [target.low, target.high], c.prefs);
    const cool = d.problem === "tooCool";
    const { setHeater, coolDown, addHeater, coolRoom } = copy.waterFixes;
    const [warmer, cooler] = c.design.equipment.heater
      ? [setHeater, coolDown]
      : [addHeater, coolRoom];
    return issue(
      cool ? "temp-low" : "temp-high",
      scale(d.size, 1, 4),
      "temperature",
      d.species,
      copy.waterMismatch({
        animals: all(d.species),
        problem: copy.waterOff[d.problem],
        have: fmtTemp(c.design.water.tempC, c.prefs),
        need: copy.overlapRange({
          animals: all(d.species),
          range: fmtRange("temp", sharedOrSpread(d.species, "tempC"), c.prefs),
        }),
        fix: !range ? copy.waterFixes.chooseTemperature : (cool ? warmer : cooler)(range),
      }),
    );
  });

const waterChemistry: Rule = (c) => {
  const ph = deviations(c, "ph", "tooAcidic", "tooAlkaline");
  const gh = deviations(c, "gh", "tooSoft", "tooHard");
  const estimated = (["ph", "gh"] as const).filter((key) => !isMeasured(c.design, key));
  const isEstimate = (d: Deviation): boolean => estimated.some((key) => key === d.parameter);
  const used = new Set<Deviation>();
  const groups: { species: Species[]; parts: Deviation[] }[] = [];
  for (const d of ph) {
    const wanted: Problem = d.problem === "tooAcidic" ? "tooSoft" : "tooHard";
    const twin = gh.find(
      (g) => g.problem === wanted && g.species.some((s) => d.species.includes(s)),
    );
    if (twin) used.add(twin);
    groups.push({
      species: twin ? uniq([...d.species, ...twin.species]) : d.species,
      parts: twin ? [twin, d] : [d],
    });
  }
  for (const d of gh) if (!used.has(d)) groups.push({ species: d.species, parts: [d] });

  return groups.map(({ species, parts }) => {
    const severity = worst(
      parts.map((d) => {
        const level = d.parameter === "ph" ? scale(d.size, 0.4, 1.2) : scale(d.size, 4, 10);
        // An estimate is not strong enough evidence to stop someone.
        return level === "stop" && isEstimate(d) ? "warn" : level;
      }),
    );
    const params = parts.map((d) => d.parameter);
    const needsMinerals = parts.some((d) => d.problem === "tooSoft" || d.problem === "tooAcidic");
    const guesses = parts.filter(isEstimate);
    const fixes = copy.waterFixes;
    const doubt =
      guesses.length === parts.length
        ? fixes.estimated
        : guesses.length
          ? fixes.partEstimated[guesses[0].parameter === "ph" ? "ph" : "gh"]
          : null;
    const fix =
      parts.length === 2
        ? fixes[needsMinerals ? "softAcidic" : "hardAlkaline"]
        : parts[0].parameter === "ph"
          ? fixes[needsMinerals ? "acidic" : "alkaline"]
          : fixes[needsMinerals ? "soft" : "hard"];
    const text = (p: Parameter, range: Range): string => fmtRange(QUANTITY[p], range, c.prefs);
    return issue(
      `water-${needsMinerals ? "soft" : "hard"}-${params.join("-")}`,
      severity,
      params.includes("ph") ? "ph" : "hardness",
      species,
      copy.waterMismatch({
        animals: all(species),
        problem:
          parts.length === 2
            ? copy.waterOff.both(copy.waterOff[parts[0].problem], copy.waterOff[parts[1].problem])
            : copy.waterOff[parts[0].problem],
        have: params.map((p) => fmt(QUANTITY[p], c.design.water[p], c.prefs)).join(" and "),
        need: copy.overlapRange({
          animals: all(species),
          range: params.map((p) => text(p, sharedOrSpread(species, p))).join(" and "),
        }),
        fix: doubt ? `${doubt} ${fix}` : fix,
      }),
    );
  });
};

/* ---------------------------------------------------------------- space */

const tankSize: Rule = (c) => {
  const tight = speciesOf(c.rows)
    .map((species) => ({ species, fit: tankFit(c.design, species) }))
    .sort((a, b) => a.fit.ratio - b.fit.ratio);
  return (["stop", "warn", "note"] as const).flatMap((severity) => {
    const species = tight.filter(({ fit }) => fit.shortfall === severity).map((t) => t.species);
    if (!species.length) return [];
    return [
      issue(
        "tank-size",
        severity,
        "space",
        species,
        copy.tankSize({
          animals: all(species),
          needs: species
            .slice(0, 3)
            .map((s) =>
              copy.tankNeed({
                animals: pluralName(s.name),
                volume: fmtVolume(s.minTankL, c.prefs),
                length: fmtLength(s.minTankLengthCm, c.prefs),
              }),
            )
            .join(" "),
          have: fmtVolume(grossLitres(c.design.tank), c.prefs),
          haveLength: fmtLength(c.design.tank.lengthCm, c.prefs),
          short: severity,
          several: species.length > 1,
          living: liveHere(c, species),
        }),
      ),
    ];
  });
};

const bioload: Rule = (c) => {
  const { percent: exact, perSpecies } = stocking(c.design, c.kb, c.prefs);
  const percent = Math.round(exact);
  if (percent <= 90) return [];
  const byId = new Map(c.rows.map((r) => [r.species.id, r.species]));
  const biggest = perSpecies
    .filter((p, i) => i === 0 || (i === 1 && p.share >= 0.25))
    .flatMap((p) => byId.get(p.speciesId) ?? []);
  const text = percentText(percent);
  if (percent <= 100)
    return [issue("bioload", "note", "bioload", biggest, copy.bioloadFull({ percent: text }))];
  return [
    issue(
      "bioload",
      "stop",
      "bioload",
      biggest,
      copy.bioload({
        percent: text,
        biggest: all(biggest),
        severe: percent > 175,
        // A bad test has an issue of its own, which says how much water to change and when that is not safe.
        living: !liveHere(c, biggest) ? null : c.toxins.response ? "tested" : "here",
      }),
    ),
  ];
};

const notRecommended: Rule = (c) => {
  const species = speciesOf(c.rows).filter(
    (s) => has(s, "not-recommended") && tankFit(c.design, s).shortfall === null,
  );
  if (!species.length) return [];
  const why = species
    .slice(0, 2)
    .map((s) => s.care)
    .join(" ");
  return [
    issue(
      "not-recommended",
      "note",
      "space",
      species,
      copy.notRecommended({ animals: all(species), why }),
    ),
  ];
};

const landNeeded: Rule = (c) => {
  const species = speciesOf(c.rows.filter((r) => has(r.species, "semi-aquatic")));
  // A gap of 12 cm or more suggests the tank is part-filled on purpose.
  if (!species.length || c.design.tank.waterGapCm >= 12) return [];
  return [issue("needs-land", "warn", "space", species, copy.land({ animals: all(species) }))];
};

/* ---------------------------------------------------------------- groups */

const groupSize: Rule = (c) => {
  const short = c.rows.filter((r) => r.count < r.species.minGroup);
  const rough = (s: Species): boolean => has(s, "fin-nipper") || has(s, "conspecific-aggression");
  // A lone shoaling fish suffers and a few rough ones turn on each other. A single gourami or ram only misses company,
  // and so does a shoal that is one or two short, such as six of a fish that is better kept in eights.
  const matters = ({ species: s, count }: Row): boolean =>
    s.kind === "fish" &&
    count < s.minGroup * 0.75 &&
    (rough(s) ? s.minGroup >= 4 : s.minGroup >= 5 && count * 2 < s.minGroup);
  return (["warn", "note"] as const).flatMap((severity) => {
    const rows = short.filter((row) => matters(row) === (severity === "warn"));
    if (!rows.length) return [];
    const missing = rows.map(({ species, count }) => ({
      species,
      count: species.minGroup - count,
    }));
    const room = missing.every((m) => headroom(c.design, c.kb, m.species) >= m.count);
    // Alone in the tank, would a full group of each have room?
    const fits = rows.every(({ species: s, count }) => {
      const alone = { ...c.design, livestock: [{ speciesId: s.id, count }] };
      return headroom(alone, c.kb, s) >= s.minGroup - count;
    });
    return [
      issue(
        "group-size",
        severity,
        "group",
        speciesOf(rows),
        copy.groupSize({
          animals: all(speciesOf(rows)),
          rows: rows
            .slice(0, 3)
            .map((r) =>
              copy.groupRow({ have: countName(r.species, r.count), min: r.species.minGroup }),
            )
            .join(" "),
          nippers: rows.some((r) => has(r.species, "fin-nipper")),
          additions: room ? listNames(missing.map((m) => countName(m.species, m.count))) : null,
          noRoom: !fits ? "tank" : rows.length === 1 ? "species" : "groups",
          living: liveHere(c, speciesOf(rows)),
          unsafe: c.design.status !== "planning" && c.toxins.response !== null,
        }),
      ),
    ];
  });
};

/** Two fighting fish injure each other, whichever sex they are and however large the tank is. */
const isFighter = (s: Species): boolean => s.group === "betta" && has(s, "conspecific-aggression");

/** One male lives with females of his kind, where a second male would fight him. */
export const keepsHarem = (s: Species): boolean => has(s, "one-male") && !isFighter(s);

const conspecific: Rule = (c) =>
  c.rows
    .filter(
      (r) => r.count > 1 && r.species.minGroup === 1 && has(r.species, "conspecific-aggression"),
    )
    .map(({ species, count }) => {
      const pairs = /cichlid|angelfish/.test(species.group);
      // One male with several females can work. A fish that wants no company at all needs room to keep away.
      const loner =
        isFighter(species) ||
        (species.kind === "fish" &&
          species.temperament === "semi-aggressive" &&
          !pairs &&
          !has(species, "one-male"));
      const litres = grossLitres(c.design.tank);
      // Four or more angelfish share out the chasing, where one of two or three would take it all.
      const shared =
        species.group === "angelfish-discus" && count >= 4 && litres >= species.minTankL;
      const roomy = shared || ((pairs || loner) && litres >= species.minTankL * count * 2);
      const base: Severity = loner || species.temperament === "aggressive" ? "stop" : "warn";
      const eased: Severity = base === "stop" ? "warn" : "note";
      // Two cichlids are often a breeding pair, which is how many of them are meant to be kept.
      const severity: Severity =
        pairs && count === 2 ? "note" : roomy && !isFighter(species) ? eased : base;
      // Says what the rule about males would say as well, so that one instruction covers both.
      if (keepsHarem(species))
        return issue(
          "one-male",
          severity,
          "aggression",
          [species],
          copy.oneMale({
            have: countName(species, count),
            animals: pluralName(species.name),
            extra: count - 1,
          }),
        );
      return issue(
        "conspecific",
        severity,
        "aggression",
        [species],
        shared
          ? copy.sharedChase({
              have: countName(species, count),
              animals: pluralName(species.name),
            })
          : copy.conspecific({
              have: countName(species, count),
              animals: pluralName(species.name),
              pairs,
            }),
      );
    });

/**
 * How many pairs the tank has ground for, or null for animals that do not live in pairs. Each pair needs about the
 * volume that the species needs at least. One male with several females is another matter.
 */
export function pairsThatFit(species: Species, tank: TankDesign["tank"]): number | null {
  const inPairs =
    species.minGroup === 2 &&
    species.group.includes("cichlid") &&
    has(species, "territorial") &&
    !has(species, "one-male");
  return inPairs ? Math.max(1, Math.floor(grossLitres(tank) / species.minTankL)) : null;
}

/** Cichlids that live in pairs, kept in a larger number than there is ground for. */
const pairRoom: Rule = (c) =>
  c.rows.flatMap(({ species, count }) => {
    const pairs = pairsThatFit(species, c.design.tank);
    if (pairs === null || count <= pairs * 2) return [];
    return [
      issue(
        "pair-room",
        has(species, "conspecific-aggression") ? "warn" : "note",
        "aggression",
        [species],
        copy.pairRoom({
          have: countName(species, count),
          animals: pluralName(species.name),
          pairs,
        }),
      ),
    ];
  });

const maleRatio: Rule = (c) => {
  const rows = c.rows.filter(
    ({ species: s, count }) =>
      count > 1 &&
      (has(s, "one-male") || s.group === "livebearer") &&
      // The rule about fish that fight their own kind has said how many to keep.
      !(s.minGroup === 1 && has(s, "conspecific-aggression")),
  );
  if (!rows.length) return [];
  // Two females for each male livebearer, so a pair has no room for one.
  const males = ({ species, count }: Row): number =>
    has(species, "one-male") ? 1 : Math.floor(count / 3);
  return [
    issue(
      "male-ratio",
      "note",
      "group",
      speciesOf(rows),
      copy.maleRatio({
        animals: all(speciesOf(rows)),
        rows: rows
          .slice(0, 3)
          .map((r) => copy.ratioRow({ have: countName(r.species, r.count), males: males(r) }))
          .join(" "),
      }),
    ),
  ];
};

const hybrids: Rule = (c) => {
  const found = c.rows.flatMap(({ species: a }, i) =>
    c.rows
      .slice(i + 1)
      .map((r) => r.species)
      .filter((b) => has(a, "hybridises") && has(b, "hybridises") && sameGenus(a, b))
      .map((b): Finding => ({ severity: "note", actor: a, target: b })),
  );
  return mergeSymmetric(found).map((g) =>
    issue("hybrids", "note", "group", g.species, copy.hybrids({ animals: all(g.species) })),
  );
};

/* ---------------------------------------------------------------- predation */

/** How bulky prey is for its length. A slim fish is easier to swallow than a deep one of the same length. */
const BULK: Record<Species["bodyShape"], number> = {
  slender: 0.85,
  standard: 1,
  deep: 1.25,
  stocky: 1.15,
  eel: 0.5,
  flat: 1.3,
  invert: 1,
};
/** Small-mouthed grazers and sifters that do not hunt fish, whatever their diet is called. */
const HARMLESS_MOUTHS: ReadonlySet<Species["group"]> = new Set([
  "corydoras",
  "pleco",
  "algae-eater",
  "loach",
  "shrimp",
  "snail",
  "clam",
]);

/** Cichlids that take small fish although they do not live by hunting. The other groups are dwarfs or grazers. */
const GAPING: ReadonlySet<Species["group"]> = new Set([
  "american-cichlid",
  "other-african-cichlid",
  "asian-cichlid",
]);
/** Prey a little longer than the longest that a record names is still at risk. */
const NEARLY = 1.2;
/** From this length on a gourami does the same, cm. */
const LARGE_GOURAMI_CM = 14;

function eats(hunter: Species, prey: Species): Severity | null {
  if (prey.kind !== "fish" && prey.kind !== "amphibian") return null;
  const hunts = has(hunter, "predator");
  if (hunter.swallowsCm) {
    if (prey.sizeCm <= hunter.swallowsCm) return hunts ? "stop" : "warn";
    return hunts && prey.sizeCm <= hunter.swallowsCm * NEARLY ? "warn" : null;
  }
  // Goldfish mean no harm, but they gulp down whatever fits.
  if (isGoldfish(hunter))
    return prey.sizeCm <= hunter.sizeCm / 4
      ? "stop"
      : prey.sizeCm <= hunter.sizeCm / 3
        ? "warn"
        : null;
  const ratio = (prey.sizeCm * BULK[prey.bodyShape]) / hunter.sizeCm;
  // A fish that lives by hunting takes prey up to about a third of its own length without trouble.
  if (hunts) return ratio <= 0.33 ? "stop" : ratio <= 0.42 ? "warn" : null;
  if (HARMLESS_MOUTHS.has(hunter.group)) return null;
  if (hunter.diet !== "carnivore" && hunter.diet !== "omnivore") return null;
  const peaceful = hunter.temperament === "peaceful";
  if (hunter.temperament === "aggressive")
    return ratio <= 0.25 ? "stop" : ratio <= 0.33 ? "warn" : null;
  // Calm eartheaters sift sand for their food and leave shoals alone.
  const sifts = peaceful && has(hunter, "fine-sand");
  const limit = GAPING.has(hunter.group)
    ? { calm: sifts ? 0.13 : 0.28, pushy: 0.3 }
    : hunter.group === "gourami" && hunter.sizeCm >= LARGE_GOURAMI_CM
      ? { calm: 0.22, pushy: 0.22 }
      : hunter.diet === "carnivore"
        ? { calm: 0.15, pushy: 0.2 }
        : { calm: 0.13, pushy: 0.18 };
  return ratio <= (peaceful ? limit.calm : limit.pushy) ? "warn" : null;
}

const sizeList = (c: Context, species: readonly Species[]): string =>
  species
    .slice(0, 3)
    .map((s) => copy.reaches({ animals: pluralName(s.name), size: fmtLength(s.sizeCm, c.prefs) }))
    .join(" ");

const predation: Rule = (c) =>
  mergeFindings(findPairs(c, eats, true)).map((g) =>
    issue(
      "predation",
      g.severity,
      "predation",
      groupSpecies(g),
      copy.predation({
        hunters: all(g.actors),
        prey: all(g.targets),
        sizes: sizeList(c, [...g.actors.slice(0, 1), ...g.targets.slice(0, 2)]),
        certain: g.severity === "stop",
      }),
    ),
  );

/** The rule for a fish that may leave adult shrimp alone and may not. */
export const SHRIMP_HUNTED = "shrimp-hunted";

export const eatsShrimp = (s: Species): boolean => s.shrimpSafe === "no" || has(s, "shrimp-eater");

const shrimpSafety: Rule = (c) => {
  const found = findPairs(c, (hunter, prey) => {
    if (prey.kind !== "shrimp" || hunter.kind === "shrimp" || hunter.kind === "snail") return null;
    if (!eatsShrimp(hunter)) {
      if (hunter.shrimpSafe !== "caution") return null;
      return hunter.huntsShrimp ? "warn" : "note";
    }
    // Amano-sized shrimp can hold their own against fish that are not much longer than they are.
    return prey.sizeCm >= 5 && hunter.sizeCm < prey.sizeCm * 2 ? "warn" : "stop";
  });
  return mergeFindings(found).map((g) => {
    const names = { hunters: all(g.actors), shrimp: all(g.targets) };
    if (g.severity === "warn" && !g.actors.some(eatsShrimp))
      return issue(
        SHRIMP_HUNTED,
        "warn",
        "invertebrates",
        groupSpecies(g),
        copy.shrimpHunted(names),
      );
    return issue(
      g.severity === "note" ? "shrimp-risk" : "shrimp-eaten",
      g.severity,
      "invertebrates",
      groupSpecies(g),
      g.severity === "note" ? copy.shrimpRisk(names) : copy.shrimpEaten(names),
    );
  });
};

const CICHLIDS: ReadonlySet<Species["group"]> = new Set([
  "dwarf-cichlid",
  "angelfish-discus",
  "american-cichlid",
  "malawi-cichlid",
  "tanganyika-cichlid",
  "other-african-cichlid",
]);
/** Crabs this small are no harder to eat than a dwarf shrimp, cm. */
const TINY_CRAB_CM = 1.5;

/** Crabs and crayfish are armed, but defenceless after each moult, so only much larger hunters take them for certain. */
const crustaceanSafety: Rule = (c) =>
  mergeFindings(
    findPairs(c, (hunter, prey) => {
      if (prey.kind !== "crab" && prey.kind !== "crayfish") return null;
      if (hunter.kind === "shrimp" || hunter.kind === "snail" || hunter.kind === "clam")
        return null;
      const tiny = prey.sizeCm <= TINY_CRAB_CM;
      if (!eatsShrimp(hunter) && !has(hunter, "predator")) {
        const picks =
          hunter.diet === "carnivore" ||
          CICHLIDS.has(hunter.group) ||
          hunter.kind === "crab" ||
          hunter.kind === "crayfish";
        return tiny && picks && hunter.shrimpSafe === "caution" ? "warn" : null;
      }
      const ratio = prey.sizeCm / hunter.sizeCm;
      if (tiny && ratio <= 0.5) return "stop";
      if (has(hunter, "predator")) return ratio <= 0.25 ? "stop" : ratio <= 0.6 ? "warn" : null;
      return ratio <= 0.33 ? "warn" : null;
    }),
  ).map((g) =>
    issue(
      "crustaceans-eaten",
      g.severity,
      "invertebrates",
      groupSpecies(g),
      copy.crustaceansEaten({
        hunters: all(g.actors),
        prey: all(g.targets),
        certain: g.severity === "stop",
      }),
    ),
  );

const isMollusc = (s: Species): boolean => s.kind === "snail" || s.kind === "clam";

const snailSafety: Rule = (c) => {
  const eaten = findPairs(c, (hunter, prey) => {
    if (!isMollusc(prey) || !has(hunter, "snail-eater")) return null;
    // An assassin snail works slowly, and is often kept to thin out other snails.
    const quick = has(hunter, "predator") && hunter.kind !== "snail";
    return quick && prey.sizeCm <= hunter.sizeCm / 2 ? "stop" : "warn";
  });
  // Not known as snail eaters: large hunters that swallow what fits, and fish that bite at tentacles.
  const atRisk = findPairs(c, (hunter, prey) => {
    if (!isMollusc(prey) || has(hunter, "snail-eater")) return null;
    if (has(hunter, "predator") && hunter.sizeCm >= 20 && prey.sizeCm <= hunter.sizeCm / 4)
      return "warn";
    const nips =
      isGoldfish(hunter) || (CICHLIDS.has(hunter.group) && hunter.temperament !== "peaceful");
    return nips && prey.kind === "snail" && hunter.sizeCm >= 10 ? "note" : null;
  });
  return [
    ...mergeFindings(eaten).map((g) =>
      issue(
        "snails-eaten",
        g.severity,
        "invertebrates",
        groupSpecies(g),
        copy.snailsEaten({
          hunters: all(g.actors),
          snails: all(g.targets),
          certain: g.severity === "stop",
        }),
      ),
    ),
    ...mergeFindings(atRisk).map((g) =>
      issue(
        "snail-risk",
        g.severity,
        "invertebrates",
        groupSpecies(g),
        copy.snailRisk({
          hunters: all(g.actors),
          snails: all(g.targets),
          swallows: g.severity === "warn",
        }),
      ),
    ),
  ];
};

const crayfish: Rule = (c) =>
  mergeFindings(
    findPairs(
      c,
      (hunter, prey) =>
        hunter.kind === "crayfish" &&
        hunter.sizeCm > 6 &&
        prey.kind === "fish" &&
        (prey.levels.includes("bottom") || prey.activity <= 2)
          ? "warn"
          : null,
      true,
    ),
  ).map((g) =>
    issue(
      "crayfish",
      "warn",
      "predation",
      groupSpecies(g),
      copy.crayfish({ crayfish: all(g.actors), fish: all(g.targets) }),
    ),
  );

/* ---------------------------------------------------------------- aggression */

const LABYRINTH: ReadonlySet<Species["group"]> = new Set(["betta", "gourami"]);
const showy = (s: Species): boolean =>
  has(s, "long-fins") || s.look.fins === "long" || s.look.fins === "flowing";

/** Guards a patch of the surface with a nest of bubbles, and takes every betta and gourami in it for a rival. */
const holdsSurface = (s: Species): boolean =>
  LABYRINTH.has(s.group) && has(s, "conspecific-aggression") && has(s, "territorial");
const heat = (s: Species): number => (holdsSurface(s) ? 2 : 0) + (isFighter(s) ? 1 : 0);

const labyrinthRivals: Rule = (c) => {
  // The mouthbrooding bettas are calm. With another calm fish they are left to the rules for everyone.
  const rivals = findPairs(
    c,
    (a, b) => {
      if (!LABYRINTH.has(a.group) || !LABYRINTH.has(b.group)) return null;
      if (a.group !== "betta" && b.group !== "betta") return null;
      // The hotter head is named first.
      if (heat(a) < heat(b) || (heat(a) === heat(b) && a.id > b.id)) return null;
      return heat(a) >= 2 || heat(b) === 1 ? "stop" : heat(a) === 1 ? "warn" : null;
    },
    true,
  );
  const mistaken = findPairs(
    c,
    (a, b) =>
      LABYRINTH.has(a.group) &&
      has(a, "conspecific-aggression") &&
      b.kind === "fish" &&
      showy(b) &&
      b.sizeCm <= a.sizeCm * 1.2 &&
      b.levels.some((l) => l !== "bottom")
        ? "warn"
        : null,
    true,
  );
  return [
    ...mergeFindings(rivals).map((g) =>
      issue(
        "labyrinth",
        g.severity,
        "aggression",
        groupSpecies(g),
        copy.labyrinthRivals({
          a: all(g.actors),
          b: all(g.targets),
          fight: g.severity === "stop",
        }),
      ),
    ),
    ...mergeFindings(mistaken).map((g) =>
      issue(
        "mistaken-rival",
        g.severity,
        "aggression",
        groupSpecies(g),
        copy.mistakenRival({ a: all(g.actors), b: all(g.targets) }),
      ),
    ),
  ];
};

/** Whether the record of an animal advises against the other one. */
const rulesOut = (a: Species, b: Species): boolean =>
  a.notWith?.some((name) => name === b.id || name === b.group) ?? false;

/** Company that a record advises against for a reason no other rule knows. */
const ruledOut: Rule = (c) =>
  mergeFindings(
    findPairs(c, (a, b) => (rulesOut(a, b) && !has(a, "fin-nipper") ? "warn" : null), true),
  ).map((g) =>
    issue(
      "ruled-out",
      g.severity,
      "aggression",
      groupSpecies(g),
      copy.ruledOut({
        a: all(g.actors),
        b: all(g.targets),
        advice: g.actors.map((s) => s.compatibility).join(" "),
      }),
    ),
  );

/**
 * Goldfish with hoods, bulging eyes or heavy bodies are slow to find their food and easily hurt. Their records allow
 * only round-bodied goldfish beside them.
 */
const slowGoldfish: Rule = (c) => {
  const slow = (s: Species): boolean => isGoldfish(s) && has(s, "slow-eater");
  const round = (s: Species): boolean =>
    isGoldfish(s) && s.bodyShape === "deep" && !has(s, "not-recommended");
  const found = findPairs(
    c,
    (quick, s) =>
      slow(s) && quick.kind === "fish" && !slow(quick) && !round(quick) ? "warn" : null,
    true,
  );
  return mergeFindings(found).map((g) =>
    issue(
      "slow-goldfish",
      g.severity,
      "group",
      groupSpecies(g),
      copy.speciesOnly({ loners: all(g.targets), others: all(g.actors), hunts: false }),
    ),
  );
};

const nipping: Rule = (c) => {
  const found = findPairs(c, (nipper, target) => {
    if (!has(nipper, "fin-nipper") || target.kind !== "fish") return null;
    if (rulesOut(nipper, target) && target.look.fins !== "flowing") return "warn";
    // A large, bold fish is left alone, unless its fins trail within reach of a whole shoal.
    const large = target.sizeCm > nipper.sizeCm * 3 && target.temperament !== "peaceful";
    if (large && !has(target, "long-fins")) return null;
    if (showy(target)) {
      // One that never leaves the bottom only nips what strays into its patch, and leaves its equals alone.
      if (nipper.levels.every((l) => l === "bottom") && !target.levels.includes("bottom"))
        return target.sizeCm >= nipper.sizeCm * 0.8 ? "note" : "warn";
      const keen = nipper.temperament !== "peaceful";
      if (keen && target.look.fins === "flowing") return "stop";
      return keen || has(target, "long-fins") ? "warn" : "note";
    }
    const slow = target.activity <= 2 || has(target, "slow-eater");
    return slow && target.levels.some((l) => l !== "bottom") ? "note" : null;
  });
  return mergeFindings(found).map((g) => {
    const nippers = all(g.actors);
    const victims = all(g.targets);
    if (g.severity === "note")
      return issue(
        "nipping-slow",
        "note",
        "nipping",
        groupSpecies(g),
        copy.nippingSlow({ nippers, victims }),
      );
    return issue(
      "nipping",
      g.severity,
      "nipping",
      groupSpecies(g),
      copy.nipping({ nippers, victims, severe: g.severity === "stop" }),
    );
  });
};

const shareLevel = (a: Species, b: Species): boolean => a.levels.some((l) => b.levels.includes(l));

const territorial: Rule = (c) => {
  const { lengthCm } = c.design.tank;
  const found = findPairs(
    c,
    (a, b) => {
      if (a.id > b.id || !has(a, "territorial") || !has(b, "territorial") || !shareLevel(a, b))
        return null;
      // Malawi cichlids are kept crowded on purpose, which spreads the aggression out.
      if (a.group === "malawi-cichlid" && b.group === "malawi-cichlid") return null;
      const roomy = lengthCm >= Math.max(a.minTankLengthCm, b.minTankLengthCm) * 1.5;
      // Plecos guard a cave or a piece of wood, mostly from each other. Two calm fish of different kinds only posture.
      const calm = a.temperament === "peaceful" && b.temperament === "peaceful";
      if (a.group !== b.group && (calm || a.group === "pleco" || b.group === "pleco"))
        return "note";
      // A small fish with trailing fins that lives alone or in a pair cannot hold its ground against a much larger
      // rival, however long the tank is.
      const [small, large] = a.sizeCm < b.sizeCm ? [a, b] : [b, a];
      if (
        showy(small) &&
        small.minGroup <= 2 &&
        large.sizeCm > small.sizeCm * 2 &&
        large.temperament !== "peaceful"
      )
        return "warn";
      const rivals =
        sameGenus(a, b) && has(a, "conspecific-aggression") && has(b, "conspecific-aggression");
      if (rivals) return roomy ? "warn" : "stop";
      return roomy ? "note" : "warn";
    },
    true,
  );
  return mergeSymmetric(found).map((g) =>
    issue(
      "territory",
      g.severity,
      "aggression",
      g.species,
      copy.territorial({
        animals: all(g.species),
        tight: g.severity !== "note",
        length: fmtLength(lengthCm, c.prefs),
      }),
    ),
  );
};

const bullying: Rule = (c) => {
  const found = findPairs(c, (bully, target) => {
    if (target.kind !== "fish" || target.temperament !== "peaceful") return null;
    // Armoured or much larger fish shrug it off.
    if (target.group === "pleco" || target.sizeCm >= bully.sizeCm * 1.5) return null;
    if (bully.temperament === "aggressive")
      return bully.sizeCm >= target.sizeCm * 2 ? "stop" : "warn";
    const holdsGround =
      bully.temperament === "semi-aggressive" &&
      has(bully, "territorial") &&
      shareLevel(bully, target) &&
      bully.sizeCm >= target.sizeCm * 1.3;
    // Neither a slow fish nor one that lives on the same floor can keep out of its way.
    const inTheWay =
      target.activity <= 2 || (bully.levels[0] === "bottom" && target.levels[0] === "bottom");
    return holdsGround && inTheWay ? "note" : null;
  });
  return mergeFindings(found).map((g) => {
    const names = { bullies: all(g.actors), victims: all(g.targets) };
    return g.severity === "note"
      ? issue("pushy", "note", "aggression", groupSpecies(g), copy.pushy(names))
      : issue(
          "bullying",
          g.severity,
          "aggression",
          groupSpecies(g),
          copy.bullying({ ...names, severe: g.severity === "stop" }),
        );
  });
};

/** Slow fish that wait for their food, and the kind of fish that never stops moving. */
const OUTFED_ACTIVITY = 2;
const RACING_ACTIVITY = 5;

/** A shoal of the fastest fish clears the food before a slow one has started. Goldfish have a rule of their own. */
export const outfeeds = (quick: Species, slow: Species): boolean =>
  quick.kind === "fish" &&
  slow.kind === "fish" &&
  !isGoldfish(slow) &&
  has(slow, "slow-eater") &&
  slow.activity <= OUTFED_ACTIVITY &&
  quick.activity >= RACING_ACTIVITY &&
  quick.minGroup >= 5 &&
  shareLevel(quick, slow);

const outfed: Rule = (c) => {
  const found = findPairs(c, (quick, slow) => (outfeeds(quick, slow) ? "note" : null));
  return mergeFindings(found).map((g) =>
    issue(
      "outfed",
      g.severity,
      "group",
      groupSpecies(g),
      copy.outfed({ quick: all(g.actors), slow: all(g.targets) }),
    ),
  );
};

/* ---------------------------------------------------------------- flow, oxygen and equipment */

const turnoverText = (n: number): string => String(Math.round(n * 10) / 10);

const flow: Rule = (c) => {
  const { turnover } = c.design.equipment;
  const still = speciesOf(c.fish).filter((s) => s.flow === "low");
  const strong = speciesOf(c.fish).filter((s) => s.flow === "high");
  if (still.length && strong.length)
    return [
      issue(
        "flow-mix",
        "note",
        "flow",
        [...still, ...strong],
        copy.flowMix({ still: all(still), strong: all(strong) }),
      ),
    ];
  if (strong.length && turnover < 6) {
    const severity = strong.some((s) => has(s, "high-oxygen")) ? "warn" : "note";
    return [
      issue(
        "flow-weak",
        severity,
        "flow",
        strong,
        copy.flowWeak({ animals: all(strong), turnover: turnoverText(turnover) }),
      ),
    ];
  }
  if (still.length && turnover > stillWaterLimit(flowNeed(c.design, c.kb)))
    return [
      issue(
        "flow-strong",
        "note",
        "flow",
        still,
        copy.flowStrong({ animals: all(still), turnover: turnoverText(turnover) }),
      ),
    ];
  return [];
};

const oxygen: Rule = (c) => {
  const { airStone, turnover } = c.design.equipment;
  const warm = c.design.water.tempC >= 27;
  if (airStone || turnover >= 8 || (turnover >= 6 && !warm)) return [];
  // Strong-current fish in a weak current have already been told to add flow, which also adds oxygen.
  const species = speciesOf(c.rows).filter(
    (s) => has(s, "high-oxygen") && !(s.flow === "high" && turnover < 6),
  );
  if (!species.length) return [];
  return [
    issue(
      "oxygen",
      warm ? "warn" : "note",
      "flow",
      species,
      copy.oxygen({ animals: all(species), temp: fmtTemp(c.design.water.tempC, c.prefs) }),
    ),
  ];
};

const filter: Rule = (c) => {
  if (c.design.equipment.filterType !== "none" || !c.rows.length) return [];
  const { percent } = stocking(c.design, c.kb);
  return [
    issue(
      "no-filter",
      percent > 30 ? "warn" : "note",
      "equipment",
      [],
      copy.noFilter({ percent: percentText(percent) }),
    ),
  ];
};

/** A tank without a heater follows the room, and living rooms get down to about this at night. */
export const UNHEATED_C = 18;

const heater: Rule = (c) => {
  if (c.design.equipment.heater) return [];
  const species = speciesOf(c.rows).filter((s) => s.tempC[0] > UNHEATED_C);
  if (!species.length) return [];
  const minimum = Math.max(...species.map((s) => s.tempC[0]));
  return [
    issue(
      "no-heater",
      minimum >= 24 ? "stop" : "warn",
      "equipment",
      species,
      copy.noHeater({ animals: all(species), minimum: fmtTemp(minimum, c.prefs) }),
    ),
  ];
};

const jumpers: Rule = (c) => {
  if (c.design.tank.lid) return [];
  const species = speciesOf(c.rows).filter((s) => has(s, "jumper") || has(s, "escape-artist"));
  return species.length
    ? [issue("jumpers", "warn", "equipment", species, copy.jumpers({ animals: all(species) }))]
    : [];
};

const medicine: Rule = (c) => {
  const species = speciesOf(c.rows).filter(
    (s) => has(s, "scaleless") || has(s, "medication-sensitive"),
  );
  const inverts = speciesOf(c.rows).filter(
    (s) => s.kind !== "fish" && s.kind !== "amphibian" && s.kind !== "turtle",
  );
  const finned = species.filter((s) => !inverts.includes(s));
  const listed = [...finned, ...inverts];
  if (!listed.length) return [];
  return [
    issue(
      "medicine",
      "note",
      inverts.length ? "invertebrates" : "equipment",
      listed,
      copy.medicine({
        animals: all(listed),
        sensitive: finned.length ? all(finned) : null,
        copper: inverts.length ? all(inverts) : null,
      }),
    ),
  ];
};

const handling: Rule = (c) => {
  const spiny = speciesOf(c.rows).filter((s) => has(s, "venomous"));
  const electric = speciesOf(c.rows).filter((s) => has(s, "electric"));
  return [
    ...(spiny.length
      ? [issue("spines", "note", "equipment", spiny, copy.spines({ animals: all(spiny) }))]
      : []),
    ...(electric.length
      ? [
          issue(
            "electric",
            "note",
            "equipment",
            electric,
            copy.electric({ animals: all(electric) }),
          ),
        ]
      : []),
  ];
};

const legal: Rule = (c) => {
  const species = speciesOf(c.rows).filter((s) => has(s, "invasive-regulated"));
  return species.length
    ? [issue("legal", "note", "legal", species, copy.legal({ animals: all(species) }))]
    : [];
};

/* ---------------------------------------------------------------- cycle */

/**
 * What a recent test of a running tank shows that keeps new animals waiting, apart from ammonia and nitrite. Null when
 * nothing does.
 */
export function readingIssue(
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences = METRIC,
  now?: Date,
): Issue | null {
  const poor = design.status === "running" ? poorReading(design, kb, now) : null;
  if (!poor) return null;
  const { measure, value } = poor;
  const say = copy.readings;
  const range =
    measure === "kh" || measure === "nitrate" ? null : parameterWindow(design, kb)[measure];
  const quantity = measure === "tempC" ? "temp" : measure;
  const [reading, detail] =
    quantity === "nitrate"
      ? [say.nitrate(value), say.nitrateAim(nitrateTarget(design, kb))]
      : [
          say[quantity](fmt(quantity, value, prefs)),
          !range
            ? say.khSpent
            : range.overlaps
              ? say.need(fmtRange(quantity, [range.low, range.high], prefs))
              : say.needClash(fmtRange(quantity, [range.high, range.low], prefs)),
        ];
  return issue(`reading-${measure}`, "warn", "cycle", [], {
    title: say.title(reading),
    detail,
    fix: say.fix(animalsInside(design) === "yes"),
  });
}

const cycle: Rule = (c) => {
  if (!c.rows.length) return [];
  const inside = animalsInside(c.design) === "yes";
  const { response } = c.toxins;
  if (c.design.status !== "planning" && response) {
    const { percent, trapped, shows } = response;
    const { ammonia = 0 } = c.toxins;
    const readings = shows.map((name) => ({ name, ppm: c.toxins[name] ?? 0 }));
    const share = (part: number): string => fmtWater((waterLitres(c.design) * part) / 100, c.prefs);
    const reading = listNames(
      readings.map((r) =>
        copy.toxinReading({ name: r.name, ppm: String(Math.round(r.ppm * 100) / 100) }),
      ),
    );
    const text = {
      reading,
      percent,
      trapped,
      volume: share(percent),
      step: `${SMALL_CHANGE}% (${share(SMALL_CHANGE)})`,
      ammonia: shows.includes("ammonia"),
      nitrite: shows.includes("nitrite"),
      trace:
        ammonia < CLEAR_PPM &&
        ammonia * unionisedFraction(c.toxins.ph, c.toxins.tempC) > FREE_AMMONIA_LIMITS.watch,
    };
    return [
      issue(
        "toxins",
        toxinSeverity(c.design),
        "cycle",
        [],
        !inside ? copy.toxinsCycling(text) : trapped ? copy.toxinsTrapped(text) : copy.toxins(text),
      ),
      // One water change deals with everything else that the test found, but not with a heater that runs hot.
      ...(poorReading(c.design, c.kb)?.measure === "tempC"
        ? [readingIssue(c.design, c.kb, c.prefs)].filter((i) => i !== null)
        : []),
    ];
  }
  if (c.design.status === "cycling")
    return [
      issue(
        "not-cycled",
        "warn",
        "cycle",
        speciesOf(c.rows),
        inside
          ? copy.notCycledInside()
          : c.substrate?.id === DIRT_ID
            ? copy.soilStart
            : copy.notCycled({ animals: all(speciesOf(c.rows)) }),
      ),
    ];
  if (c.design.status === "planning")
    return [
      issue(
        "cycle-plan",
        "note",
        "cycle",
        [],
        c.substrate?.id === DIRT_ID ? copy.soilStart : copy.cyclePlan(),
      ),
    ];
  const poor = poorReading(c.design, c.kb);
  // A value that the plan has taken over is judged by its own rule, which names the animals that suffer.
  const isJudged =
    !poor ||
    (poor.measure !== "nitrate" &&
      poor.measure !== "kh" &&
      poor.value === c.design.water[poor.measure]);
  const reading = isJudged ? null : readingIssue(c.design, c.kb, c.prefs);
  return reading ? [reading] : [];
};

/* ---------------------------------------------------------------- plants, bottom and cover */

const plantNames = (plants: readonly Plant[], limit?: number): string =>
  listNames(
    plants.map((p) => lowerName(p.name)),
    limit,
  );
const isRooted = (p: Plant): boolean =>
  p.form !== "epiphyte" && p.form !== "moss" && p.form !== "floating" && p.form !== "algae-ball";

const plantSafety: Rule = (c) => {
  const soft = c.plants.filter((p) => !p.toughAgainstFish);
  if (!soft.length) return [];
  const tough = c.plants.filter((p) => p.toughAgainstFish);
  const species = speciesOf(c.rows);
  const eaters = species.filter(
    (s) => s.plantSafe === "no" || (has(s, "plant-eater") && s.plantSafe !== "yes"),
  );
  const nibblers = species.filter(
    (s) => s.plantSafe === "caution" && !eaters.includes(s) && !has(s, "digger"),
  );
  const diggers = species.filter((s) => has(s, "digger") && !eaters.includes(s));
  const rooted = soft.filter(isRooted);
  const eaten = (who: Species[], severity: Severity): Issue[] =>
    who.length
      ? [
          issue(
            "plants-eaten",
            severity,
            "plants",
            who,
            copy.plantsEaten({
              eaters: all(who),
              plants: plantNames(soft),
              certain: severity === "warn",
              tough: tough.length ? plantNames(tough) : null,
            }),
          ),
        ]
      : [];
  return [
    ...eaten(eaters, "warn"),
    ...eaten(nibblers, "note"),
    ...(diggers.length && rooted.length
      ? [
          issue(
            "plants-dug",
            "note",
            "plants",
            diggers,
            copy.plantsDug({ diggers: all(diggers), plants: plantNames(rooted) }),
          ),
        ]
      : []),
  ];
};

const PLANT_TOLERANCE: Record<Parameter, number> = { tempC: 1, ph: 0.3, gh: 3 };

const plantWater: Rule = (c) => {
  const { water } = c.design;
  const off = c.plants.flatMap((plant) => {
    const parameter = (["tempC", "ph", "gh"] as const).find(
      (p) => outside(water[p], plant[p]) > PLANT_TOLERANCE[p],
    );
    return parameter ? [{ plant, parameter }] : [];
  });
  if (!off.length) return [];
  const have = uniq(off.map((o) => o.parameter))
    .map((p) => fmt(QUANTITY[p], water[p], c.prefs))
    .join(" and ");
  return [
    {
      id: ["plant-water", ...off.map((o) => o.plant.id)].join(":"),
      severity: "note",
      topic: "plants",
      speciesIds: [],
      ...copy.plantWater({
        plants: plantNames(off.map((o) => o.plant)),
        have,
        details: off
          .slice(0, 3)
          .map(({ plant, parameter }) =>
            copy.plantNeed({
              plant: lowerName(plant.name),
              range: fmtRange(QUANTITY[parameter], plant[parameter], c.prefs),
            }),
          )
          .join(" "),
      }),
    },
  ];
};

const cover: Rule = (c) => {
  const { plantLevel, plants, scene } = c.design;
  const shy = speciesOf(c.rows).filter((s) => has(s, "needs-cover"));
  if (!shy.length || plantLevel === "moderate" || plantLevel === "heavy") return [];
  const pieces = scene.items.filter((i) => i.kind === "hardscape" || i.kind === "decor").length;
  const planted = plants.reduce((n, p) => n + p.count, 0);
  if (pieces * 2 + planted >= 6) return [];
  return [issue("cover", "note", "cover", shy, copy.cover({ animals: all(shy) }))];
};

const LEVELS = ["bottom", "mid", "top"] as const;

const levelCrowding: Rule = (c) => {
  if (c.fish.length < 2) return [];
  const { percent } = stocking(c.design, c.kb);
  // Below this nothing is crowded, and above 100 the bioload message matters more.
  if (percent < 50 || percent > 100) return [];
  // Total body length is a fair stand-in for how much of a layer a species fills.
  const use = { bottom: 0, mid: 0, top: 0 };
  for (const { species: s, count } of c.fish)
    for (const level of s.levels) use[level] += (count * s.sizeCm) / s.levels.length;
  const total = use.bottom + use.mid + use.top;
  const [crowded, , empty] = [...LEVELS].sort((a, b) => use[b] - use[a]);
  const part = use[crowded] / total;
  if (part < 0.75) return [];
  const species = speciesOf(c.fish).filter((s) => s.levels.includes(crowded));
  return [
    issue(
      "level-crowding",
      "note",
      "level",
      species,
      copy.levelCrowding({
        percent: percentText(part * 100),
        crowded: copy.levels[crowded],
        empty: copy.levels[empty],
      }),
    ),
  ];
};

/** Enough sand for most animals that bury themselves. Their care advice gives between 3 and 10 cm. */
const BURROW_CM = 5;

/** Also used to preview this material in the library before the bed changes. */
export function soilIssues(design: TankDesign, kept: readonly Species[]): Issue[] {
  const issues: Issue[] = [];
  const diggers = kept.filter(disturbsCap);
  if (diggers.length)
    issues.push(issue("substrate-cap", "warn", "substrate", diggers, copy.soilCap(all(diggers))));
  if (design.plantLevel !== "heavy")
    issues.push(issue("soil-plants", "warn", "substrate", [], copy.soilPlants));
  return issues;
}

const bottomSubstrate: Rule = (c) => {
  const { substrate, prefs } = c;
  // Sifters touch the sand cap, not the grain size of the soil underneath.
  if (substrate?.id === DIRT_ID) return soilIssues(c.design, speciesOf(c.rows));
  const issues: Issue[] = [];
  const burrowers = speciesOf(c.rows).filter((s) => has(s, "burrower"));
  const { frontCm, backCm } = c.design.scene.substrate;
  const depth = (frontCm + backCm) / 2;
  if (burrowers.length && depth < 4)
    issues.push(
      issue(
        "substrate-depth",
        "note",
        "substrate",
        burrowers,
        copy.substrateShallow({
          animals: all(burrowers),
          depth: fmtLength(depth, prefs),
          wanted: fmtLength(BURROW_CM, prefs),
        }),
      ),
    );
  if (!substrate || substrate.type !== "substrate") return issues;
  const coarse = (substrate.grainMm?.[1] ?? 0) > 2;
  const harsh = substrate.safeForBottomDwellers === "no";
  if (!coarse && substrate.safeForBottomDwellers === "yes") return issues;
  const species = speciesOf(c.fish).filter(
    (s) => has(s, "fine-sand") || (harsh && s.levels.length === 1 && s.levels[0] === "bottom"),
  );
  if (species.length)
    issues.push(
      issue(
        "substrate-grain",
        harsh ? "warn" : "note",
        "substrate",
        species,
        copy.substrateSharp({
          animals: all(species),
          // "Natural fine gravel, 2 to 5 mm": the grain has its own place in the sentence.
          substrate: lowerName(substrate.name.split(",")[0]),
          grain: substrate.grainMm ? `${substrate.grainMm[0]} to ${substrate.grainMm[1]} mm` : null,
          harsh,
        }),
      ),
    );
  return issues;
};

const likesHardWater = (s: Species): boolean => has(s, "hard-water") || s.ph[0] >= 7.4;
const likesSoftWater = (s: Species): boolean => has(s, "blackwater") || s.gh[1] <= 6;

const waterChangingMaterials: Rule = (c) => {
  const { substrate, hardscape, design } = c;
  const issues: Issue[] = [];
  const hardFish = speciesOf(c.rows).filter(likesHardWater);
  const softFish = speciesOf(c.rows).filter(likesSoftWater);
  const acidic = substrate?.type === "substrate" && substrate.ph === "lowers" ? substrate : null;
  // Potting soil lowers pH as well, but it binds no hardness that hard water could use up.
  const softens = acidic?.hardness === "lowers" ? acidic : null;

  if (softens && design.water.kh >= 8)
    issues.push(
      issue(
        "soil-hard-water",
        "note",
        "substrate",
        [],
        copy.soilHardWater({
          substrate: lowerName(softens.name),
          kh: fmt("kh", design.water.kh, c.prefs),
          months: softens.activeMonths === null ? null : String(softens.activeMonths),
        }),
      ),
    );
  if (acidic && hardFish.length)
    issues.push(
      issue(
        "soil-hard-fish",
        "warn",
        softens ? "hardness" : "ph",
        hardFish,
        copy.soilHardFish({
          substrate: lowerName(acidic.name),
          animals: all(hardFish),
          softens: softens !== null,
        }),
      ),
    );
  const wood = hardscape.filter((m) => m.type === "wood" && m.tannins !== "none");
  if (wood.length && hardFish.length)
    issues.push(
      issue(
        "wood-hard-fish",
        "note",
        "hardness",
        hardFish,
        copy.woodHardFish({ wood: lowerName(wood[0].name), animals: all(hardFish) }),
      ),
    );
  const rock = hardscape.filter((m) => m.type === "rock" && m.hardness === "raises");
  if (rock.length && softFish.length) {
    const neutral = [...c.kb.materialsById.values()]
      .filter((m) => m.type === "rock" && m.hardness === "neutral" && m.ph === "neutral")
      .slice(0, 3);
    issues.push(
      issue(
        "rock-soft-fish",
        "note",
        "hardness",
        softFish,
        copy.rockSoftFish({
          rock: lowerName(rock[0].name),
          animals: all(softFish),
          neutral: neutral.length ? listNames(neutral.map((m) => lowerName(m.name))) : null,
        }),
      ),
    );
  }
  const chewers = speciesOf(c.rows).filter((s) => has(s, "wood-eater"));
  if (chewers.length && !c.hasWood)
    issues.push(
      issue("wood-eaters", "note", "cover", chewers, copy.woodEaters({ animals: all(chewers) })),
    );
  return issues;
};

/* ---------------------------------------------------------------- putting it together */

/** Mix rules come first because they mark pairs as explained. */
const PAIR_RULES: readonly Rule[] = [
  speciesOnly,
  goldfishMix,
  cichlidMix,
  malawiCompany,
  brackish,
  temperatureOverlap,
  chemistryOverlap,
  predation,
  shrimpSafety,
  crustaceanSafety,
  snailSafety,
  crayfish,
  labyrinthRivals,
  slowGoldfish,
  ruledOut,
  nipping,
  territorial,
  bullying,
  outfed,
  hybrids,
];

const TANK_RULES: readonly Rule[] = [
  waterTemperature,
  waterChemistry,
  tankSize,
  bioload,
  notRecommended,
  landNeeded,
  groupSize,
  conspecific,
  pairRoom,
  maleRatio,
  flow,
  oxygen,
  filter,
  heater,
  jumpers,
  medicine,
  handling,
  legal,
  cycle,
  plantSafety,
  plantWater,
  cover,
  levelCrowding,
  bottomSubstrate,
  waterChangingMaterials,
];

/** Mixes that are settled by choosing others, or by leaving one kind out. Neither helps animals that live here. */
const CHOOSE_OTHERS: ReadonlySet<string> = new Set([
  "species-only",
  "cichlid-mix",
  "malawi-company",
  "brackish-mix",
  "predation",
  "crayfish",
  "labyrinth",
  "mistaken-rival",
  "slow-goldfish",
  "ruled-out",
  "bullying",
]);
const liveHere = ({ living }: Context, species: readonly Species[]): boolean =>
  species.length > 0 && species.every((s) => living.has(s.id));

/** Advice for the tank as it is: the animals in it can move out, but they cannot be chosen again. */
const adviseOwner = (c: Context, i: Issue): Issue =>
  CHOOSE_OTHERS.has(ruleOf(i)) &&
  i.severity !== "note" &&
  i.speciesIds.every((id) => c.living.has(id))
    ? { ...i, fix: copy.separate }
    : i;

function contextFor(
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences,
  now: TankDesign = design,
): Context {
  const rows = stockRows(design, kb);
  const assets = uniq(
    design.scene.items
      .filter((i) => i.kind === "hardscape" || i.kind === "decor")
      .map((i) => i.asset),
  );
  const hardscape = uniq(assets.flatMap((a) => materialOfPiece(a, kb) ?? []));
  return {
    design,
    kb,
    prefs,
    rows,
    fish: rows.filter((r) => r.species.kind === "fish"),
    plants: design.plants
      .filter((p) => p.count > 0)
      .flatMap((p) => kb.plantsById.get(p.plantId) ?? []),
    substrate: hasBed(design) ? findSubstrate(design.substrateId, kb.materialsById) : undefined,
    toxins: toxinState(design),
    hardscape,
    living: new Set(
      animalsInside(now) === "yes"
        ? now.livestock.filter((l) => l.count > 0).map((l) => l.speciesId)
        : [],
    ),
    hasWood:
      hardscape.some((m) => m.type === "wood") || assets.some((a) => /wood|root|branch/.test(a)),
    explained: new Set(),
  };
}

const rank = (issues: Issue[]): Issue[] =>
  issues.sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      TOPIC_ORDER.indexOf(a.topic) - TOPIC_ORDER.indexOf(b.topic),
  );

/**
 * Everything worth saying about the design, most serious first. Unknown animals and plants are ignored. `now` is the
 * tank before a change that is only considered: its animals may live there already, and the others can still be chosen.
 */
export function checkTank(
  design: TankDesign,
  kb: KbFacts,
  prefs: Preferences = METRIC,
  now: TankDesign = design,
): Issue[] {
  const context = contextFor(design, kb, prefs, now);
  const found = [...PAIR_RULES, ...TANK_RULES].flatMap((rule) => rule(context));
  return rank(found.map((i) => adviseOwner(context, i)));
}

/** Animals or plants to try. Counts are added to what is already there. */
export type Addition = Livestock | Planting;

export function withAdditions(design: TankDesign, additions: readonly Addition[]): TankDesign {
  const livestock = design.livestock.map((l) => ({ ...l }));
  const plants = design.plants.map((p) => ({ ...p }));
  for (const add of additions) {
    if ("speciesId" in add) {
      const old = livestock.find((l) => l.speciesId === add.speciesId);
      if (old) old.count += add.count;
      else livestock.push({ ...add });
    } else {
      const old = plants.find((p) => p.plantId === add.plantId);
      if (old) old.count += add.count;
      else plants.push({ ...add });
    }
  }
  return { ...design, livestock, plants };
}

/** The rule behind an issue, whatever animals it names. */
export const ruleOf = ({ id }: Pick<Issue, "id">): string => id.split(":", 1)[0];

/** Of the issues after a change, the new ones, the ones that got worse, and known ones that reach a new animal. */
export function newIssues(
  before: readonly Pick<Issue, "id" | "severity">[],
  after: readonly Issue[],
  addsAnimals: boolean,
): Issue[] {
  const known = new Map<string, Pick<Issue, "id" | "severity">[]>();
  for (const i of before) known.set(ruleOf(i), [...(known.get(ruleOf(i)) ?? []), i]);

  return after.filter((now) => {
    const old = known.get(ruleOf(now));
    if (!old) return true;
    // Every extra animal pushes an overfull tank further, even when the band stays the same.
    if (now.topic === "bioload") return addsAnimals;
    const parts = ({ id }: Pick<Issue, "id">): string[] => id.split(":").slice(1);
    const met = new Set(
      old.filter((o) => SEVERITY_ORDER[o.severity] <= SEVERITY_ORDER[now.severity]).flatMap(parts),
    );
    const reaches = parts(now);
    if (!reaches.length)
      return !old.some((o) => SEVERITY_ORDER[o.severity] <= SEVERITY_ORDER[now.severity]);
    return reaches.some((id) => !met.has(id));
  });
}

/** Only what the additions would change. */
export const checkAddition = (
  design: TankDesign,
  kb: KbFacts,
  additions: readonly Addition[],
  prefs: Preferences = METRIC,
): Issue[] =>
  newIssues(
    checkTank(design, kb, prefs),
    checkTank(withAdditions(design, additions), kb, prefs, design),
    additions.some((a) => "speciesId" in a && a.count > 0),
  );

/** How two species get on, leaving out anything that depends on numbers. Pass the same species twice to test its own kind. */
export function pairIssues(
  a: Species,
  b: Species,
  design: TankDesign,
  prefs: Preferences = METRIC,
): Issue[] {
  const same = a.id === b.id;
  const pair: TankDesign = {
    ...design,
    livestock: same
      ? [{ speciesId: a.id, count: Math.max(2, a.minGroup) }]
      : [a, b].map((s) => ({ speciesId: s.id, count: s.minGroup })),
    plants: [],
  };
  const kb: KbFacts = {
    speciesById: new Map([
      [a.id, a],
      [b.id, b],
    ]),
    plantsById: new Map(),
    materialsById: new Map(),
    parametersById: new Map(),
  };
  const context = contextFor(pair, kb, prefs);
  return rank((same ? [conspecific] : PAIR_RULES).flatMap((rule) => rule(context)));
}

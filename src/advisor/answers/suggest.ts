import { advisorCopy as say } from "../../copy/advisor";
import type { Species } from "../../data/schema";
import { COMFORT_PERCENT, FULL_PERCENT } from "../../domain/additions";
import { goesWith, isRiftTank, pairIssues, ruleOf } from "../../domain/compatibility";
import { countName, listNames, lowerName, pluralName, sentence } from "../../domain/names";
import { tankFit } from "../../domain/stocking";
import { fmtLength, fmtMoney } from "../../domain/units";
import {
  citeArticles,
  citeSpecies,
  countIn,
  onTank,
  opening,
  openRecord,
  reason,
} from "../context";
import type { Context, Draft } from "../context";
import { lexiconFor } from "../lexicon";
import { membersOf } from "../mentions";
import { resolveAnimal, suitability, suitsWater, tryAdding, withinReach } from "../trial";
import type { AdvisorAction } from "../types";
import type { Wishes } from "../wishes";
import { holdReasons, notToday, planChange, waterFirst } from "./shared";

export interface Pick {
  species: Species;
  count: number;
  /** Stocking level with them, percent. */
  percent: number;
  /** It jumps, and this tank is open. */
  needsLid?: boolean;
}

/** Animals nobody should be steered towards without asking for them by name. */
const NEVER: ReadonlySet<Species["flags"][number]> = new Set<Species["flags"][number]>([
  "not-recommended",
  "brackish",
  "species-only",
  "venomous",
  "electric",
  "invasive-regulated",
  "semi-aquatic",
  "hybrid",
]);
const ORDINARY_KINDS: ReadonlySet<Species["kind"]> = new Set<Species["kind"]>([
  "fish",
  "shrimp",
  "snail",
]);

const channels = (hex: string): number[] =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);

/** Strong enough a colour to be called colourful. */
const isVivid = (hex: string): boolean => {
  const rgb = channels(hex);
  return Math.max(...rgb) - Math.min(...rgb) > 0.45 && colourOf(hex) !== "brown";
};

/** Colour words for a hex colour, from its hue, or from its lightness when it has little colour. */
function colourOf(hex: string): string {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const chroma = max - min;
  if (chroma < 0.18) return light < 0.25 ? "black" : light > 0.65 ? "white" : "grey";
  const hue =
    60 *
    (max === r
      ? ((g - b) / chroma + 6) % 6
      : max === g
        ? (b - r) / chroma + 2
        : (r - g) / chroma + 4);
  if (hue < 18 || hue >= 340) return "red";
  if (hue < 42) return light < 0.35 ? "brown" : "orange";
  if (hue < 70) return "yellow";
  if (hue < 165) return "green";
  return hue < 260 ? "blue" : "purple";
}

const eatsAlgae = (s: Species): boolean =>
  s.foods.some((f) => /algae|biofilm|aufwuchs/i.test(f)) &&
  (s.group === "algae-eater" || s.kind !== "fish" || s.diet === "herbivore" || s.group === "pleco");

/** Whether an animal is what somebody asked for. */
function meets(s: Species, w: Wishes): boolean {
  if (w.kind && s.kind !== w.kind) return false;
  if (w.level && !s.levels.includes(w.level)) return false;
  if (w.level && s.levels.length > 2) return false;
  if (w.lively === true && s.activity < 4) return false;
  if (w.lively === false && (s.activity > 3 || s.temperament !== "peaceful")) return false;
  if (w.algae && !eatsAlgae(s)) return false;
  if (w.snails && !s.flags.includes("snail-eater")) return false;
  if (w.breeds && s.breeding !== "easy") return false;
  if (w.easy && s.difficulty !== "easy") return false;
  if (w.size === "small" && s.sizeCm > 5) return false;
  if (w.size === "large" && s.sizeCm < 9) return false;
  if (w.schooling && s.minGroup < 6) return false;
  if (w.shrimpSafe && s.shrimpSafe !== "yes") return false;
  if (w.centrepiece && (s.kind !== "fish" || s.minGroup > 3 || s.sizeCm < 5)) return false;
  if (w.colour) {
    const colours = [colourOf(s.look.primary), colourOf(s.look.secondary)];
    if (w.colour === "any") return isVivid(s.look.primary);
    const strain = new RegExp(`\\b${w.colour}\\b(?!.*\\b(eye|eyed|fin|tail)\\b)`, "i");
    if (!colours.includes(w.colour) && !s.varieties.some((v) => strain.test(v))) return false;
  }
  return true;
}

interface PickOptions {
  limit?: number;
  /** Choose from these only, for "which tetras". */
  from?: readonly Species[];
  /** Leave these out, for example the animal that did not fit. */
  without?: ReadonlySet<string>;
  /** Something with a similar place in the tank as this one. */
  like?: Species;
  /** Consider animals that need a lid this tank does not have. */
  withLid?: boolean;
}

/** Trying every combination would be slow, and the ranking puts good candidates early. */
const TRIES = 60;

/** The best animals to add now: they fit the tank, the water, each other and the wishes. */
export function pickAnimals(c: Context, wishes: Wishes, options: PickOptions = {}): Pick[] {
  const { limit = 4, from = c.kb.species, without, like, withLid = false } = options;
  const { pests } = lexiconFor(c.kb);
  const quiet = new Set(["bottom", "mid", "top"]);
  for (const { species } of c.kept) for (const level of species.levels) quiet.delete(level);
  const residents = c.kept.map((row) => row.species);
  const rift = isRiftTank(residents);
  const keptGroups = new Set(residents.map((s) => s.group));

  const rank = (s: Species): number => {
    let score = suitability(c, s);
    if (s.levels.some((level) => quiet.has(level))) score += 1.2;
    if (!rift && keptGroups.has(s.group)) score -= 1.2;
    if (wishes.cheap) score -= Math.log2((s.priceUsd[0] + s.priceUsd[1]) / 2 + 1);
    if (wishes.level && s.levels.length === 1) score += 0.8;
    if (wishes.centrepiece && s.minGroup === 1) score += 1;
    if (wishes.colour === "any" && s.look.pattern !== "plain") score += 0.4;
    if (like) {
      if (s.group === like.group) score += 2.5;
      if (s.levels.some((level) => like.levels.includes(level))) score += 1;
      score -= Math.abs(Math.log2(s.minGroup / like.minGroup)) * 0.6;
    }
    return score;
  };

  const ranked = from
    .filter((s) => {
      const fit = tankFit(c.design, s);
      return (
        fit.volumeOk &&
        fit.lengthOk &&
        (wishes.kind === s.kind || ORDINARY_KINDS.has(s.kind)) &&
        !s.flags.some((flag) => NEVER.has(flag)) &&
        // Pest snails are worth naming only to somebody who asks for a snail.
        (!pests.has(s.id) || from !== c.kb.species) &&
        !without?.has(s.id) &&
        goesWith(residents, s) &&
        countIn(c, s.id) === 0 &&
        withinReach(c, s.difficulty) &&
        suitsWater(c, s) &&
        meets(s, wishes)
      );
    })
    .map((s) => ({ s, score: rank(s) }))
    .sort((a, b) => b.score - a.score || a.s.id.localeCompare(b.s.id))
    .slice(0, TRIES);

  // People read "consider A, B and C" as a list to buy, so the ones on it have to get along.
  const suitsPicks = (s: Species): boolean =>
    picks.every(({ species }) =>
      pairIssues(species, s, c.design, c.prefs).every((i) => i.severity === "note"),
    );
  const picks: Pick[] = [];
  const groups = new Set<string>();
  const wantsVariety = from === c.kb.species && !like && !rift;
  for (const { s } of ranked) {
    if (picks.length >= limit) break;
    if (wantsVariety && groups.has(s.group)) continue;
    const count = s.kind === "shrimp" ? Math.max(10, s.minGroup) : s.minGroup;
    if (s.priceUsd[1] * count > (wishes.maxUsd ?? Infinity)) continue;
    const trial = tryAdding(c, [{ speciesId: s.id, count }]);
    if (trial.percent > Math.max(COMFORT_PERCENT + 5, c.stock.percent)) continue;
    const problems = trial.issues.filter((i) => i.severity !== "note");
    const needsLid = problems.some((i) => ruleOf(i) === "jumpers");
    if (problems.length > (withLid && needsLid ? 1 : 0)) continue;
    if (!like && !suitsPicks(s)) continue;
    picks.push({ species: s, count, percent: trial.percent, ...(needsLid ? { needsLid } : {}) });
    groups.add(s.group);
  }
  // Better an animal that needs a lid than none.
  return picks.length || withLid ? picks : pickAnimals(c, wishes, { ...options, withLid: true });
}

export const addPick = ({ species, count }: Pick, instead = false): AdvisorAction => ({
  type: "add-species",
  speciesId: species.id,
  count,
  label: (instead ? say.actions.addInstead : say.actions.add)(countName(species, count)),
});

export const priceOf = (s: Species, count: number): string => {
  const [low, high] = s.priceUsd.map((usd) => fmtMoney(usd * count));
  return low === high ? low : `${low} to ${high}`;
};

function placeOf({ levels }: Species): string {
  const t = say.suggest.traits;
  if (levels.length === 1) return t.level[levels[0]];
  if (levels.length > 2 || !levels.includes("mid")) return t.everywhere;
  return levels.includes("top") ? t.upperHalf : t.lowerHalf;
}

function describe(c: Context, { species: s, count, percent }: Pick): string {
  const t = say.suggest.traits;
  const traits = [
    t.size(fmtLength(s.sizeCm, c.prefs)),
    placeOf(s),
    s.activity >= 4 ? t.lively : s.activity <= 2 ? t.calm : null,
    eatsAlgae(s) ? t.algae : null,
    s.flags.includes("snail-eater") ? t.snails : null,
    lexiconFor(c.kb).pests.has(s.id) ? t.prolific : null,
    s.shrimpSafe === "yes" && c.kept.some((k) => k.species.kind === "shrimp") && s.kind === "fish"
      ? t.shrimpSafe
      : null,
  ].filter((x) => x !== null);
  return say.suggest.pick({
    what: countName(s, count),
    traits: listNames(traits, 6),
    price: priceOf(s, count),
    percent: Math.round(percent),
  });
}

/** Groups in the tank that are too small, and how many it takes to complete them. */
function completions(c: Context): Pick[] {
  return c.kept.flatMap(({ species, count }) => {
    const missing = species.minGroup - count;
    if (missing <= 0) return [];
    const trial = tryAdding(c, [{ speciesId: species.id, count: missing }]);
    if (trial.percent > FULL_PERCENT || trial.issues.some((i) => i.severity !== "note")) return [];
    return [{ species, count: missing, percent: trial.percent }];
  });
}

/** Animals that match the wishes but not the tank, with the first thing that stands in the way. */
function nearMisses(c: Context, wishes: Wishes, from: readonly Species[]): Species[] {
  return from
    .filter((s) => meets(s, wishes) && !s.flags.includes("not-recommended") && !countIn(c, s.id))
    .map((s) => ({ s, score: suitability(c, s) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ s }) => s);
}

/** "What should I add next?", "which bottom dwellers", "tank mates for bettas". */
/** "Which one is easiest", after a few names. */
const WHICH_OF =
  /\b(which|whats?|what)( (one|ones|of (them|those|these)|is|are|would be|the))* ?\b(easiest|hardiest|best|simplest|cheapest|smallest|toughest)\b/;

/** The animals that the last answer had a button for. */
const lastOffered = ({ previous, kb }: Context): Species[] =>
  (previous?.actions ?? []).flatMap((a) =>
    a.type === "add-species" ? (kb.speciesById.get(a.speciesId) ?? []) : [],
  );

/** "Which one is easiest": the best of the animals that the last answer named. */
function bestOf(c: Context, offered: readonly Species[]): Draft {
  const s = say.suggest.best;
  const way = /\bcheapest\b/.test(c.q.text)
    ? "cheapest"
    : /\bsmallest\b/.test(c.q.text)
      ? "smallest"
      : "easiest";
  const cost = (x: Species): number => x.priceUsd[0] * x.minGroup;
  const worth: Record<typeof way, (x: Species) => number> = {
    cheapest: cost,
    smallest: (x) => x.sizeCm,
    easiest: (x) =>
      LEVELS.indexOf(x.difficulty) * 10 + x.flags.filter((f) => ASKS_CARE.has(f)).length,
  };
  const [first, ...others] = [...offered].sort((a, b) => worth[way](a) - worth[way](b));
  const names = pluralName(first.name);
  return {
    verdict: "info",
    headline: s[way](names),
    reasons: [
      reason(opening(first.care, 240)),
      reason(first.groupNote),
      ...others
        .slice(0, 2)
        .map((x) => reason(`${sentence(pluralName(x.name))}: ${opening(x.care, 160)}`)),
    ],
    actions: [openRecord("species", first)],
    followUps: [
      say.ask.add(countName(first, first.minGroup)),
      say.ask.feed(names),
      say.ask.whatPlants,
    ],
    sources: citeSpecies(...offered.slice(0, 3)),
    about: { animals: [{ id: first.id, count: null }] },
  };
}

/** Among fish of the same level, these ask for more attention than the others. */
const ASKS_CARE: ReadonlySet<Species["flags"][number]> = new Set<Species["flags"][number]>([
  "medication-sensitive",
  "needs-cover",
  "conspecific-aggression",
  "fin-nipper",
  "wild-caught",
  "blackwater",
  "slow-eater",
  "high-oxygen",
]);
const LEVELS: readonly Species["difficulty"][] = ["easy", "moderate", "advanced"];

export function answerSuggest(c: Context): Draft {
  const { q, design } = c;
  const named = lastOffered(c);
  if (named.length > 1 && WHICH_OF.test(q.typed ?? q.text)) return bestOf(c, named);
  const [subject] = q.animals;
  // "Tank mates for bettas" and "I have a betta, what else" are about the bettas. "Which tetras" is about choosing one.
  const isMate =
    subject !== undefined &&
    (q.settled.length === q.animals.length ||
      /\b(mates?|company|what (else|other|fish) can i|what can i)\b/.test(q.text) ||
      q.tokens
        .slice(Math.max(0, subject.start - 4), subject.start)
        .some((t) => /^(with|for)$/.test(t)));
  const mates = (isMate ? q.animals : []).map((a) => {
    const { species, count } = resolveAnimal(c, a);
    return { species, row: { speciesId: species.id, count } };
  });
  const missing = mates.filter((m) => countIn(c, m.species.id) === 0).map((m) => m.row);
  const base = missing.length
    ? onTank(c, { ...design, livestock: [...design.livestock, ...missing] })
    : c;

  if (c.stock.percent > FULL_PERCENT)
    return {
      verdict: "no",
      headline: say.suggest.full,
      reasons: [reason(say.suggest.fullDetail(Math.round(c.stock.percent)), "warn")],
      actions: [{ type: "open-page", page: "stock", label: say.actions.openStock }],
      followUps: [say.ask.whatPlants, say.ask.status, say.ask.waterChange],
      sources: citeArticles(c.kb, "stocking-order"),
    };

  // Company does not help an animal that the tank itself harms.
  const { issues } = tryAdding(
    onTank(c, { ...design, livestock: [] }),
    mates.map((m) => m.row),
  );
  const harm = issues.find(
    (issue) => issue.severity === "stop" || (issue.severity === "warn" && issue.topic === "space"),
  );
  const fights = issues.find((issue) => issue.topic === "aggression");
  if (harm) {
    const species = mates.map((m) => m.species);
    return {
      verdict: "no",
      headline: `${harm.title}.`,
      reasons: [
        reason(harm.detail, harm.severity),
        ...species.map((s) => reason(opening(s.compatibility))),
      ],
      actions: species.slice(0, 2).map((s) => openRecord("species", s)),
      sources: citeSpecies(...species),
      followUps: [
        ...species.slice(0, 1).map((s) => say.ask.care(pluralName(s.name))),
        say.ask.whatNext,
      ],
    };
  }

  // "Fish for my shrimp tank": the shrimp say whose tank it is, and the fish must leave them alone.
  const onlyShrimp = c.kept.length > 0 && c.kept.every((k) => k.species.kind === "shrimp");
  const withShrimp = isMate ? mates.some((m) => m.species.kind === "shrimp") : onlyShrimp;
  const kind = /\bfish\b/.test(q.text) ? "fish" : undefined;
  const wishes: Wishes = isMate ? { ...q.wishes, kind: withShrimp ? kind : undefined } : q.wishes;
  const from = subject && !isMate ? membersOf(c.kb, subject.text) : undefined;
  // "Any others?" leaves out what the last answer offered.
  const offered = new Set(
    q.follows ? [...q.follows.animals.map((a) => a.id), ...named.map((x) => x.id)] : [],
  );
  let picks = withShrimp
    ? pickAnimals(base, { ...wishes, shrimpSafe: true }, { without: offered })
    : [];
  if (!picks.length) picks = pickAnimals(base, wishes, { from, without: offered });
  // "A small one then" when the last answer already named the smallest: say that one again.
  if (!picks.length && from && offered.size)
    picks = pickAnimals(base, { ...wishes, size: undefined }, { from });
  // A tank that suits nobody because of a pair of fish already in it still gets ideas for the company asked about.
  const apart = !picks.length && isMate;
  if (apart)
    picks = pickAnimals(onTank(c, { ...design, livestock: mates.map((m) => m.row) }), wishes);

  const fitting = c.kept.map((k) => k.species).filter((s) => meets(s, wishes));
  const { kind: _, ...traits } = wishes;
  if (!picks.length && !isMate && !from && fitting.length && Object.values(traits).some(Boolean))
    return {
      verdict: "info",
      headline: say.suggest.have(listNames(fitting.map((s) => pluralName(s.name)))),
      reasons: [
        reason(say.suggest.haveDetail),
        ...fitting.slice(0, 2).map((s) => reason(opening(s.care))),
      ],
      actions: fitting.slice(0, 2).map((s) => openRecord("species", s)),
      sources: citeSpecies(...fitting),
      followUps: [say.ask.whatNext, say.ask.whatPlants, say.ask.status],
    };

  if (!picks.length) {
    const near = nearMisses(base, wishes, from ?? c.kb.species);
    const worst = near.flatMap((s) =>
      tryAdding(base, [{ speciesId: s.id, count: s.minGroup }]).issues.slice(0, 1),
    );
    // An axolotl or a puffer lives alone, whatever the tank is like.
    const alone = isMate && worst.find((issue) => issue.id.startsWith("species-only"));
    return {
      verdict: "no",
      headline: alone ? `${alone.title}.` : say.suggest.none,
      reasons: [
        c.stock.percent > COMFORT_PERCENT
          ? reason(say.animals.roomTight(Math.round(c.stock.percent)), "warn")
          : null,
        withShrimp ? reason(say.suggest.withShrimp, "note") : null,
        ...worst.map((issue) =>
          alone ? reason(issue.detail, issue.severity) : reason(`${issue.title}.`, issue.severity),
        ),
        alone ? null : reason(say.suggest.noneDetail),
      ],
      actions: near.slice(0, 2).map((s) => openRecord("species", s)),
      sources: citeSpecies(...near),
      followUps: [say.ask.whatNext, say.ask.whatPlants, say.ask.status],
    };
  }

  const names = listNames(picks.slice(0, 3).map((p) => countName(p.species, p.count)));
  const headline = isMate
    ? say.suggest.matesHeadline(listNames(mates.map((m) => pluralName(m.species.name))), names)
    : picks.length === 1
      ? say.suggest.headlineOne(names)
      : say.suggest.headline(names);
  const plain = !subject && !Object.values(q.wishes).some((w) => w !== undefined && w !== "fish");
  const [short] = plain ? completions(c) : [];
  const urgent = waterFirst(c);
  const hold = notToday(c);
  return {
    verdict: hold ? "maybe" : "info",
    headline: hold ? say.animals.yesWait(hold.problem) : headline,
    reasons: [
      apart && c.kept.length ? reason(say.suggest.apart, "warn") : null,
      fights ? reason(`${fights.title}.`, fights.severity) : null,
      ...holdReasons(c, hold),
      hold ? reason(say.suggest.onceSafe) : null,
      withShrimp && picks.some((p) => p.species.kind === "fish")
        ? reason(say.suggest.withShrimp, "note")
        : null,
      short
        ? reason(
            say.suggest.complete(
              `${short.count} more ${nameOf(short.species, short.count)}`,
              short.species.minGroup,
            ),
          )
        : null,
      picks.some((p) => p.needsLid) ? reason(say.suggest.lid, "warn") : null,
      ...picks.map((p) => reason(describe(c, p))),
      plain ? reason(say.suggest.lookFor) : null,
    ],
    actions: urgent
      ? [planChange(c, urgent.percent)]
      : apart && c.kept.length
        ? picks.slice(0, 3).map((p) => openRecord("species", p.species))
        : [
            picks.some((p) => p.needsLid)
              ? { type: "set-lid", lid: true, label: say.actions.lid }
              : null,
            ...(short ? [addPick(short)] : []),
            ...picks.slice(0, 3).map((p) => addPick(p)),
          ],
    followUps: [
      say.ask.add(countName(picks[0].species, picks[0].count)),
      ...(picks[1] ? [say.ask.care(pluralName(picks[1].species.name))] : []),
      say.ask.whatPlants,
    ],
    sources: [
      ...citeSpecies(...picks.map((p) => p.species)),
      ...citeArticles(c.kb, "community-tank-plans"),
    ],
    about: {
      animals: picks.slice(0, 1).map((p) => ({ id: p.species.id, count: p.count })),
    },
  };
}

/** Up to two animals to offer in place of one that does not work. */
export const insteadOf = (c: Context, species: Species, without: readonly string[] = []): Pick[] =>
  pickAnimals(
    c,
    { kind: species.kind === "shrimp" || species.kind === "snail" ? species.kind : "fish" },
    { limit: 2, like: species, without: new Set([species.id, ...without]) },
  );

export const nameOf = (s: Species, count: number): string =>
  count === 1 ? lowerName(s.name) : pluralName(s.name);

import { advisorCopy as say } from "../../copy/advisor";
import { terms } from "../../data/names";
import type { Article, Equipment, KbKind } from "../../data/schema";
import { freshSoil } from "../../domain/chemistry";
import { checkTank, ruleOf, SHRIMP_HUNTED } from "../../domain/compatibility";
import { grossLitres } from "../../domain/geometry";
import { listNames, lowerName, sentence } from "../../domain/names";
import type { Issue } from "../../domain/types";
import { fmtRange } from "../../domain/units";
import type { Basic } from "../basics";
import {
  citeArticles,
  citeProblems,
  citeSpecies,
  leadWith,
  opening,
  openRecord,
  point,
  pointsIn,
  reason,
  sourceOf,
  tidy,
} from "../context";
import type { Context, Draft } from "../context";
import { equipmentOf } from "../lexicon";
import type { Gear } from "../lexicon";
import { findPassages, SAME_QUESTION } from "../retrieve";
import { gearName } from "./equipment";
import { planChange, toxinsKnown, waterFirst } from "./shared";
import { answerWalstad } from "./walstad";
import { ownValue } from "./water";

/** At this score an article answers the question, if it lists that question or has a sentence that covers it. */
const COVERED = 0.42;
/** At this score it is at least about the subject and may help. Below it, the words only happen to occur. */
const NEAR = 0.5;
/** The same for an article that the answer before was taken from, or that has a sentence on it. */
const NEAR_AT_HAND = 0.27;

/** A library sentence with more words than this reads better below a headline than as one. */
const LONGEST_HEADLINE = 20;

/** Rules of the tank check that end with one animal inside another. */
const HUNTS: ReadonlySet<string> = new Set([
  "predation",
  "shrimp-eaten",
  "crustaceans-eaten",
  "snails-eaten",
]);

/** The pair in this tank that ends with one inside the other, the surest first. */
function hunterIn(c: Context): Issue | undefined {
  const asked = new Set(c.q.animals.map((a) => a.item.id));
  const isAsked = (i: Issue): number => Number(i.speciesIds.some((id) => asked.has(id)));
  const risk = c.q.meaning === "hunter" ? [SHRIMP_HUNTED, "shrimp-risk"] : [];
  return checkTank(c.design, c.kb, c.prefs)
    .filter((i) => [...HUNTS, ...risk].includes(ruleOf(i)))
    .toSorted((a, b) => isAsked(b) - isAsked(a))
    .at(0);
}

/** A written first sentence, and below it what the library says about the subject. */
function answerBasic(c: Context, basic: Omit<Basic, "asks">): Draft {
  const guide = fromGuide(c, basic);
  const hunter = basic.hunted && hunterIn(c);
  // "Where did my neons go", in a tank with an oscar.
  const asked = c.q.animals.map((a) => a.item.id);
  const isLikely =
    hunter && (c.q.meaning === "hunter" || hunter.speciesIds.some((id) => asked.includes(id)));
  const draft = hunter
    ? {
        ...guide,
        ...(isLikely && {
          headline: (c.q.meaning === "hunter" ? say.health.suspect : say.health.eaten)(
            hunter.title,
          ),
        }),
        reasons: [
          isLikely
            ? reason(hunter.detail)
            : { text: `${hunter.title}.`, severity: "warn" as const },
          ...(guide.reasons ?? []),
        ],
      }
    : guide;
  // Ammonia or nitrite in the last test may be what hurt the animal, and it harms the others.
  const water = basic.today && waterFirst(c);
  if (!water) return draft;
  const [now, next] = [reason(water.first, "warn"), water.then ? reason(water.then) : null];
  const known = reason(say.health.known(toxinsKnown(c)), "warn");
  return {
    ...draft,
    ...(draft.steps?.length
      ? { steps: [now, next, ...draft.steps], reasons: [known, ...(draft.reasons ?? [])] }
      : { reasons: [known, now, next, ...(draft.reasons ?? [])] }),
    actions: [planChange(c, water.percent), ...(draft.actions ?? [])],
  };
}

function fromGuide(
  c: Context,
  { verdict = "info", headline, from, urgent, soon, listed }: Omit<Basic, "asks">,
): Draft {
  const { q, kb } = c;
  const severity = urgent ? "stop" : soon ? "warn" : undefined;
  if ("problem" in from) {
    const problem = kb.problemsById.get(from.problem);
    if (!problem) return unknown(c);
    const { part } = from;
    return {
      verdict,
      severity,
      headline,
      steps: part === "firstSteps" ? problem.firstSteps.map((text) => point(text)) : [],
      reasons:
        part === "treatment"
          ? pointsIn(problem.treatment)
          : part === "signs"
            ? [reason(say.health.looksOf(lowerName(problem.name), listNames(problem.signs, 4)))]
            : [
                ...problem.cautions.map((text) => point(text)),
                ...(part ? [] : pointsIn(problem.prevention)),
              ],
      actions: [openRecord("problems", problem)],
      sources: citeProblems(kb, problem.id),
      followUps: [say.ask.tasks, say.ask.waterChange, say.ask.status],
    };
  }
  if ("species" in from) {
    const species = kb.speciesById.get(from.species);
    if (!species) return unknown(c);
    return {
      verdict,
      severity,
      headline,
      reasons: pointsIn(species[from.part]),
      actions: [openRecord("species", species)],
      sources: citeSpecies(species),
      followUps: [say.ask.status, say.ask.tasks, say.ask.waterChange],
    };
  }
  const [found] = findPassages(kb, q.text, {
    articles: [from.article],
    section: from.section,
    points: 5,
  });
  if (!found) return unknown(c);
  const { article } = found;
  const body = article.sections.find((x) => x.heading === from.section)?.body ?? "";
  const items = urgent || listed ? /^(?:-|\d+\.) (.+)$/gm : /^\d+\. (.+)$/gm;
  const steps = [...body.matchAll(items)].map(([, text]) => point(text));
  return {
    verdict,
    severity,
    headline,
    steps,
    reasons: steps.length
      ? pointsIn(body.replace(items, ""))
      : onSubject(found.points, `${q.text} ${headline}`).map((text) => point(text)),
    actions: [openRecord("articles", article)],
    sources: citeArticles(kb, article.id),
    followUps: nextQuestions(c, article, from.section),
  };
}

const EVERYWHERE = new Set([
  "back",
  "fish",
  "tank",
  "water",
  "aquarium",
  "animal",
  "use",
  "keep",
  "day",
  "week",
]);

/** The points of a section that share words with the question or its answer. A section can be about more than that. */
function onSubject(points: readonly string[], subject: string): readonly string[] {
  const words = new Set(terms(subject).filter((word) => !EVERYWHERE.has(word)));
  const shared = points.map((text) => new Set(terms(text).filter((word) => words.has(word))).size);
  // One point often says the first sentence again, so a second one always stays beside it.
  const [most = 0, second = 0] = [...shared].sort((x, y) => y - x);
  const enough = Math.max(1, Math.min(second, most / 3));
  const near = points.filter((_, i) => shared[i] >= enough);
  return near.length ? near : points.slice(0, 3);
}

/** Questions that a guide and its neighbours answer, without the one that was asked. */
const nextQuestions = ({ q, kb }: Context, article: Article, heading: string): string[] =>
  [
    ...article.questions.filter((x) => !same(x, q.raw) && !same(x, heading)).slice(0, 2),
    ...article.related
      .flatMap((id) => kb.articlesById.get(id) ?? [])
      .slice(0, 2)
      .flatMap((a) => a.questions.slice(0, 1)),
  ].map(asQuestion);

/** Answers from the library's own text when no calculation applies. */
export function answerGeneral(c: Context): Draft {
  const { q, kb } = c;
  const s = say.general;
  if (q.walstad && q.walstad !== "changes") return answerWalstad(c, q.walstad);
  if (
    freshSoil(c.design, c.now) &&
    (q.meaning === "cycle-ammonia" ||
      q.meaning === "cycle-done" ||
      q.basic?.headline === say.basics.moreAmmonia)
  )
    return answerWalstad(c, "cycle");
  if (q.basic) return answerBasic(c, q.basic);
  if (BUYING.test(q.text)) {
    const gear = answerGear(c);
    if (gear) return gear;
  }
  // The fallback offers guides by their title.
  const titled = kb.articles.find((a) => same(a.title, q.raw));
  const cited =
    q.follows && !titled
      ? (c.previous?.sources ?? []).filter((x) => x.kind === "articles").map((x) => x.id)
      : [];
  const near = cited.length
    ? findPassages(kb, q.text, { limit: 2, points: 6, articles: cited })
    : [];
  const [best, second] =
    near[0]?.score >= NEAR_AT_HAND
      ? near
      : findPassages(kb, q.text, { limit: 2, points: 6, articles: titled && [titled.id] });
  // A record named outright beats an article that only comes close.
  if (!titled && (!best || best.score < COVERED)) {
    const gear = answerGear(c);
    if (gear) return gear;
    if (q.terms.length) return answerDefine(c);
  }
  const enough = best?.direct || near.includes(best) ? NEAR_AT_HAND : NEAR;
  if (!best || (!titled && best.score < enough)) return unknown(c);

  const { article, heading, points, score } = best;
  const sure =
    titled !== undefined ||
    (score >= COVERED && (best.direct || best.asked >= SAME_QUESTION || near.includes(best)));
  const direct = best.direct && !titled;
  // A summary of several sentences states the main facts. A short one only says what the article is about.
  const states =
    /[.!?]\s/.test(article.summary) && !/^(how|what|which|where|why)\b/i.test(article.summary);
  // Someone who is about to start gets the guide and the planner, not one of the guide's many points.
  const starting = article.id === "choosing-your-first-tank" && best.asked >= SAME_QUESTION;
  const lead = starting
    ? s.covered(article.title)
    : direct
      ? points[0]
      : states
        ? article.summary
        : s.covered(article.title);
  const led = leadWith(lead);
  const { headline, rest } =
    led.headline.split(" ").length > LONGEST_HEADLINE
      ? { headline: s.covered(article.title), rest: reason(lead) }
      : led;
  const others = second && second.score > score * 0.75 ? [second.article] : [];
  return {
    verdict: "info",
    headline: sure ? headline : s.near(article.title),
    reasons: [
      sure ? rest : null,
      ...(sure && direct && !starting ? points.slice(1) : points).map((text) => point(text)),
    ],
    facts: article.keyFacts.map(({ label, value }) => ({ label, value: tidy(value) })),
    actions: [
      starting ? { type: "open-page", page: "setup", label: say.actions.setUp } : null,
      openRecord("articles", article),
      ...others.map((a) => openRecord("articles", a)),
    ],
    sources: citeArticles(kb, article.id, ...others.map((a) => a.id)),
    followUps: nextQuestions(c, article, heading),
  };
}

/** Some articles list their questions the way people type them: "how deep should the sand be". */
const asQuestion = (text: string): string => sentence(text.replace(/[?\s]*$/, "?"));

const same = (a: string, b: string): boolean =>
  a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "");

const KINDS: readonly Exclude<KbKind, "parameters">[] = [
  "species",
  "plants",
  "materials",
  "equipment",
  "products",
  "problems",
  "articles",
];

const BUYING = /\b(which|best|recommend|buy|worth)\b/;

/** Kinds of equipment without an answer of their own. */
const OTHER_GEAR: readonly Gear[] = [
  "air",
  "lid",
  "chiller",
  "sterilizer",
  "test",
  "conditioner",
  "fertiliser",
  "food",
];

/** "Do I need an air stone?", "which test kit should I buy?" */
function answerGear(c: Context): Draft | null {
  const { q, design, kb, prefs } = c;
  const category = q.gear.find((g): g is Equipment["category"] & Gear => OTHER_GEAR.includes(g));
  if (!category) return null;
  const litres = grossLitres(design.tank);
  const hits = kb.search(q.text, ["equipment"], 20).map((hit) => hit.item.id);
  const place = (e: Equipment): number => {
    const at = hits.indexOf(e.id);
    return at < 0 ? hits.length : at;
  };
  const fits = ({ forTankL: [low, high] }: Equipment): boolean => litres >= low && litres <= high;
  const [pick] = equipmentOf(kb, category).sort(
    (a, b) => Number(fits(b)) - Number(fits(a)) || place(a) - place(b),
  );
  if (!pick) return null;
  const bestFor = say.general.bestFor(opening(pick.bestFor, 220));
  const { headline, rest } = leadWith(
    /\bworth\b/.test(q.text)
      ? bestFor
      : BUYING.test(q.text)
        ? say.filter.choose(gearName(pick.name))
        : pick.summary,
  );
  return {
    verdict: "info",
    headline,
    reasons: [
      rest,
      BUYING.test(q.text) ? reason(opening(pick.summary, 220)) : null,
      reason(bestFor),
      reason(opening(pick.sizing, 260)),
      reason(opening(pick.drawbacks, 220)),
      reason(say.filter.price(fmtRange("money", pick.priceUsd, prefs))),
    ],
    actions: [openRecord("equipment", pick)],
    sources: [sourceOf({ kind: "equipment", item: pick })],
    followUps: [say.ask.filter, say.ask.cost, say.ask.tasks],
  };
}

export function answerDefine(c: Context): Draft {
  const { q, kb } = c;
  const [term] = [...q.terms].sort((a, b) => b.term.length - a.term.length);
  if (!term) return answerGeneral(c);
  const [more] = findPassages(kb, q.text, { limit: 1, points: 2 });
  const useful = more && more.score > COVERED ? more : null;
  const related = term.related.flatMap((id) => kb.glossaryById.get(id) ?? []).slice(0, 3);
  const { headline, rest } = leadWith(term.definition);
  return {
    verdict: "info",
    headline,
    reasons: [
      rest,
      ownValue(c, term.id),
      ...(useful?.points ?? []).filter((text) => !/^Step \d/.test(text)).map((text) => point(text)),
    ],
    actions: [openRecord("glossary", term)],
    sources: [
      sourceOf({ kind: "glossary", item: term }),
      ...(useful ? citeArticles(kb, useful.article.id) : []),
    ],
    followUps: [...related.map((t) => say.ask.define(lowerName(t.term))), say.ask.status],
  };
}

/** Says that the library does not cover it, and offers what comes closest. */
function unknown(c: Context): Draft {
  const { q, kb } = c;
  const s = say.general;
  const wanted = new Set(terms(q.text).filter((word) => !EVERYWHERE.has(word)));
  const close = kb
    .search(q.text, KINDS, 3)
    .map(({ item }) => ("title" in item ? item.title : "name" in item ? item.name : ""))
    .filter((name) => terms(name).some((word) => wanted.has(word)));
  return {
    verdict: "info",
    headline: s.unknown,
    reasons: [
      q.unknown.length ? reason(say.common.notInLibrary(q.unknown.slice(0, 2).join(" "))) : null,
      reason(s.unknownHint),
    ],
    actions: [{ type: "open-page", page: "library", label: say.actions.openPlants }],
    followUps: [say.ask.whatNext, say.ask.status, say.ask.waterChange],
    choices: [...new Set(close.filter(Boolean))].map((name) => ({ label: name, question: name })),
  };
}

export function answerHelp(c: Context): Draft {
  const s = say.general;
  const worst = checkTank(c.design, c.kb, c.prefs).find((i) => i.severity !== "note");
  return {
    verdict: "info",
    headline: s.help,
    reasons: [
      ...s.helpWith.map((text) => reason(text)),
      worst ? reason(s.attention(worst.title), worst.severity) : null,
    ],
    followUps: [say.ask.whatNext, say.ask.waterChange, say.ask.material("marble")],
  };
}

export function answerMarine(c: Context): Draft {
  const s = say.general;
  const shock = c.kb.glossaryById.get("osmotic-shock");
  return {
    verdict: "no",
    headline: s.marine,
    reasons: [reason(s.marineWhy)],
    sources: [
      ...(shock ? [sourceOf({ kind: "glossary", item: shock })] : []),
      ...citeArticles(c.kb, "choosing-your-first-tank"),
    ],
    followUps: [say.ask.colourful, say.ask.whatNext, say.ask.whatPlants],
  };
}

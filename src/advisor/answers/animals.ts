import { advisorCopy as say } from "../../copy/advisor";
import type { Species } from "../../data/schema";
import { COMFORT_PERCENT, EASY_PERCENT, FULL_PERCENT, MOST_TRIED } from "../../domain/additions";
import type { Judgement } from "../../domain/additions";
import { whatIf } from "../../domain/chemistry";
import {
  checkTank,
  pairIssues,
  parameterWindow,
  ruleOf,
  SHRIMP_HUNTED,
} from "../../domain/compatibility";
import {
  countName,
  listNames,
  lowerName,
  pluralName,
  pluralWord,
  sentence,
} from "../../domain/names";
import { animalsPresent } from "../../domain/order";
import { stocking, tankFit } from "../../domain/stocking";
import type { Issue, Livestock, TankDesign } from "../../domain/types";
import { fmt, fmtLength, fmtRange, fmtTemp, fmtVolume } from "../../domain/units";
import { applyAction } from "../apply";
import {
  bareRange,
  citeArticles,
  citeSpecies,
  countIn,
  issueReason,
  onTank,
  opening,
  openRecord,
  point,
  reason,
} from "../context";
import type { Context, Draft } from "../context";
import { grazerLimit, mostFor, resolveAnimal, suitsWater, tryAdding } from "../trial";
import type { Resolved } from "../trial";
import type { AdvisorAction, Choice, Fact, Reason } from "../types";
import { holdReasons, notToday, planChange, waitingFor, waterFirst } from "./shared";
import { addPick, insteadOf, pickAnimals, priceOf } from "./suggest";
import { answerCycle } from "./water";

/** Lower case for the first word of a sentence that moves to the middle of another, unless it is a name. */
function midSentence(text: string): string {
  const [first, ...rest] = text.split(" ");
  return [lowerName(first), ...rest].join(" ");
}

export function speciesFacts(c: Context, s: Species, count?: number): Fact[] {
  const { prefs } = c;
  const f = say.facts;
  const levels = s.levels.map((level) => say.words.levels[level]);
  return [
    { label: f.size, value: fmtLength(s.sizeCm, prefs) },
    { label: f.group, value: f.atLeast(s.minGroup) },
    { label: f.temperature, value: fmtRange("temp", s.tempC, prefs) },
    { label: f.ph, value: bareRange(s.ph, c) },
    { label: f.gh, value: fmtRange("gh", s.gh, prefs) },
    {
      label: f.minTank,
      value: f.minTankValue(fmtVolume(s.minTankL, prefs), fmtLength(s.minTankLengthCm, prefs)),
    },
    {
      label: f.level,
      value: sentence(levels.length > 2 ? say.words.allLevels : levels.join(say.words.and)),
    },
    count && count > 1
      ? { label: f.priceOf(countName(s, count)), value: priceOf(s, count) }
      : { label: f.price, value: priceOf(s, 1) },
  ];
}

/** "6 cardinal tetras", or "6 more cardinal tetras" when the tank has some. */
const newcomers = (c: Context, species: Species, count: number): string =>
  countIn(c, species.id) > 0
    ? say.animals.more(count, count === 1 ? lowerName(species.name) : pluralName(species.name))
    : countName(species, count);

/** Issues as reasons. The one that is already the headline gives only its explanation. */
const explain = (issues: readonly Issue[], headline: string): Reason[] =>
  issues.map((issue) =>
    headline.includes(midSentence(issue.title)) || headline.includes(issue.title)
      ? reason(issue.detail, issue.severity)
      : issueReason(issue),
  );

/** Asks for harm: "will he eat them", "do they fight". */
const HARMS = /\b(eat|attack|fight|kill|nip|bother|bully|harass|chase|harm|hurt)\b/;

/** Changes to the tank that would remove a problem, each as a button. */
function fixesFor(
  c: Context,
  trial: Judgement,
): { action: AdvisorAction; words: string; rule: string }[] {
  const { design, prefs } = c;
  const fixes: { action: AdvisorAction; words: string; rule: string }[] = [];
  const rules = new Set(trial.issues.filter((i) => i.severity !== "note").map(ruleOf));
  if (rules.has("jumpers") && !design.tank.lid)
    fixes.push({
      rule: "jumpers",
      words: say.animals.fixLid,
      action: { type: "set-lid", lid: true, label: say.actions.lid },
    });
  const { tempC } = parameterWindow(trial.after, c.kb);
  const now = design.water.tempC;
  if (tempC?.overlaps && (now < tempC.low || now > tempC.high)) {
    const target = Math.min(Math.max(now, tempC.low), tempC.high);
    fixes.push({
      rule: now < tempC.low ? "temp-low" : "temp-high",
      words: say.animals.fixTemperature(fmtTemp(target, prefs)),
      action: {
        type: "set-temperature",
        tempC: target,
        label: say.actions.temperature(fmtTemp(target, prefs)),
      },
    });
  }
  return fixes;
}

const askAdd = (what: string): string => say.ask.add(what);

/** Other species a bare kind could have meant, each as a question of its own. */
const choicesFor = (r: Resolved, question: (s: Species) => string): Choice[] | undefined =>
  r.others.length
    ? r.others.map((s) => ({ label: sentence(pluralName(s.name)), question: question(s) }))
    : undefined;

const assumptions = (rows: readonly Resolved[]): Reason[] => [
  ...rows
    .filter((r) => r.named.generic && r.others.length > 0)
    .map((r) =>
      reason(say.common.assumedKind(pluralWord(r.named.text), pluralName(r.species.name))),
    ),
  ...(rows.some((r) => !r.counted)
    ? [
        reason(
          say.common.assumedCount(
            listNames(rows.filter((r) => !r.counted).map((r) => countName(r.species, r.count))),
          ),
        ),
      ]
    : []),
];

const waterReason = (c: Context, rows: readonly Species[]): Reason | null => {
  const { water } = c.design;
  if (!rows.every((s) => suitsWater(c, s))) return null;
  const values = say.animals.waterValues(
    fmtTemp(water.tempC, c.prefs),
    fmt("ph", water.ph, c.prefs),
    fmt("gh", water.gh, c.prefs),
  );
  return reason(say.animals.water(values, true));
};

/** A jump of this many percentage points is felt by the filter of a running tank. */
const BIG_STEP = 12;

/** What the extra waste does to a tank that is already running. */
function chemistryReasons(c: Context, trial: Judgement): Reason[] {
  if (c.design.status !== "running" || trial.percent - trial.before < BIG_STEP) return [];
  return whatIf(c.design, trial.after, c.kb)
    .lines.filter((line) => line.tone !== "good")
    .slice(0, 2)
    .map((line) => reason(line.text, line.tone === "good" ? undefined : line.tone));
}

interface AddOptions {
  /** Stocking level to compare with, when it is not that of the tank in the context. */
  before?: number;
}

/** "Can I add ...": the numbers for this tank with the animals in it. */
export const answerAdd = (c: Context): Draft =>
  isStillToCome(c) ? answerCycle(c) : judgeAddition(c).draft;

/** "Can I add the gourami now" in a tank that is starting up, about one that the plan already has for later. */
function isStillToCome(c: Context): boolean {
  const { q, design, kb } = c;
  if (design.status !== "cycling" || !q.animals.length || q.total) return false;
  if (/\b(more|another|extra|second)\b/.test(q.text)) return false;
  const present = animalsPresent(design, kb);
  return q.animals.every((named) => {
    const { species, counted } = resolveAnimal(c, named);
    return (
      !counted && countIn(c, species.id) > 0 && !present.some((l) => l.speciesId === species.id)
    );
  });
}

/** "When can I add neon tetras": a day while the filter grows in, but only for animals that suit the tank. */
export function answerWhen(c: Context): Draft {
  const wanted = c.q.animals
    .map((named) => resolveAnimal(c, named))
    .filter(({ species }) => !countIn(c, species.id))
    .map(({ species, count }) => ({ speciesId: species.id, count }));
  const suits = !wanted.length || tryAdding(c, wanted).verdict === "yes";
  return (c.design.status !== "running" && suits ? answerCycle : answerAdd)(c);
}

/** Several kinds that are all in the tank or its plan: what stands between them, then the one that fits worst. */
function judgeKept(
  c: Context,
  species: readonly Species[],
  alone: (species: Species) => Draft,
): { draft: Draft; problem: string | null } {
  const ids = new Set(species.map((x) => x.id));
  const [clash] = checkTank(c.design, c.kb, c.prefs).filter(
    (i) =>
      i.severity !== "note" && i.speciesIds.length > 1 && i.speciesIds.every((id) => ids.has(id)),
  );
  const drafts = species.map(alone);
  const worst =
    drafts.find((d) => d.verdict === "no") ?? drafts.find((d) => d.verdict === "maybe") ?? null;
  const own = listNames(species.map((x) => countName(x, countIn(c, x.id))));
  const planned = c.design.status === "planning" ? say.animals.planned : say.animals.already;
  const common = {
    sources: citeSpecies(...species),
    followUps: [say.ask.stocked, say.ask.whatNext],
    about: { animals: species.map((x) => ({ id: x.id, count: countIn(c, x.id) })) },
  };
  if (clash?.severity === "stop" || (clash && worst?.verdict !== "no"))
    return {
      draft: {
        ...common,
        verdict: clash.severity === "stop" ? "no" : "maybe",
        headline: (clash.severity === "stop" ? say.animals.no : say.animals.possible)(
          clash.severity === "stop" ? clash.title : midSentence(clash.title),
        ),
        reasons: [reason(clash.detail), clash.fix ? reason(clash.fix) : null],
      },
      problem: null,
    };
  return {
    draft: worst
      ? {
          ...worst,
          ...common,
          reasons: [...(worst.reasons ?? []), reason(say.animals.neighboursEach)],
        }
      : {
          ...common,
          verdict: "yes",
          headline: planned(own),
          reasons: [waterReason(c, species), reason(say.animals.neighboursEach)],
        },
    problem: null,
  };
}

/**
 * `problem` is the one thing that rules the animals out, as a sentence without its full stop, and `caution` the first that
 * only takes care.
 */
function judgeAddition(
  c: Context,
  options: AddOptions = {},
): { draft: Draft; problem: string | null; caution?: string } {
  const { q, design } = c;
  const resolved = q.animals.map((named) => resolveAnimal(c, named));
  const rows = resolved.map((r) => {
    const has = countIn(c, r.species.id);
    // "Can I keep 24 tetras" with 18 in the tank asks about 6 more, and "can I keep tetras" about those 18.
    if (!q.total || !has) return r;
    return { ...r, count: r.counted ? r.count - has : 0 };
  });
  const single = rows.length === 1 ? rows[0] : null;
  const species = rows.map((r) => r.species);

  if (single && q.total && resolved[0].counted && resolved[0].count < single.species.minGroup) {
    const { species: alone } = single;
    // A tank that is wrong for the whole group says so first.
    const group = [{ speciesId: alone.id, count: alone.minGroup }];
    if (tryAdding(c, group).verdict === "no")
      return judgeAddition(
        { ...c, q: { ...q, animals: [{ ...q.animals[0], count: alone.minGroup }] } },
        options,
      );
    const draft: Draft = {
      verdict: "no",
      headline: say.animals.least(countName(alone, alone.minGroup)),
      reasons: [reason(alone.groupNote), reason(opening(alone.compatibility))],
      actions: [openRecord("species", alone)],
      facts: speciesFacts(c, alone),
      followUps: [
        say.ask.howMany(pluralName(alone.name)),
        say.ask.mates(pluralName(alone.name)),
        say.ask.whatNext,
      ],
      sources: [...citeSpecies(alone), ...citeArticles(c.kb, "schooling-and-group-size")],
      about: { animals: [{ id: alone.id, count: alone.minGroup }] },
    };
    return { draft, problem: null };
  }

  const joining = resolved.filter((_, i) => rows[i].count > 0);
  // "Can I keep neons and a betta", with some or all of them in the plan already.
  if (!single && joining.length < rows.length) {
    const judge = (animals: typeof q.animals) =>
      judgeAddition({ ...c, q: { ...q, animals } }, options);
    return joining.length
      ? judge(q.animals.filter((_, i) => rows[i].count > 0))
      : judgeKept(c, species, (named) => judge([q.animals[species.indexOf(named)]]).draft);
  }

  if (single && single.count <= 0) {
    const has = countIn(c, single.species.id);
    const animals = pluralName(single.species.name);
    const own = countName(single.species, has);
    // They may be in a tank that is small for them, and that is what was asked.
    const { workable, shortfall } = tankFit(design, single.species);
    const needs = say.care.minTank(
      animals,
      fmtVolume(single.species.minTankL, c.prefs),
      fmtLength(single.species.minTankLengthCm, c.prefs),
    );
    const draft: Draft = {
      verdict: workable ? "yes" : shortfall === "warn" ? "maybe" : "no",
      headline: workable
        ? (design.status === "planning" ? say.animals.planned : say.animals.already)(own)
        : shortfall === "warn"
          ? say.care.bigEnoughWithCare(animals)
          : say.care.roomTooSmall(animals),
      reasons: [
        ...(workable
          ? [reason(say.care.bigEnough(true, animals))]
          : [reason(needs), shortfall === "warn" ? reason(say.care.oneSmallGroup, "warn") : null]),
        resolved[0].counted && resolved[0].count < has
          ? reason(say.animals.alreadyDetail(resolved[0].count))
          : null,
        waterReason(c, [single.species]),
      ],
      followUps: [
        say.ask.howMany(pluralName(single.species.name)),
        say.ask.feed(pluralName(single.species.name)),
        say.ask.whatNext,
      ],
      sources: citeSpecies(single.species),
      about: { animals: [{ id: single.species.id, count: has }] },
    };
    return { draft, problem: null };
  }

  const additions: Livestock[] = rows.map((r) => ({
    speciesId: r.species.id,
    count: r.count,
    ...(r.variety ? { variety: r.variety } : {}),
  }));
  const tried = tryAdding(c, additions);
  const trial = { ...tried, before: options.before ?? tried.before };
  const what = listNames(rows.map((r) => newcomers(c, r.species, r.count)));
  const stops = trial.issues.filter((i) => i.severity === "stop");
  const warns = trial.issues.filter((i) => i.severity === "warn");
  const notes = trial.issues.filter((i) => i.severity === "note");
  const { full } = trial;
  const hunted = warns.find((i) => ruleOf(i) === SHRIMP_HUNTED);
  const fed = single && grazerLimit(c, single.species);
  const hungry =
    single && fed !== null && countIn(c, single.species.id) + single.count > fed ? single : null;
  const wait = waitingFor(c);
  // A day will not make a hunter safe, so the animals come before the water.
  const waiting = wait !== null && !stops.length && !full && !hunted;
  const urgent = wait?.plan ?? null;
  const fixes = fixesFor(c, trial);
  const most = single && full && !stops.length ? goodCount(c, single.species) : 0;
  const small = single && warns.length === 1 && ruleOf(warns[0]) === "group-size";
  const group = single ? single.species.minGroup - countIn(c, single.species.id) : 0;
  const groupFits =
    small &&
    !tryAdding(c, [{ ...additions[0], count: group }]).issues.some((i) => i.severity !== "note");

  let verdict: Draft["verdict"] = "yes";
  let problem: string | null = null;
  let headline = say.animals.yes(what, rows.length === 1 && rows[0].count === 1);
  if (stops.length) {
    verdict = "no";
    problem = stops[0].title;
    headline = say.animals.no(problem);
  } else if (full) {
    verdict = "no";
    problem = trial.before > FULL_PERCENT ? say.animals.isFull : say.animals.noRoom(what);
    headline =
      most > 0
        ? say.animals.noTooMany(what, most, { more: most >= MOST_TRIED, later: wait?.toxic })
        : say.animals.no(problem);
  } else if (waiting) {
    verdict = "maybe";
    headline = say.animals.yesWait(wait.problem);
  } else if (hunted) {
    verdict = "maybe";
    headline = say.animals.betterNot(hunted.title);
  } else if (small && groupFits) {
    verdict = "maybe";
    headline = say.animals.possibleFix(say.animals.fixGroup(group));
  } else if (warns.length) {
    verdict = "maybe";
    const fix = warns.length === 1 ? fixes.find((f) => f.rule === ruleOf(warns[0])) : undefined;
    headline = fix
      ? say.animals.possibleFix(fix.words)
      : say.animals.possible(midSentence(warns[0].title));
  }

  // Room is not the limit for snails that live on algae.
  else if (hungry) {
    verdict = "maybe";
    headline = say.animals.possible(say.animals.hungry(what));
  }

  const refused = verdict === "no" || hunted !== undefined;
  const instead = refused && single && most === 0 ? insteadOf(c, single.species) : [];
  const actions: (AdvisorAction | null)[] = [];
  if (urgent)
    actions.push(planChange(c, urgent.percent), ...(refused ? [] : fixes.map((f) => f.action)));
  else if (!refused) {
    const count = small && groupFits ? group : null;
    rows.forEach((r, i) => {
      const addition = count === null ? additions[i] : { ...additions[i], count };
      actions.push({
        type: "add-species",
        ...addition,
        label: say.actions.add(countName(r.species, addition.count)),
      });
    });
    actions.push(...fixes.map((f) => f.action));
  } else if (single && most > 0) {
    actions.push(addPick({ species: single.species, count: most, percent: 0 }));
  } else actions.push(...instead.map((pick) => addPick(pick, true)));
  if (single) actions.push(openRecord("species", single.species));

  const names = single ? pluralName(single.species.name) : "";
  const reasons: (Reason | null)[] = [
    ...(waiting
      ? [
          urgent ? reason(urgent.first, "warn") : null,
          urgent?.then ? reason(urgent.then) : null,
          reason(wait.detail, "warn"),
          verdict === "maybe" && !warns.length ? reason(say.animals.cyclingThen(what)) : null,
        ]
      : verdict === "no"
        ? []
        : holdReasons(c)),
    ...explain(stops.slice(0, 3), headline),
    // The animals in the tank need clean water, whatever the answer about new ones.
    ...(verdict === "no" && urgent ? holdReasons(c) : []),
    ...explain(warns.slice(0, stops.length ? 1 : 3), headline),
    hungry && !stops.length ? reason(opening(hungry.species.groupNote), "warn") : null,
    single && countIn(c, single.species.id) > 0 && verdict !== "no"
      ? reason(say.animals.makes(countIn(c, single.species.id) + single.count))
      : null,
    stops.length ? null : waterReason(c, species),
    ...(verdict === "no" ? [] : chemistryReasons(c, trial)),
    verdict !== "no" && design.status === "running" && trial.percent - trial.before > 25
      ? reason(say.animals.split(2))
      : null,
    ...(stops.length ? [] : notes.slice(0, 2).map(issueReason)),
    verdict === "yes" && !notes.length && c.kept.length ? reason(say.animals.neighbours) : null,
    ...assumptions(rows),
    instead.length
      ? reason(
          say.animals.alternatives(listNames(instead.map((p) => countName(p.species, p.count)))),
        )
      : null,
  ];

  const draft: Draft = {
    verdict,
    headline,
    reasons,
    actions,
    facts: single ? speciesFacts(c, single.species, single.count) : [],
    sources: citeSpecies(...species, ...instead.map((p) => p.species)),
    followUps: single
      ? verdict === "no"
        ? [
            ...(instead[0] ? [askAdd(countName(instead[0].species, instead[0].count))] : []),
            say.ask.mates(names),
            say.ask.whatNext,
          ]
        : [say.ask.howMany(names), say.ask.feed(names), say.ask.mates(names)]
      : [say.ask.whatNext, say.ask.waterChange, say.ask.status],
    stocking: { before: trial.before, after: trial.percent, band: trial.band },
    preview: additions[0],
    // While the tank has to wait, every reading of the name gives this same answer.
    choices:
      single && !waiting
        ? choicesFor(single, (s) =>
            askAdd(countName(s, single.counted ? single.count : s.minGroup)),
          )
        : undefined,
    about: { animals: rows.map((r) => ({ id: r.species.id, count: r.count })) },
  };
  return { draft, problem, caution: warns[0]?.title };
}

/** The number to recommend: easy to look after if the tank allows it, and never fewer than a group. */
const goodCount = (c: Context, species: Species): number =>
  mostFor(c, species, EASY_PERCENT) || mostFor(c, species, COMFORT_PERCENT) || mostFor(c, species);

/** "How many X", and "how many more fish" without a species. */
export function answerHowMany(c: Context): Draft {
  const [named] = c.q.animals;
  if (!named) return howManyAnimals(c);
  const r = resolveAnimal(c, named);
  const { species } = r;
  const animalsName = pluralName(species.name);
  const has = countIn(c, species.id);
  const most = mostFor(c, species);

  if (most === 0) {
    // Whoever has some asks about more of them, so one more shows what is in the way.
    const { draft, problem, caution } = judgeAddition({
      ...c,
      q: { ...c.q, animals: [{ ...named, count: has > 0 ? 1 : null }], total: false },
    });
    const wouldFit = mostWithoutGroup(c, species);
    const none = has > 0 ? say.animals.noMore : say.animals.mostNone;
    return {
      ...draft,
      verdict: "no",
      headline:
        wouldFit > 0 && wouldFit + has < species.minGroup
          ? say.animals.mostSmallGroup(wouldFit, species.minGroup)
          : none(problem ?? caution ?? say.animals.noRoom(animalsName)),
      reasons: draft.reasons?.filter((r) => r?.text !== say.animals.makes(has + 1)),
      actions: draft.actions?.filter((a) => a?.type !== "add-species"),
    };
  }

  // "How many should I keep together" asks for the least, "how many can I add" for the most.
  const least =
    species.minGroup > 1 &&
    (has === 0
      ? /\b(should|together|school|shoal|group|least|minimum|enough)\b/
      : /\b(together|least|minimum)\b/
    ).test(c.q.text);
  const fed = grazerLimit(c, species);
  const left = fed === null ? Infinity : fed - has;
  if (left < 1)
    return {
      verdict: "no",
      headline: say.animals.enoughGrazers(countName(species, has)),
      reasons: [reason(opening(species.groupNote))],
      actions: [openRecord("species", species)],
      sources: citeSpecies(species),
      followUps: [say.ask.feed(animalsName), say.ask.mates(animalsName), say.ask.whatNext],
    };
  const suggested = Math.min(goodCount(c, species), left);
  const at = tryAdding(c, [{ speciesId: species.id, count: suggested }]);
  const urgent = waterFirst(c);
  const hold = least ? null : notToday(c);
  return {
    verdict: hold ? "maybe" : "info",
    headline: hold
      ? say.animals.yesWait(hold.problem)
      : least
        ? say.animals.least(countName(species, species.minGroup))
        : suggested >= MOST_TRIED
          ? say.animals.mostAtLeast(newcomers(c, species, suggested))
          : has > 0
            ? say.animals.mostMore(newcomers(c, species, suggested), has + suggested)
            : say.animals.most(countName(species, suggested)),
    reasons: [
      ...holdReasons(c, hold),
      hold ? reason(say.animals.onceSafe(newcomers(c, species, suggested))) : null,
      least
        ? reason(
            (suggested >= MOST_TRIED ? say.animals.mostAtLeast : say.animals.most)(
              newcomers(c, species, suggested),
            ),
          )
        : null,
      suggested < most && most < MOST_TRIED && left === Infinity
        ? reason(say.animals.limit(newcomers(c, species, most)))
        : null,
      ...at.issues
        .filter((i) => i.severity !== "note")
        .slice(0, 2)
        .map(issueReason),
      waterReason(c, [species]),
      reason(opening(species.groupNote)),
      ...assumptions([{ ...r, counted: true }]),
    ],
    actions: [
      urgent
        ? planChange(c, urgent.percent)
        : addPick({ species, count: suggested, percent: at.percent }),
      ...fixesFor(c, at).map((f) => f.action),
      openRecord("species", species),
    ],
    facts: speciesFacts(c, species),
    sources: [...citeSpecies(species), ...citeArticles(c.kb, "schooling-and-group-size")],
    followUps: [say.ask.mates(animalsName), say.ask.feed(animalsName), say.ask.whatNext],
    stocking: { before: at.before, after: at.percent, band: at.band },
    preview: { speciesId: species.id, count: suggested },
    choices: choicesFor(r, (s) => say.ask.howMany(pluralName(s.name))),
    about: { animals: [{ id: species.id, count: suggested }] },
  };
}

/** The most that fit by volume alone, for an animal whose full group does not. */
function mostWithoutGroup(c: Context, species: Species): number {
  const now = tryAdding(c, [{ speciesId: species.id, count: 1 }]);
  if (now.issues.some((i) => i.severity === "stop")) return 0;
  const each = now.percent - now.before;
  return Math.max(0, Math.floor((100 - now.before) / each + 1e-9));
}

function howManyAnimals(c: Context): Draft {
  const percent = Math.round(c.stock.percent);
  const picks = percent > COMFORT_PERCENT ? [] : pickAnimals(c, { kind: "fish" }, { limit: 3 });
  const urgent = waterFirst(c);
  const hold = percent > 99 ? null : notToday(c);
  const room = !c.kept.length
    ? say.animals.roomEmpty
    : percent > 99
      ? say.animals.roomNone(percent)
      : percent > COMFORT_PERCENT
        ? say.animals.roomTight(percent)
        : say.animals.roomFor(percent);
  return {
    verdict: percent > 99 ? "no" : hold ? "maybe" : "info",
    headline: hold ? say.animals.yesWait(hold.problem) : room,
    reasons: [
      ...(percent > 99 && !urgent ? [] : holdReasons(c, hold)),
      hold ? reason(room) : null,
      reason(say.animals.roomNotCount),
      ...picks.map((p) =>
        reason(say.animals.roomExample(countName(p.species, p.count), Math.round(p.percent))),
      ),
    ],
    actions: [
      ...(urgent ? [planChange(c, urgent.percent)] : picks.slice(0, 2).map((p) => addPick(p))),
      { type: "open-page", page: "stock", label: say.actions.openStock },
    ],
    sources: [
      ...citeSpecies(...picks.map((p) => p.species)),
      ...citeArticles(c.kb, "stocking-order"),
    ],
    followUps: [say.ask.whatNext, say.ask.stocked, say.ask.whatPlants],
  };
}

/** How animals get on with each other, apart from the numbers. */
export function answerTogether(c: Context): Draft {
  const resolved = c.q.animals.map((named) => resolveAnimal(c, named));
  const species = [...new Map(resolved.map((r) => [r.species.id, r.species])).values()];
  if (species.length === 1) return aloneOrWithTank(c, resolved[0]);

  const issues: Issue[] = [];
  species.forEach((a, i) => {
    for (const b of species.slice(i + 1))
      issues.push(
        ...pairIssues(a, b, c.design, c.prefs).filter((x) => !issues.some((y) => y.id === x.id)),
      );
  });
  const rank = { stop: 0, warn: 1, note: 2 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
  const serious = issues.filter((i) => i.severity !== "note");
  const [worst] = serious;

  const only: TankDesign = {
    ...c.design,
    plants: [],
    livestock: species.map((s) => ({ speciesId: s.id, count: s.minGroup })),
  };
  const shared = parameterWindow(only, c.kb);
  const tooSmall = stocking(only, c.kb, c.prefs).perSpecies.flatMap((row) => row.reason ?? []);
  const missing = resolved.filter((r) => countIn(c, r.species.id) === 0);
  const others = missing.length
    ? tryAdding(
        c,
        missing.map((r) => ({ speciesId: r.species.id, count: r.count })),
      )
    : null;
  // What else the newcomers would meet in this tank, beyond the pair that was asked about.
  const beyond = others?.issues.find(
    (i) => i.severity !== "note" && !issues.some((x) => x.id === i.id),
  );
  const what = listNames(missing.map((r) => newcomers(c, r.species, r.count)));
  const hurdle =
    beyond?.title ??
    (others && others.before > FULL_PERCENT ? say.animals.isFull : say.animals.noRoom(what));

  // "Do gouramis eat shrimp" is answered by who eats whom, even when it is only the young.
  const preys = /\beat(s|ing|en)?\b/.test(c.q.text)
    ? issues.find((i) => /\beat\b/.test(i.title))
    : undefined;
  const names = species.map((s) => pluralName(s.name));
  const last = names[names.length - 1];
  const pair = worst?.severity === "stop" ? "no" : worst || preys ? "maybe" : "yes";
  // Two animals that get along may still have no place in this tank.
  // "Will angelfish eat my tetras" is about these two. What else lives here comes after that.
  const here = preys ? "yes" : (others?.verdict ?? "yes");
  const suits = pair === "no" || here === "no" ? "no" : pair === "yes" ? here : "maybe";
  // Good company does not help in water that harms them.
  const wait = suits === "no" ? null : waitingFor(c);
  const hold = wait?.toxic && missing.length ? wait : null;
  const verdict = hold ? "maybe" : suits;
  const headline = hold
    ? say.animals.yesWait(hold.problem)
    : pair === "no"
      ? say.animals.no(worst.title)
      : here === "no"
        ? issues.length
          ? say.animals.no(hurdle)
          : say.animals.togetherNotHere(hurdle)
        : preys && preys === worst && ruleOf(worst) !== SHRIMP_HUNTED
          ? `${preys.title}.`
          : worst
            ? (ruleOf(worst) === SHRIMP_HUNTED ? say.animals.betterNot : say.animals.togetherMaybe)(
                worst.title,
              )
            : here === "maybe"
              ? say.animals.togetherBut(hurdle)
              : preys
                ? `${preys.title}.`
                : HARMS.test(c.q.text)
                  ? say.animals.togetherCalm(listNames(names.slice(0, -1)), last)
                  : say.animals.togetherYes(listNames(names.slice(0, -1)), last);
  return {
    verdict,
    headline,
    reasons: [
      ...(wait ? holdReasons(c, hold) : []),
      hold && suits === "yes"
        ? reason(say.animals.togetherLater(listNames(names.slice(0, -1)), last))
        : null,
      ...explain(serious.slice(0, 3), headline),
      shared.tempC?.overlaps && shared.ph?.overlaps
        ? reason(
            say.animals.sharedWater(
              fmtRange("temp", [shared.tempC.low, shared.tempC.high], c.prefs),
              fmtRange("ph", [shared.ph.low, shared.ph.high], c.prefs),
            ),
          )
        : null,
      ...(headline.includes(hurdle) && beyond
        ? [reason(beyond.detail, beyond.severity)]
        : [
            ...tooSmall.map((text) => reason(text, "warn")),
            beyond ? reason(say.animals.inThisTank(`${beyond.title}.`), beyond.severity) : null,
          ]),
      reason(opening(species[0].compatibility)),
      ...issues
        .filter((i) => i.severity === "note")
        .slice(0, 1)
        .map(issueReason),
      ...assumptions(resolved.map((r) => ({ ...r, counted: true }))),
    ],
    actions: [
      wait?.plan ? planChange(c, wait.plan.percent) : null,
      ...(verdict === "no" || HARMS.test(c.q.text) || (worst && ruleOf(worst) === SHRIMP_HUNTED)
        ? []
        : missing.map((r) => addPick({ species: r.species, count: r.count, percent: 0 }))),
      ...species.slice(0, 2).map((s) => openRecord("species", s)),
    ],
    sources: [...citeSpecies(...species), ...citeArticles(c.kb, "mixing-temperaments")],
    followUps: [say.ask.mates(names[0]), say.ask.mates(last), say.ask.howMany(names[0])],
    ...(others
      ? {
          stocking: { before: others.before, after: others.percent, band: others.band },
          preview: { speciesId: missing[0].species.id, count: missing[0].count },
        }
      : {}),
    about: { animals: resolved.map((r) => ({ id: r.species.id, count: r.count })) },
  };
}

/** One species: with its own kind, or with everything already in the tank. */
function aloneOrWithTank(c: Context, r: Resolved): Draft {
  const { species } = r;
  const names = pluralName(species.name);
  const has = countIn(c, species.id);
  const lonely = /\b(lonely|loneliness|alone|on (its|his|her|their) own)\b/.test(c.q.text);
  const ownKind = lonely || (r.counted && r.count > 1) || /\btogether\b/.test(c.q.text);
  const base: Pick<Draft, "sources" | "facts" | "about" | "followUps" | "actions"> = {
    sources: [...citeSpecies(species), ...citeArticles(c.kb, "schooling-and-group-size")],
    facts: speciesFacts(c, species),
    about: { animals: [{ id: species.id, count: r.counted ? r.count : null }] },
    followUps: [say.ask.howMany(names), say.ask.mates(names), say.ask.feed(names)],
    actions: [openRecord("species", species)],
  };

  if (ownKind) {
    const issues = pairIssues(species, species, c.design, c.prefs);
    const [worst] = issues.filter((i) => i.severity !== "note");
    const social = species.minGroup > 1;
    if (lonely)
      return {
        ...base,
        verdict: "info",
        headline: social
          ? say.animals.least(countName(species, species.minGroup))
          : say.animals.fineAlone(names),
        reasons: [
          has > 0 ? reason(say.care.kept(countName(species, has))) : null,
          reason(species.groupNote),
          reason(opening(species.compatibility)),
        ],
      };
    const headline = worst
      ? worst.severity === "stop"
        ? say.animals.no(worst.title)
        : say.animals.togetherMaybe(worst.title)
      : social
        ? say.animals.togetherSelfYes(names, species.minGroup)
        : say.animals.togetherSelfAlone(names);
    return {
      ...base,
      verdict: worst ? (worst.severity === "stop" ? "no" : "maybe") : "yes",
      headline,
      reasons: [
        ...explain(issues, headline),
        reason(opening(species.groupNote)),
        reason(opening(species.compatibility)),
      ],
    };
  }

  if (has === 0) {
    const draft = answerAdd(c);
    return {
      ...draft,
      reasons: [...(draft.reasons ?? []), reason(opening(species.compatibility))],
    };
  }
  const issues = checkTank(c.design, c.kb, c.prefs).filter(
    (i) => i.severity !== "note" && i.speciesIds.includes(species.id),
  );
  const headline = issues.length
    ? say.animals.togetherMaybe(issues[0].title)
    : say.animals.settled(names);
  return {
    ...base,
    verdict: issues.length ? "maybe" : "yes",
    headline,
    reasons: [...explain(issues, headline), reason(opening(species.compatibility))],
  };
}

/** What taking animals out does to the rest. */
/** "And after that?", when the last answer named the first one to go. */
const AND_THEN = /\b(after (that|him|her|them|those|it)|next|then|second|who else|what else)\b/;

/**
 * "Which fish should I rehome first?": the one that outgrows the tank by the most. Among fish with enough room, the one
 * whose absence solves the most, and then the one that frees the most room.
 */
function rehomeFirst(c: Context): Draft {
  const { design, kb, prefs } = c;
  const weight = { stop: 3, warn: 1, note: 0 };
  const now = checkTank(design, kb, prefs).filter((i) => i.severity !== "note");
  const ranked = c.kept
    .map(({ species, count }) => {
      const change = { type: "remove-species", speciesId: species.id, count } as const;
      const after = { ...design, ...applyAction(design, change) };
      const left = checkTank(after, kb, prefs);
      // A lid is an easier answer to a fish that jumps, and care to a tank that is small for small fish.
      const { ratio, shortfall } = tankFit(design, species);
      const solved = now.filter(
        (i) =>
          ruleOf(i) !== "jumpers" &&
          !(ruleOf(i) === "tank-size" && shortfall === "warn") &&
          !left.some((o) => ruleOf(o) === ruleOf(i)),
      );
      return {
        species,
        count,
        change,
        solved,
        room: shortfall === "stop" ? ratio : 1,
        worth: solved.reduce((sum, i) => sum + weight[i.severity], 0),
        percent: stocking(after, kb, prefs).percent,
      };
    })
    .sort((a, b) => a.room - b.room || b.worth - a.worth || a.percent - b.percent);
  const s = say.animals;
  const guide = citeArticles(kb, "rehoming-never-release");
  const followUps = [say.ask.stocked, say.ask.status, say.ask.waterChange];
  const mustGo = ranked.filter((r) => r.room < 1);
  const before = c.previous?.topic;
  const told =
    before?.meaning === "who-goes" && AND_THEN.test(c.q.typed ?? c.q.text)
      ? before.animals.map((a) => a.id)
      : [];
  const [best, ...others] = ranked.filter((r) => !told.includes(r.species.id));
  const goes =
    best && (best.room < 1 || best.solved.length > 0 || c.stock.percent > COMFORT_PERCENT);
  if (!goes || (told.length > 0 && best.room === 1 && mustGo.length > 0))
    return {
      verdict: "info",
      headline: told.length ? s.rehomeEnough : s.rehomeNone,
      reasons: [
        reason(
          c.stock.percent > FULL_PERCENT
            ? say.status.overstocked(Math.round(c.stock.percent))
            : say.status.notOverstocked(Math.round(c.stock.percent), say.words.bands[c.stock.band]),
        ),
        told.length ? reason(s.rehomeThenCheck) : null,
      ],
      sources: guide,
      followUps,
    };
  const names = pluralName(best.species.name);
  const need = (species: Species): Reason =>
    reason(
      say.care.minTank(
        pluralName(species.name),
        fmtVolume(species.minTankL, prefs),
        fmtLength(species.minTankLengthCm, prefs),
      ),
      "stop",
    );
  const also = others.filter((r) => r.room < 1);
  return {
    verdict: "info",
    headline: told.length ? s.rehomeNext(names) : s.rehomeFirst(names),
    reasons: [
      best.room < 1 ? need(best.species) : null,
      also.length
        ? reason(s.rehomeAlso(listNames(also.map((r) => pluralName(r.species.name)))))
        : null,
      ...also.slice(0, 2).map((r) => need(r.species)),
      ...best.solved.map((i) => reason(s.solves(midSentence(i.title)))),
      reason(s.rehomeLeaves(Math.round(best.percent))),
      reason(s.rehome),
    ],
    actions: [
      { ...best.change, label: say.actions.remove(countName(best.species, best.count)) },
      openRecord("species", best.species),
    ],
    sources: [...citeSpecies(best.species), ...guide],
    followUps,
    about: {
      animals: [
        { id: best.species.id, count: best.count },
        ...told.map((id) => ({ id, count: null })),
      ],
    },
  };
}

export function answerRemove(c: Context): Draft {
  if (!c.q.animals.length) return rehomeFirst(c);
  const resolved = c.q.animals.map((named) => resolveAnimal(c, named));
  const here = resolved.filter((r) => countIn(c, r.species.id) > 0);
  if (!here.length) {
    const { species } = resolved[0];
    return {
      verdict: "info",
      headline: say.animals.notHere(pluralName(species.name)),
      reasons: [
        c.kept.length
          ? reason(say.animals.tankHas(listNames(c.kept.map((k) => countName(k.species, k.count)))))
          : null,
      ],
      sources: citeSpecies(species),
      followUps: [askAdd(countName(species, species.minGroup)), say.ask.whatNext, say.ask.status],
    };
  }

  const changes = here.map((r) => {
    const has = countIn(c, r.species.id);
    return { species: r.species, count: r.counted ? Math.min(r.count, has) : has, has };
  });
  const after = changes.reduce<TankDesign>(
    (d, { species, count }) => ({
      ...d,
      ...applyAction(d, { type: "remove-species", speciesId: species.id, count }),
    }),
    c.design,
  );
  const next = stocking(after, c.kb, c.prefs);
  const issuesNow = checkTank(c.design, c.kb, c.prefs);
  const issuesThen = checkTank(after, c.kb, c.prefs);
  const without = (list: Issue[], other: Issue[]): Issue[] =>
    list.filter((i) => i.severity !== "note" && !other.some((o) => ruleOf(o) === ruleOf(i)));
  const what = listNames(changes.map((x) => countName(x.species, x.count)));
  const tooFew = changes.filter((x) => x.has > x.count && x.has - x.count < x.species.minGroup);
  const [first] = changes;
  const replacements = insteadOf(onTank(c, after), first.species);
  const appears = without(issuesThen, issuesNow);
  // What goes wrong comes first, then what gets better.
  const [main, ...others] = [
    ...tooFew.map((x) =>
      reason(
        say.animals.leftover(countName(x.species, x.has - x.count), x.species.minGroup),
        "warn",
      ),
    ),
    ...appears.map((i) => point(`${i.title}. ${i.detail}`, i.severity)),
    ...without(issuesNow, issuesThen).map((i) => reason(say.animals.solves(midSentence(i.title)))),
  ];
  return {
    verdict: main?.severity ? "maybe" : "info",
    headline:
      main?.text ??
      say.animals.removeFine(
        changes.some((x) => x.count < x.has)
          ? what
          : listNames(changes.map((x) => `the ${pluralName(x.species.name)}`)),
      ),
    reasons: [
      main?.detail ? reason(main.detail) : null,
      ...others,
      c.design.status === "planning" ? null : reason(say.animals.rehome),
    ],
    actions: [
      ...changes.map((x): AdvisorAction => ({
        type: "remove-species",
        speciesId: x.species.id,
        count: x.count,
        label: say.actions.remove(countName(x.species, x.count)),
      })),
      ...replacements.slice(0, 1).map((p): AdvisorAction => ({
        type: "swap-species",
        from: first.species.id,
        to: p.species.id,
        count: p.count,
        label: say.actions.swap(pluralName(first.species.name), countName(p.species, p.count)),
      })),
    ],
    sources: [
      ...citeSpecies(...changes.map((x) => x.species)),
      ...citeArticles(c.kb, "rehoming-never-release"),
    ],
    followUps: [say.ask.whatNext, say.ask.waterChange, say.ask.status],
    stocking: { before: c.stock.percent, after: next.percent, band: next.band },
    about: { animals: changes.map((x) => ({ id: x.species.id, count: x.count })) },
  };
}

/** "Swap A for B", "B instead of A". */
export function answerSwap(c: Context): Draft {
  const resolved = c.q.animals.map((named) => resolveAnimal(c, named));
  const from = resolved.find((r) => countIn(c, r.species.id) > 0);
  const to = resolved.find((r) => r !== from && r.species.id !== from?.species.id);
  if (!from || !to) return answerAdd(c);

  const empty = {
    ...c.design,
    livestock: c.design.livestock.filter((l) => l.speciesId !== from.species.id),
  };
  const { draft } = judgeAddition(
    { ...onTank(c, empty), q: { ...c.q, animals: [to.named], total: false } },
    { before: c.stock.percent },
  );
  const { count } = to;
  const good = draft.verdict !== "no" && !waterFirst(c);
  const names = { from: pluralName(from.species.name), to: countName(to.species, count) };
  return {
    ...draft,
    headline: draft.verdict === "yes" ? say.animals.swapYes(names.from, names.to) : draft.headline,
    actions: [
      ...(good
        ? [
            {
              type: "swap-species" as const,
              from: from.species.id,
              to: to.species.id,
              count,
              label: say.actions.swap(names.from, names.to),
            },
          ]
        : []),
      ...(draft.actions ?? []).filter((a) => a?.type !== "add-species"),
    ],
    sources: citeSpecies(from.species, to.species),
    preview: undefined,
  };
}

/** "Why?" after an answer: the same points, with everything behind them. */
export function answerWhy(c: Context): Draft {
  const topic = c.q.follows;
  const rows = (topic?.animals ?? []).flatMap(({ id, count }) => {
    const species = c.kb.speciesById.get(id);
    return species ? [{ species, count: count ?? species.minGroup }] : [];
  });
  const about: Draft["about"] = topic ?? undefined;
  const before = c.previous;
  if (
    !rows.length ||
    !before ||
    !topic ||
    !["add", "how-many", "together", "swap"].includes(topic.intent)
  )
    return {
      verdict: before?.verdict ?? "info",
      headline: before?.headline ?? say.animals.whyNothing,
      reasons: before?.reasons ?? [],
      sections: before?.sections,
      sources: before?.sources ?? [],
      followUps: before?.followUps ?? [say.ask.status, say.ask.whatNext],
      about,
    };
  const trial = tryAdding(
    c,
    rows.map((r) => ({ speciesId: r.species.id, count: r.count })),
  );
  const issues = trial.issues.slice(0, 5);
  // The water came first in the answer, so it comes first in the reasons.
  const wait = issues.some((i) => i.severity === "stop") ? null : waitingFor(c);
  return {
    verdict: before.verdict,
    headline: wait?.problem ?? (issues.length ? `${issues[0].title}.` : say.animals.whyNothing),
    reasons: [
      wait ? reason(wait.detail, "warn") : null,
      ...(wait && issues.length ? [reason(`${issues[0].title}.`, issues[0].severity)] : []),
      ...issues.map((i) => reason([i.detail, i.fix].filter(Boolean).join(" "), i.severity)),
      ...rows.flatMap((r) => [reason(r.species.compatibility), reason(r.species.groupNote)]),
    ],
    actions: before.actions,
    facts: rows.length === 1 ? speciesFacts(c, rows[0].species, rows[0].count) : [],
    sources: citeSpecies(...rows.map((r) => r.species)),
    followUps: [say.ask.whatNext, ...before.followUps.slice(0, 2)],
    stocking: { before: trial.before, after: trial.percent, band: trial.band },
    about,
  };
}

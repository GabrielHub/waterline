import { advisorCopy as say } from "../copy/advisor";
import { resolveAnimal } from "./trial";
import type { Kb } from "../data/kb";
import { grossLitres } from "../domain/geometry";
import { lawOf } from "../domain/law";
import { listNames, lowerName, pluralName } from "../domain/names";
import { readiness } from "../domain/readings";
import type { Preferences, TankDesign } from "../domain/types";
import { fmtTemp, fmtVolume } from "../domain/units";
import {
  answerAdd,
  answerHowMany,
  answerRemove,
  answerSwap,
  answerTogether,
  answerWhen,
  answerWhy,
} from "./answers/animals";
import {
  answerAir,
  answerCo2,
  answerFilter,
  answerHeater,
  answerLid,
  answerLight,
  answerTemperature,
} from "./answers/equipment";
import { answerAlgae, answerHealth } from "./answers/health";
import { answerCare, answerCost, answerFeeding } from "./answers/keeping";
import { answerLabel, labelNotes } from "./answers/labels";
import { answerLegal, restriction } from "./answers/law";
import { answerDefine, answerGeneral, answerHelp, answerMarine } from "./answers/library";
import { answerMaterial, answerSubstrate } from "./answers/materials";
import { answerMedicine } from "./answers/medicines";
import { answerCompare, answerStatus, answerTank, answerTasks } from "./answers/overview";
import { answerPlant, answerRemovePlant, answerSuggestPlants } from "./answers/plants";
import { answerProduct } from "./answers/products";
import { answerSuggest } from "./answers/suggest";
import { answerCycle, answerParameter, answerReading, answerWaterChange } from "./answers/water";
import { inUnits } from "../data/measures";
import { contextFor, point, reason, sentencesOf } from "./context";
import type { Context, Draft } from "./context";
import { answerBack } from "./answers/back";
import { asksForHarm, standingAlone, withoutNo } from "./alone";
import type { Ear } from "./ear";
import { isDose, isForAlgae, withoutDose } from "./doses";
import { hear } from "./hear";
import { labelIn, labelled, plainlyAsked, surely } from "./labels";
import { read } from "./read";
import { shopQuestion } from "./shop";
import { otherTank } from "./other-tank";
import type { AdvisorAction, Answer, Intent, Reason, Topic, Turn } from "./types";
import type { Query } from "./understand";

const HANDLERS: Record<Intent, (c: Context) => Draft> = {
  add: answerAdd,
  "how-many": answerHowMany,
  together: answerTogether,
  suggest: answerSuggest,
  remove: (c) => (!c.q.animals.length && c.q.plants.length ? answerRemovePlant : answerRemove)(c),
  swap: answerSwap,
  why: answerWhy,
  plant: answerPlant,
  "suggest-plants": answerSuggestPlants,
  material: answerMaterial,
  substrate: answerSubstrate,
  light: answerLight,
  co2: answerCo2,
  filter: answerFilter,
  heater: answerHeater,
  lid: answerLid,
  temperature: answerTemperature,
  reading: answerReading,
  parameter: answerParameter,
  cycle: (c) => (c.q.animals.length && !/\bcycl/.test(c.q.text) ? answerWhen : answerCycle)(c),
  "water-change": answerWaterChange,
  health: answerHealth,
  cost: answerCost,
  feeding: answerFeeding,
  care: answerCare,
  compare: answerCompare,
  define: answerDefine,
  status: answerStatus,
  tasks: answerTasks,
  tank: answerTank,
  help: answerHelp,
  marine: answerMarine,
  medicine: (c) => (c.q.treatment ? answerMedicine(c, c.q.treatment) : answerGeneral(c)),
  legal: answerLegal,
  air: answerAir,
  product: answerProduct,
  general: answerGeneral,
  algae: answerAlgae,
};

const MOST_STEPS = 6;
const MOST_REASONS = 6;
const MOST_ACTIONS = 4;
const MOST_FOLLOW_UPS = 3;

const uniqueBy = <T>(items: readonly T[], key: (item: T) => string): T[] =>
  [...new Map([...items].reverse().map((item) => [key(item), item])).values()].reverse();

/** Says which names were guessed from a misspelling, so that a wrong guess is easy to spot. */
function spellingNote({ q }: Context): Reason | null {
  const guessed = [
    ...q.animals.filter((a) => a.approximate && !a.generic).map((a) => pluralName(a.item.name)),
    ...q.plants.filter((p) => p.approximate && !p.generic).map((p) => lowerName(p.item.name)),
  ];
  return guessed.length ? reason(say.common.corrected(listNames(guessed))) : null;
}

/** Questions that can end with an animal being bought. */
const BEFORE_BUYING: ReadonlySet<Intent> = new Set<Intent>([
  "add",
  "how-many",
  "together",
  "swap",
  "care",
  "compare",
]);

/** Names the animals and plants in an answer that are banned or licensed in some places. */
function legalNote({ q, kb, kept, design }: Context, draft: Draft, topic: Topic): Reason | null {
  const offered = (draft.actions ?? []).flatMap((a) =>
    a?.type === "add-species" ? [a.speciesId] : a?.type === "swap-species" ? [a.to] : [],
  );
  const asked = BEFORE_BUYING.has(q.intent) ? topic.animals.map((a) => a.id) : [];
  const buying = q.intent === "add" || q.intent === "how-many";
  const plants = [
    ...(draft.actions ?? []).flatMap((a) => (a?.type === "add-plant" ? [a.plantId] : [])),
    ...(q.intent === "plant" ? topic.plants : [])
      .map((p) => p.id)
      .filter((id) => !design.plants.some((p) => p.plantId === id && p.count > 0)),
  ];
  const restricted = [
    ...[...new Set([...asked, ...offered])]
      .filter((id) => buying || offered.includes(id) || !kept.some((k) => k.species.id === id))
      .flatMap((id) => kb.speciesById.get(id) ?? [])
      .filter((s) => s.flags.includes("invasive-regulated")),
    ...[...new Set(plants)]
      .flatMap((id) => kb.plantsById.get(id) ?? [])
      .filter((p) => lawOf(p).length > 0),
  ];
  return restricted.length ? restriction(restricted) : null;
}

/** No animal goes in while a reading needs attention, so no button may offer one. */
function heldBack({ design, kb, now }: Context, draft: Draft): Draft {
  const { state } = readiness(design, kb, now);
  if (state !== "toxic" && state !== "reading") return draft;
  const kept = draft.actions?.filter(
    (a) => a?.type !== "add-species" && a?.type !== "swap-species",
  );
  // The water change is offered already. Everything else that a reading calls for is in the plan.
  const plan: AdvisorAction = { type: "open-page", page: "plan", label: say.actions.openPlan };
  const offered = kept?.length !== draft.actions?.length;
  return {
    ...draft,
    actions: [...(state === "reading" && offered ? [plan] : []), ...(kept ?? [])],
  };
}

/** Says what a name on a shop's label stands for, straight under the headline. */
function withNotes(c: Context, draft: Draft): Draft {
  const { reasons, choices } = labelNotes(c);
  return reasons.length
    ? {
        ...draft,
        reasons: [...reasons, ...(draft.reasons ?? [])],
        choices: choices ?? draft.choices,
      }
    : draft;
}

/** Fills in the parts every answer has and trims the lists to a readable length. */
function finish(c: Context, draft: Draft): Answer {
  const { q } = c;
  const present = <T>(items: readonly (T | null)[] = []): T[] => items.filter((x) => x !== null);
  const note = spellingNote(c);
  // Every point starts with what matters, so an answer can be read by its first sentences alone. A point that
  // starts with the headline only keeps its explanation.
  const points = (items?: readonly (Reason | null)[]): Reason[] =>
    uniqueBy(present(items), (r) => r.text).flatMap((whole) => {
      const r = withoutDose(whole);
      if (!r) return [];
      const { text, detail, severity } = r.detail ? r : point(r.text, r.severity);
      // "Yes. Rinse the sand." has said "Rinse the sand." already.
      if (!draft.headline.endsWith(text))
        return [{ ...reason(text, severity), ...(detail && { detail }) }];
      return detail ? [point(detail, severity)] : [];
    });
  const steps = points(draft.steps).slice(0, MOST_STEPS);
  const reasons = points(draft.reasons).slice(0, MOST_REASONS);
  const sections = (draft.sections ?? [])
    .map((section) => ({ ...section, points: points(section.points) }))
    .filter((section) => section.points.length > 0);
  const topic: Topic = {
    intent: q.intent,
    // "My goldfish" are the ones that live here, also in the next question.
    animals: q.animals.map((a) => ({
      id: a.generic ? a.item.id : resolveAnimal(c, a).species.id,
      count: a.count,
    })),
    plants: q.plants.map((p) => ({ id: p.item.id, count: p.count })),
    materials: q.materials.map((m) => m.id),
    problems: q.problems.map((p) => p.id),
    question: q.raw,
    ...(q.meaning && { meaning: q.meaning }),
    ...draft.about,
  };
  // The library and the written answers are metric. The words of this tank come in the reader's units already.
  const shown = (text: string): string => inUnits(text, c.prefs);
  const inTheirs = (list: readonly Reason[]): Reason[] =>
    list.map((r) => ({
      ...r,
      text: shown(r.text),
      ...(r.detail && { detail: shown(r.detail) }),
    }));
  const told = [...present(draft.steps), ...present(draft.reasons)];
  const dosed = [
    { text: draft.headline },
    ...told,
    ...(draft.sections ?? []).flatMap((s) => present(s.points)),
  ].flatMap((r) =>
    [r.text, ...("detail" in r && r.detail ? sentencesOf(r.detail) : [])].filter(isDose),
  );
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  return {
    verdict: draft.verdict,
    ...(draft.severity ? { severity: draft.severity } : {}),
    headline: shown(draft.headline),
    ...(steps.length ? { steps: inTheirs(steps) } : {}),
    reasons: inTheirs([
      ...reasons,
      ...points([
        dosed.length
          ? reason(dosed.every(isForAlgae) ? say.medicines.labelAmount : say.medicines.labelDose)
          : null,
        legalNote(c, draft, topic),
        note,
      ]),
    ]),
    ...(sections.length
      ? { sections: sections.map((s) => ({ ...s, points: inTheirs(s.points) })) }
      : {}),
    actions: uniqueBy(present(draft.actions), (a) => a.label).slice(0, MOST_ACTIONS),
    facts: [...(draft.facts ?? [])],
    sources: uniqueBy(draft.sources ?? [], (s) => `${s.kind}/${s.id}`),
    followUps: uniqueBy(draft.followUps ?? [], (f) => f)
      .filter((f) => !same(f, q.raw.trim()))
      .slice(0, MOST_FOLLOW_UPS),
    ...(draft.stocking ? { stocking: draft.stocking } : {}),
    ...(draft.preview ? { preview: draft.preview } : {}),
    ...(draft.choices?.length ? { choices: draft.choices } : {}),
    topic,
    by: "local",
  };
}

/** An answer about a tank that is not the open one must not offer to change the open one. */
function aboutOther({ q, design, prefs }: Context, draft: Draft): Draft {
  const { stocking: _level, preview: _outline, ...rest } = draft;
  const note = q.wishes.unheated
    ? say.common.unheatedTank(fmtTemp(design.water.tempC, prefs))
    : say.common.otherTank(fmtVolume(grossLitres(design.tank), prefs));
  return {
    ...rest,
    reasons: [reason(note), ...(draft.reasons ?? [])],
    actions: draft.actions?.filter((a) => a?.type === "open" || a?.type === "open-page"),
  };
}

interface LocalOptions {
  prefs: Preferences;
  now?: Date;
  /** The tank is the example the app starts with. */
  sample?: boolean;
  /** Tells what a question means. Without one the rules find out alone. */
  ear?: Ear | null;
}

/** Answers from the design, the domain models and the library, with no network and nothing random. */
export function answerLocally(
  question: string,
  design: TankDesign,
  kb: Kb,
  history: readonly Turn[],
  { prefs, now = new Date(), sample = false, ear = null }: LocalOptions,
): Answer {
  const last = history.at(-1)?.answer ?? null;
  const topic = last?.topic ?? null;
  // A name on a box is certain, and the rules and the ear below know only fish, plants and materials.
  const shop = shopQuestion(question, design, kb, topic);
  const heard = (text: string): Query =>
    ear
      ? hear(text, design, kb, topic, now, ear, surely(text))
      : read(text, design, kb, topic, now);
  const q =
    shop && "query" in shop
      ? shop.query
      : labelled(
          { ...heard(plainlyAsked(shop ? shop.reworded : question)), raw: question },
          labelIn(question, sample),
          design,
          kb,
          topic,
        );
  const other = otherTank(q, design, topic, kb);
  const context = contextFor(q, other ?? design, kb, prefs, now, last, sample);
  const answered = heldBack(
    context,
    q.label
      ? answerLabel(context, q.label)
      : q.reply
        ? answerBack(context, q.reply)
        : withNotes(context, HANDLERS[q.intent](context)),
  );
  // A yes or no about a heater of so many watts is worked out, however the question was put.
  const exact =
    q.label !== undefined || (q.intent === "heater" && /\b\d+ ?w(atts?)?\b/i.test(q.raw));
  const direct = asksForHarm(q) ? withoutNo(answered) : answered;
  const draft = q.loose && !exact ? standingAlone(direct) : direct;
  return finish(context, other ? aboutOther(context, draft) : draft);
}

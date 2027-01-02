import { advisorCopy as say } from "../../copy/advisor";
import type { Species } from "../../data/schema";
import { listNames, pluralName } from "../../domain/names";
import { isDelicate } from "../../domain/productRisks";
import { isHarmedBySalt, isInvertebrate } from "../../domain/salt";
import { citeProblems, opening, openRecord, point, reason, sourceOf } from "../context";
import type { Context, Draft } from "../context";
import { resolveAnimal } from "../trial";
import { illnessName, medicinesFor, shortName, victimsIn } from "./products";
import { planChange, waterFirst } from "./shared";
import type { Treatment } from "../treatments";

const namesOf = (list: readonly Species[]): string =>
  listNames(list.map((s) => pluralName(s.name)));

/** "Can I use Cupramine with my shrimp": what the library knows about it, and never a dose. */
export function answerMedicine(c: Context, { kind, name }: Treatment): Draft {
  const { q, kb, kept } = c;
  const s = say.medicines;
  const asked = q.animals.map((a) => resolveAnimal(c, a).species);
  const around = [...new Set([...asked, ...kept.map((k) => k.species)])];
  const [illness] = q.problems.filter((p) => p.category === "disease" || p.category === "parasite");
  const record = illness ?? kb.problemsById.get(kind === "copper" ? COPPER : REACTION);
  const base: Pick<Draft, "actions" | "sources" | "followUps" | "about"> = {
    actions: [record ? openRecord("problems", record) : null],
    sources: [
      ...citeProblems(kb, ...(illness ? [illness.id] : []), kind === "copper" ? COPPER : REACTION),
      ...["aquarium-salt", "medication"].flatMap((id) => {
        const item = kb.glossaryById.get(id);
        return item && (id === "medication") !== (kind === "salt")
          ? [sourceOf({ kind: "glossary", item })]
          : [];
      }),
    ],
    followUps: [say.ask.status, say.ask.quarantine, say.ask.waterChange],
    about: { animals: asked.map((x) => ({ id: x.id, count: null })) },
  };
  const cure = illness ? reason(opening(illness.treatment, 200)) : null;
  const water = waterFirst(c);
  const change = water ? reason(water.first, "warn") : null;
  const withChange = [water ? planChange(c, water.percent) : null, ...(base.actions ?? [])];

  if (kind === "copper") {
    const invertebrates = around.filter(isInvertebrate);
    return {
      ...base,
      verdict: invertebrates.length ? "no" : "maybe",
      headline: invertebrates.length ? s.copper(namesOf(invertebrates)) : s.copperApart,
      reasons: [
        change,
        reason(s.apart),
        ...(record?.cautions ?? []).map((text) => point(text)),
        cure,
      ],
      actions: withChange,
    };
  }

  if (kind === "salt") {
    const harmed = around.filter(isHarmedBySalt);
    const planted = c.design.plants.some((p) => p.count > 0);
    const names = listNames([
      ...harmed.map((x) => pluralName(x.name)),
      ...(planted ? [say.water.yourPlants] : []),
    ]);
    const some = harmed.length > 0 || planted;
    return {
      ...base,
      verdict: some ? "no" : "maybe",
      headline: some ? s.salt(names) : s.saltShort,
      reasons: [change, some && !water ? reason(s.apart) : null, reason(s.saltUse), cure],
      actions: withChange,
    };
  }

  const invertebrates = around.filter(isInvertebrate);
  const delicate = around.filter(isDelicate);
  // "Which medicine for ich", "what should I buy to treat ich": the illness is known, and not what shops have for it.
  const sick = illness && invertebrates.length ? illnessName(illness.name) : null;
  const unnamed = /\b(medic|meds|antibiotic)/.test(name);
  return {
    ...base,
    verdict: unnamed ? "maybe" : "info",
    headline: !unnamed
      ? s.notCovered(name)
      : sick
        ? s.apartFor(sick, namesOf(invertebrates))
        : illness
          ? s.lookFor(illnessName(illness.name))
          : s.which,
    reasons: [
      change,
      invertebrates.length ? reason(s.label(namesOf(invertebrates)), "warn") : null,
      delicate.length ? reason(s.delicate(namesOf(delicate)), "warn") : null,
      illness && unnamed ? reason(medicinesFor(c, illness, around)) : null,
      reason(say.health.noMedicine),
      cure,
      reason(s.apart),
      reason(s.oneAtATime),
    ],
    actions: withChange,
  };
}

const HOW_MUCH = /\b(how (much|many|often)|dos(e|es|age|ing))\b/i;
const MOST_NAMED = 3;
/** One substance under two names. */
const SAME_AS: Readonly<Record<string, RegExp>> = {
  formalin: /formal/i,
  formaldehyde: /formal/i,
};

/** "Does malachite green kill shrimp": every medicine that is made of it counts, and none is recommended. */
export function answerSubstance(c: Context, name: string): Draft {
  const { kb, q, kept } = c;
  const s = say.products;
  const made = kb.products.filter(
    (p) =>
      p.kind === "medicine" &&
      p.active?.some((a) => (SAME_AS[name] ?? new RegExp(name, "i")).test(a)),
  );
  if (!made.length || (name === "copper" && !HOW_MUCH.test(q.raw)))
    return answerMedicine(c, { kind: name === "copper" ? "copper" : "medicine", name });
  // General Cure treats more than the praziquantel in it does.
  const pure = made.filter((p) => p.active?.length === 1);
  const own = pure.length ? pure : made;
  const asked = q.animals.length > 0;
  const { harmed, doubtful } = victimsIn(c, own);
  const treats = [...new Set(own.flatMap((p) => p.treats ?? []))].flatMap((id) => {
    const problem = kb.problemsById.get(id);
    return problem ? [illnessName(problem.name)] : [];
  });
  const [verdict, headline]: [Draft["verdict"], string] = HOW_MUCH.test(q.raw)
    ? ["info", s.dose]
    : harmed
      ? ["no", (asked ? s.harms : s.harmsHere)(name, harmed)]
      : doubtful
        ? ["maybe", s.mayHarm(name, doubtful)]
        : asked
          ? ["maybe", s.noHarmKnown(listNames(q.animals.map((a) => pluralName(a.item.name))))]
          : ["maybe", treats.length ? s.onlyFor(listNames(treats)) : s.onlyOnce];
  const risky = HOW_MUCH.test(q.raw) && harmed;
  return {
    verdict,
    headline,
    reasons: [
      risky ? reason(s.harmsHere(name, harmed), "warn") : null,
      HOW_MUCH.test(q.raw) ? reason(s.doseMedicine) : null,
      reason(s.madeOf(listNames(made.slice(0, MOST_NAMED).map(shortName)))),
      treats.length && !headline.includes(treats[0]) ? reason(s.soldFor(listNames(treats))) : null,
      kept.length > 0 || asked ? reason(say.medicines.apart) : null,
      reason(say.medicines.oneAtATime),
    ],
    actions: made.slice(0, 2).map((item) => ({
      ...openRecord("products", item),
      label: say.actions.open(shortName(item)),
    })),
    sources: made.slice(0, MOST_NAMED).map((item) => sourceOf({ kind: "products", item })),
    followUps: [say.ask.status, say.ask.quarantine, say.ask.waterChange],
    // "What about snails" goes on about the medicine, and is no wish for one.
    about: { products: own.slice(0, 1).map((p) => p.id) },
  };
}

const COPPER = "copper-poisoning";
const REACTION = "medication-reaction";

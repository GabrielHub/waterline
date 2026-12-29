import { advisorCopy as say } from "../../copy/advisor";
import type { Species } from "../../data/schema";
import { listNames, pluralName } from "../../domain/names";
import { isHarmedBySalt, isInvertebrate } from "../../domain/salt";
import { citeProblems, opening, openRecord, point, reason, sourceOf } from "../context";
import type { Context, Draft } from "../context";
import { resolveAnimal } from "../trial";
import { planChange, waterFirst } from "./shared";
import type { Treatment } from "../treatments";

const namesOf = (list: readonly Species[]): string =>
  listNames(list.map((s) => pluralName(s.name)));

const isDelicate = ({ flags }: Species): boolean =>
  flags.includes("medication-sensitive") || flags.includes("scaleless");

/** "Can I use Cupramine with my shrimp": what the library knows about it, and never a dose. */
export function answerMedicine(c: Context, { kind, name }: Treatment): Draft {
  const { q, kb, kept } = c;
  const s = say.medicines;
  const asked = q.animals.map((a) => resolveAnimal(c, a).species);
  const around = [...new Set([...asked, ...kept.map((k) => k.species)])];
  const [illness] = q.problems.filter((p) => p.category === "disease");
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
  const delicate = around.filter((x) => isDelicate(x) && !isInvertebrate(x));
  const unnamed = /\b(medic|meds|antibiotic)/.test(name);
  return {
    ...base,
    verdict: unnamed ? "maybe" : "info",
    headline: unnamed ? s.which : s.notCovered(name),
    reasons: [
      change,
      invertebrates.length ? reason(s.label(namesOf(invertebrates)), "warn") : null,
      delicate.length ? reason(s.delicate(namesOf(delicate)), "warn") : null,
      reason(say.health.noMedicine),
      cure,
      reason(s.apart),
      reason(s.oneAtATime),
    ],
    actions: withChange,
  };
}

const COPPER = "copper-poisoning";
const REACTION = "medication-reaction";

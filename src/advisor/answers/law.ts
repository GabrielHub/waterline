import { advisorCopy as say } from "../../copy/advisor";
import type { Plant, Species } from "../../data/schema";
import { lawOf } from "../../domain/law";
import { listNames, lowerName, pluralName } from "../../domain/names";
import { citeArticles, citeSpecies, openRecord, reason, tidy } from "../context";
import type { Context, Draft } from "../context";
import { membersOf } from "../mentions";
import { resolveAnimal } from "../trial";
import type { Reason } from "../types";
import { citePlants, membersOfPlant, resolvePlant } from "./plants";

const isPlant = (item: Species | Plant): item is Plant => "problems" in item;
const nameOf = (item: Species | Plant): string =>
  isPlant(item) ? lowerName(item.name) : pluralName(item.name);

/** Some places ban or license these. For one plant or animal, with what its record says. */
export function restriction(items: readonly (Species | Plant)[]): Reason {
  const s = say.common;
  const names = listNames(items.map(nameOf));
  const known = items.length === 1 ? lawOf(items[0]).map(tidy).join(" ") : "";
  const rule = items.every(isPlant) ? s.lawPlants : s.lawAnimals;
  return {
    ...reason(s.law(names), "note"),
    detail: [known, rule].filter(Boolean).join(" "),
  };
}

/** As many records as one answer can quote. */
const MOST_QUOTED = 3;

/** "Is water hyacinth legal", "can I keep axolotls in California". */
export function answerLegal(c: Context): Draft {
  const { q, kb } = c;
  const s = say.legal;
  // "Salvinia" is several plants, and the law may name only one of them.
  const named = [
    ...q.animals.flatMap((a) =>
      a.generic ? membersOf(kb, a.text) : [resolveAnimal(c, a).species],
    ),
    ...q.plants.flatMap((p) =>
      p.generic ? membersOfPlant(kb, p.text) : [resolvePlant(c, p).plant],
    ),
  ];
  // Strains such as GloFish are named inside the record of their species.
  const words = q.tokens.filter((w) => w.length > 5);
  const about = named.length
    ? named
    : kb.species.filter((x) =>
        lawOf(x).some((law) => words.some((w) => law.toLowerCase().includes(w))),
      );
  const found = about.filter((x) => lawOf(x).length > 0).slice(0, MOST_QUOTED);
  const shown = found.length ? found : about.slice(0, 1);
  const names = listNames((found.length ? found : about.slice(0, MOST_QUOTED)).map(nameOf));
  return {
    verdict: found.length ? "maybe" : "info",
    headline: found.length ? s.restricted(names) : about.length ? s.none(names) : s.unknown,
    reasons: [
      ...found.map((x) => reason(tidy(lawOf(x).join(" ")))),
      reason(s.check),
      reason(s.release),
    ],
    actions: shown.map((x) => openRecord(isPlant(x) ? "plants" : "species", x)),
    sources: [
      ...citeSpecies(...shown.filter((x): x is Species => !isPlant(x))),
      ...citePlants(...shown.filter(isPlant)),
      ...citeArticles(kb, "buying-responsibly", "rehoming-never-release"),
    ],
    followUps: [say.ask.whatNext, say.ask.whatPlants, say.ask.status],
    about: {
      animals: shown.flatMap((x) => (isPlant(x) ? [] : [{ id: x.id, count: null }])),
      plants: shown.flatMap((x) => (isPlant(x) ? [{ id: x.id, count: null }] : [])),
    },
  };
}

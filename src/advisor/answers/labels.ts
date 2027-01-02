import { advisorCopy as say } from "../../copy/advisor";
import type { Species } from "../../data/schema";
import { listNames, lowerName, pluralName, sentence } from "../../domain/names";
import { shoppingList } from "../../domain/shopping";
import { fmtLength, fmtMoneyRange, fmtRange, fmtVolume } from "../../domain/units";
import { citeArticles, citeProblems, citeSpecies, openRecord, point, reason } from "../context";
import type { Context, Draft } from "../context";
import type { Label } from "../labels";
import { membersOf } from "../mentions";
import { answerCare } from "./keeping";
import { answerMedicine, answerSubstance } from "./medicines";
import { answerGearUnder } from "./products";
import { mostFor, resolveAnimal, suitability } from "../trial";
import type { AdvisorAction, Choice, Reason } from "../types";

const openPlan = (hash: string, label: string = say.actions.openPlan): AdvisorAction => ({
  type: "open-page",
  page: "plan",
  hash,
  label,
});

const choiceOf = (s: Species): Choice => ({
  label: sentence(pluralName(s.name)),
  question: say.ask.add(pluralName(s.name)),
});

/** The best known of a kind, with those that suit this tank first. */
const likely = (c: Context, members: readonly Species[], most = 3): Species[] =>
  members.toSorted((a, b) => suitability(c, b) - suitability(c, a)).slice(0, most);

const ALGAE_EATERS = ["otocinclus", "bristlenose-pleco", "siamese-algae-eater", "nerite-snail"];

const FEEDER_GOLDFISH = "common-goldfish";

/** "Are kuhli loaches scaleless": it decides how careful to be with a medicine. */
function answerScales(c: Context): Draft {
  const s = say.labels;
  const { species } = resolveAnimal(c, c.q.animals[0]);
  const names = pluralName(species.name);
  const has = (flag: Species["flags"][number]): boolean => species.flags.includes(flag);
  return {
    verdict: has("scaleless") ? "yes" : "info",
    headline: has("scaleless")
      ? s.scaleless(names)
      : has("medication-sensitive")
        ? s.delicateScales(names)
        : s.notScaleless(names),
    reasons: [
      has("scaleless") || has("medication-sensitive")
        ? reason(say.medicines.delicate(names))
        : null,
    ],
    actions: [openRecord("species", species)],
    sources: citeSpecies(species),
    followUps: [say.ask.care(names), say.ask.mates(names)],
    about: { animals: [{ id: species.id, count: null }] },
  };
}

/** As many things of one trip as an answer can list. */
const MOST_ITEMS = 8;

/** What is left to buy for this tank, by trip, as on the Plan page. */
export function answerShopping(c: Context): Draft {
  const s = say.cost;
  const { trips, low, high } = shoppingList(c.design, c.kb, c.prefs);
  const left = trips
    .map((trip) => ({ ...trip, items: trip.items.filter((item) => !item.owned) }))
    .filter(({ items }) => items.length > 0);
  return {
    verdict: "info",
    headline: left.length ? s.toBuy(fmtMoneyRange(low, high)) : s.nothingToBuy,
    sections: left.map(({ title, note, items }) => ({
      title,
      points: [
        note ? point(note) : null,
        ...items
          .slice(0, MOST_ITEMS)
          .map(({ label, low: from, high: to }) =>
            reason(s.shoppingItem(label, fmtMoneyRange(from, to))),
          ),
        items.length > MOST_ITEMS ? reason(s.shoppingMore(items.length - MOST_ITEMS)) : null,
      ],
    })),
    actions: [openPlan("shopping", say.actions.openList)],
    sources: citeArticles(c.kb, "what-a-tank-really-costs"),
    followUps: [say.ask.running, say.ask.order, say.ask.whenFish],
  };
}

/** "Does PetSmart sell otos", "where can I buy a pea puffer". */
function answerSold(c: Context): Draft {
  const { species } = resolveAnimal(c, c.q.animals[0]);
  const names = pluralName(species.name);
  const s = say.sold;
  return {
    verdict: species.soldAt === "chain" ? "yes" : species.soldAt ? "maybe" : "info",
    headline: s[species.soldAt ?? "unknown"](names),
    reasons: [
      reason(s.price(names, fmtRange("money", species.priceUsd, c.prefs))),
      reason(s.call),
      point(species.groupNote),
    ],
    actions: [openRecord("species", species)],
    sources: citeSpecies(species),
    followUps: [say.ask.add(names), say.ask.care(names), say.ask.mates(names)],
    about: { animals: [{ id: species.id, count: null }] },
  };
}

export function answerLabel(c: Context, label: Label): Draft {
  const s = say.labels;
  const { kb, prefs } = c;
  const next = [say.ask.whatNext, say.ask.status, say.ask.tasks];
  switch (label.say) {
    case "shopping":
      return answerShopping(c);
    case "sold":
      return answerSold(c);
    case "breeding":
      return answerCare({ ...c, q: { ...c.q, text: "how to breed them" } });
    case "remedy":
      return answerMedicine(c, { kind: "medicine", name: "medicine" });
    case "calendar":
      return {
        verdict: "info",
        headline: say.reminders.calendar,
        reasons: [
          c.sample
            ? reason(say.reminders.sample)
            : c.design.status === "planning"
              ? reason(say.reminders.planned)
              : null,
          reason(say.reminders.how),
          reason(say.reminders.again),
        ],
        actions: [openPlan("jobs", say.actions.openJobs)],
        followUps: [say.ask.tasks, say.ask.waterChange],
        about: { animals: [] },
      };
    case "hermit":
      return {
        verdict: "no",
        headline: s.hermit,
        reasons: [reason(s.hermitHome)],
        choices: likely(c, membersOf(kb, "shrimp"), 2).map(choiceOf),
        followUps: next,
        about: { animals: [] },
      };
    case "cichlids": {
      const mixed = likely(c, membersOf(kb, "malawi cichlid"));
      return {
        verdict: "maybe",
        headline: s.cichlids,
        reasons: [reason(s.cichlidsAbout), reason(s.unknownHint)],
        sources: citeArticles(kb, "african-cichlid-tanks", "reading-shop-labels"),
        choices: mixed.map(choiceOf),
        followUps: next,
        about: { animals: [] },
      };
    }
    case "algaeEater": {
      const big = kb.speciesById.get("chinese-algae-eater");
      const other = ALGAE_EATERS.flatMap((id) => kb.speciesById.get(id) ?? []);
      const fitting = other.filter((x) => mostFor(c, x) > 0);
      return {
        verdict: "maybe",
        headline: s.algaeEater,
        reasons: [
          big
            ? reason(
                s.algaeEaterAbout(fmtLength(big.sizeCm, prefs), fmtVolume(big.minTankL, prefs)),
                "warn",
              )
            : null,
          reason(s.unknownHint),
        ],
        actions: big ? [openRecord("species", big)] : [],
        sources: [...(big ? citeSpecies(big) : []), ...citeArticles(kb, "reading-shop-labels")],
        choices: (fitting.length ? fitting : other).slice(0, 3).map(choiceOf),
        followUps: [say.ask.algae, say.ask.algaeCrew],
        about: { animals: [] },
      };
    }
    case "crab": {
      const crabs = membersOf(kb, "crab");
      const wet = crabs.filter((x) => !x.flags.includes("semi-aquatic"));
      return {
        verdict: "maybe",
        headline: s.crab,
        reasons: [
          reason(s.crabLand, "warn"),
          reason(s.crabWater(listNames(likely(c, wet, 2).map((x) => pluralName(x.name))))),
          reason(s.unknownHint),
        ],
        choices: [...crabs.filter((x) => x.soldAt), ...likely(c, wet, 1)].map(choiceOf),
        followUps: next,
        about: { animals: [] },
      };
    }
    case "caughtOutside":
      return {
        verdict: "no",
        headline: s.caughtOutside,
        reasons: [reason(s.caughtWhy), reason(s.caughtLaw)],
        sources: [
          ...citeProblems(kb, "black-spot-and-eye-grubs"),
          ...citeArticles(kb, "buying-responsibly"),
        ],
        followUps: next,
        about: { animals: [] },
      };
    case "feederFish": {
      const gold = /\b(gold ?fish|comets?)\b/i.test(c.q.raw)
        ? kb.speciesById.get(FEEDER_GOLDFISH)
        : undefined;
      return {
        verdict: "no",
        headline: s.feederFish,
        reasons: [gold ? reason(s.feederGrow(fmtLength(gold.sizeCm, prefs)), "warn") : null],
        sources: [...(gold ? citeSpecies(gold) : []), ...citeArticles(kb, "quarantine-tank")],
        followUps: [say.ask.quarantine, ...next],
        about: { animals: [] },
      };
    }
    case "storageBox":
      return {
        verdict: "maybe",
        headline: s.storageBox,
        reasons: [reason(s.storageFood), reason(s.storageGear)],
        sources: citeArticles(kb, "quarantine-tank"),
        followUps: [say.ask.quarantine, ...next],
        about: { animals: [], materials: [] },
      };
    case "housePlant":
      return {
        verdict: "no",
        headline: s.housePlant(label.name),
        reasons: [reason(s.housePlantWhy), reason(s.housePlantRoots)],
        sources: citeArticles(kb, "shop-plants-that-are-not-water-plants"),
        followUps: [say.ask.whatPlants, ...next],
        about: { animals: [], plants: [] },
      };
    case "scales":
      return answerScales(c);
    case "substance":
      return answerSubstance(c, label.name);
    case "gearUnder":
      return answerGearUnder(c, label.kind, label.most);
    case "carbonOut":
    case "mixing":
    case "peroxide":
    case "planariaRemedy": {
      const m = say.medicines;
      const [verdict, headline, points, ...problems] = (
        {
          carbonOut: ["info", m.carbonOut, [reason(m.carbonBack)], "medication-reaction"],
          mixing: [
            "no",
            m.mixing,
            [reason(m.mixingWhy), reason(say.health.noMedicine)],
            "medication-reaction",
          ],
          peroxide: [
            "maybe",
            m.peroxide,
            [reason(m.peroxideMix, "warn"), reason(m.labelAmount)],
            "hair-algae",
            "black-beard-algae",
          ],
          planariaRemedy: [
            "maybe",
            m.planaria,
            [reason(m.planariaSnails, "warn"), reason(m.planariaLabel)],
            "planaria",
          ],
        } as const
      )[label.say];
      return {
        verdict,
        headline,
        reasons: [...points],
        sources: citeProblems(kb, ...problems),
        followUps: [say.ask.status, say.ask.quarantine, say.ask.waterChange],
      };
    }
    case "unknownAnimal":
      return {
        verdict: "info",
        headline: s.unknownAnimal(label.name),
        reasons: [reason(s.unknownHint)],
        sources: citeArticles(kb, "reading-shop-labels"),
        choices: likely(c, membersOf(kb, label.kind)).map(choiceOf),
        followUps: next,
        about: { animals: [] },
      };
  }
}

const BUYS: ReadonlySet<Context["q"]["intent"]> = new Set<Context["q"]["intent"]>([
  "add",
  "how-many",
  "care",
  "tank",
]);
const COMMON_PLECO = "common-pleco";
const PLECOSTOMUS = /\bplecos?tomus(es)?\b/i;
const BRISTLENOSE = "bristlenose-pleco";
/** The name that shops give to another fish. */
const JULII = /\bjulii\b/i;

/** What a label means, beside the answer about the animal it names. */
export function labelNotes(c: Context): { reasons: Reason[]; choices?: Choice[] } {
  const { q, kb, prefs } = c;
  const s = say.labels;
  const named = (id: string): boolean => q.animals.some((a) => a.item.id === id);
  const [common, small] = [COMMON_PLECO, BRISTLENOSE].map((id) => kb.speciesById.get(id));
  if (common && small && PLECOSTOMUS.test(q.raw) && named(common.id))
    return {
      reasons: [
        reason(s.plecostomus(fmtLength(common.sizeCm, prefs))),
        reason(s.plecoSmall(fmtLength(small.sizeCm, prefs))),
      ],
      choices: [
        {
          label: sentence(lowerName(small.name)),
          question: say.ask.add(`1 ${lowerName(small.name)}`),
        },
      ],
    };
  // The answer is for a small one, which is rarely what the tank labelled "pleco" holds.
  if (
    common &&
    BUYS.has(q.intent) &&
    !c.kept.some((k) => k.species.id.includes("pleco")) &&
    q.animals.some((a) => a.generic && a.text === "pleco")
  )
    return { reasons: [reason(s.pleco(fmtLength(common.sizeCm, prefs)), "warn")] };
  if (JULII.test(q.raw) && q.animals.some((a) => a.item.group === "corydoras"))
    return { reasons: [reason(s.julii)] };
  return { reasons: [] };
}

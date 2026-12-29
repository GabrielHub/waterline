import { advisorCopy as say } from "../../copy/advisor";
import type { Problem, Species } from "../../data/schema";
import { isRiftTank } from "../../domain/compatibility";
import { waterLitres } from "../../domain/geometry";
import { listNames, lowerName, pluralName } from "../../domain/names";
import type { Severity } from "../../domain/types";
import { fmtRange, fmtTemp, fmtVolume } from "../../domain/units";
import { citeArticles, opening, openRecord, point, pointsIn, reason, sourceOf } from "../context";
import type { Context, Draft } from "../context";
import { clean } from "../language";
import { SHOCK_ID } from "../understand";
import { findPassages, findProblems, GASPING, ON_ITS_SIDE, SAME_QUESTION } from "../retrieve";
import type { ProblemMatch } from "../retrieve";
import type { AdvisorAction, Choice, Reason } from "../types";
import { answerGeneral } from "./library";
import { planChange, toxinsKnown, waterFirst } from "./shared";
import { addPick, pickAnimals } from "./suggest";

/* ------------------------------------------------------ what it could be */

/** Problems of one kind of animal, named after it: "shrimp failed molt", "goldfish ulcer disease". */
const PARTICULAR =
  /\b(shrimps?|crayfish|crustaceans?|snails?|goldfish|koi|carp|guppy|gourami|tetra|malawi|cichlids?)\b/;
const SHELLED = /\b(shrimps?|crayfish|crustaceans?|snails?|shell|molt)\b/;
const PLANT_WORDS = /\b(plants?|lea(f|ves)|stems?|roots?|moss|carpet|melt\w*)\b/;
const ANIMAL_WORDS =
  /\b(fish|fins?|tetras?|shrimps?|snails?|corys?|corydoras|betta|gills?|scales?|belly|eyes?|breath\w*|swim\w*|eat\w*|animals?)\b/;

const isAboutPlants = ({ text, animals, plants }: Context["q"]): boolean =>
  (PLANT_WORDS.test(text) || plants.length > 0) && !animals.length && !ANIMAL_WORDS.test(text);

/** How well a problem fits who is ill, on top of how well it fits the description. */
function relevance(c: Context, { name, category, aliases }: Problem): number {
  const { text, animals } = c.q;
  const plantProblem = category === "plant-deficiency" || category === "algae";
  if (isAboutPlants(c.q)) return plantProblem || category === "pest" ? 1.1 : 0.5;
  const names = `${name} ${aliases.join(" ")}`.toLowerCase();
  // Ich and most other illnesses are illnesses of fish.
  const onlyShelled = animals.length > 0 && animals.every((a) => a.item.kind !== "fish");
  if (onlyShelled && ILLNESS.has(category) && !SHELLED.test(names)) return 0.4;
  if (
    category === "pest" &&
    /\bplants?\b/.test(names) &&
    (animals.length > 0 || /\bfish\b/.test(text))
  )
    return 0.4;
  const particular = PARTICULAR.exec(names)?.[0];
  if (particular && !/\bfish\b/.test(names)) {
    const word = particular.replace(/s$/, "");
    const asked = text.includes(word) || animals.some((a) => describes(a.item, word));
    // Without a word about who is ill, the animals in the tank are the likely ones.
    const lives = !animals.length && c.kept.some((k) => describes(k.species, word));
    if (!asked) return lives ? 0.75 : 0.3;
  }
  if (plantProblem && !PLANT_WORDS.test(text) && (ANIMAL_WORDS.test(text) || animals.length))
    return 0.4;
  const fishIll = /\bfish\b/.test(text) || animals.some((a) => a.item.kind === "fish");
  if (fishIll && category === "pest") return 0.6;
  return 1;
}

const describes = (s: Species, word: string): boolean =>
  s.kind === word || s.group === word || s.name.toLowerCase().includes(word);

const WHITE_MOUTH =
  /\b(white|cotton\w*|fuzz\w*|fluff\w*|fung\w*) (\w+ ){0,5}(mouth|lips?)\b|\b(mouth|lips?) (\w+ ){0,3}(white|cotton\w*|fuzz\w*|fluff\w*|fung\w*)\b/;
/** Fish get ich. White bits on a shrimp are something that lives on its shell. */
const WHITE_BITS =
  /\bwhite (\w+ )?(dots?|spots?|specks?|fuzz|fluff|tufts?|cotton|bits|stuff|things)\b/;
const WHITE_EYE =
  /\b(white|cloudy|milky|foggy|grey|gray|film\w*|haz[ey]) (\w+ ){0,4}eyes?\b|\beyes? (\w+ ){0,3}(white|cloudy|milky|foggy|grey|gray|filmy)\b/;
const BLOATED =
  /\b(bloat\w*|swollen|swell\w*|stringy|(big|fat|round|huge) (belly|stomach|tummy)|constipat\w*)\b/;

/** What the tank and the urgency add to a match: poisoning goes up while the filter is young or the last test showed it. */
function likelihood(c: Context, { id }: Problem): number {
  const { ammonia = 0, nitrite = 0 } = c.test ?? {};
  if (id === "ammonia-poisoning" && ammonia > 0) return 0.25;
  if (id === "nitrite-poisoning" && nitrite > 0) return 0.25;
  // Fish at the surface need air before anything else, whatever brought them there.
  if (id === "gasping-at-surface" && c.q.text.search(GASPING) >= 0) return 0.3;
  const young = c.design.status === "cycling";
  if (
    young &&
    id === "bacterial-bloom" &&
    /\b(cloudy|milky|white|foggy|hazy|murky)\b/.test(c.q.text)
  )
    return 0.2;
  return young && (id === "new-tank-syndrome" || id === "ammonia-poisoning") ? 0.1 : 0;
}

const ON_WOOD = /\b(\w*wood|roots?|branch\w*|logs?)\b/;

/** Signs that settle it, whatever loose word such as "lump" or "stringy poo" stands beside them. */
function settledBySigns(c: Context): string | null {
  // In a tank of rift lake cichlids, a swollen belly is bloat until shown otherwise.
  const { animals, text } = c.q;
  if (
    animals.length &&
    animals.every((a) => a.item.group.includes("shrimp")) &&
    WHITE_BITS.test(text) &&
    !ON_WOOD.test(text)
  )
    return "shrimp-vorticella";
  if (BLOATED.test(c.q.text) && isRiftTank(c.kept.map((k) => k.species))) return "malawi-bloat";
  if (WHITE_EYE.test(text)) return "cloudy-eye";
  return WHITE_MOUTH.test(text) ? "columnaris" : null;
}

function candidates(c: Context, only?: Problem["category"]): ProblemMatch[] {
  const settled = c.kb.problemsById.get((!only && settledBySigns(c)) || "");
  if (settled) return [{ problem: settled, score: 0.9 }];
  // "Brown spots" is a name for an illness of shrimp, but not on a fern.
  const named = c.q.problems.filter((p) =>
    only ? p.category === only : !(isAboutPlants(c.q) && ILLNESS.has(p.category)),
  );
  // "My neon tetra is pale" must not lead to neon tetra disease because of the name.
  const described = c.q.animals
    .filter((a) => !a.generic)
    .reduce((t, a) => t.replace(a.text, a.item.kind), c.q.text);
  const co2 =
    c.design.equipment.co2 === "injected" || /\b(co2|carbon dioxide)\b/.test(c.q.typed ?? c.q.text);
  const found = findProblems(c.kb, described, 12)
    .filter(({ problem }) => co2 || !problem.id.startsWith("co2-"))
    .filter(({ problem }) => (!only || problem.category === only) && !named.includes(problem))
    .map(({ problem, score }) => ({
      problem,
      score: score * relevance(c, problem) + likelihood(c, problem),
    }))
    .sort((a, b) => b.score - a.score);
  // A name in the question settles it, unless it is only a loose word such as "algae".
  return [...named.map((problem) => ({ problem, score: 1 })), ...found];
}

/* ------------------------------------------------------------- answers */

/** Medicine and salt come after the steps that can do no harm. Only the instruction counts, not its explanation. */
const RISKY = /^treat\b|\b(salt|peroxide)\b/i;
const isRisky = (step: Reason): boolean => RISKY.test(step.text);
const URGENT = /\b(gasp\w*|dying|die|died|dead|sick|ill|not (eating|moving|swimming)|bleeding)\b/;
/** Tells what the reader's own animal does, so a guide about the subject is no answer. */
const OWN_ANIMAL =
  /^((help|hi|hey|so|and|but|now) )*(my|our|one of (my|our|the)|some of (my|our|the)|a few of (my|our|the))\b/;
/** Signs that cannot wait, however slow the likeliest problem usually is. */
const EMERGENCY = new RegExp(
  `\\b(dying|dead at once|bleeding|upside down)\\b|${GASPING.source}|${ON_ITS_SIDE.source}`,
);
export const ILLNESS: ReadonlySet<Problem["category"]> = new Set<Problem["category"]>([
  "disease",
  "parasite",
]);
/** Named after what you see, such as "gasping at the surface", so the name is no diagnosis. */
const SEEN: ReadonlySet<Problem["category"]> = new Set<Problem["category"]>([
  "behaviour",
  "equipment",
  "pest",
]);
/** Below this the description fits nothing in particular. */
const SURE = 0.42;
/** A runner-up this close means the description fits several problems equally well. */
const TIE = 0.92;

const VET = /\b(vets?|veterinary help)\b/i;
/** The start of a sentence that says when to call a vet, and not only what one can do. */
const WHEN = /^(if|when|once|with|see|ask|get|seek|contact|speak|small|deep)\b/i;

/** Advice about gear or animals, for a record that has to serve every tank. */
const ABOUT_CO2 = /^((turn|switch|shut) off (the )?co2\b|if (you inject co2|co2 is injected)\b)/i;
const ABOUT_GOLDFISH = /^for goldfish\b/i;

/** Leaves out what cannot be done in this tank, such as turning off CO2 that nobody injects. */
function appliesHere(c: Context, advice: string): boolean {
  const { text, typed = text, animals } = c.q;
  if (ABOUT_CO2.test(advice))
    return c.design.equipment.co2 === "injected" || /\b(co2|carbon dioxide|cylinder)\b/.test(typed);
  if (ABOUT_GOLDFISH.test(advice))
    return [...animals.map((a) => a.item), ...c.kept.map((k) => k.species)].some((s) =>
      describes(s, "goldfish"),
    );
  return true;
}

/** What the record of a problem says, sorted by when it is needed. */
function adviceOf(c: Context, problem: Problem) {
  const s = say.health;
  const here = (r: Reason): boolean => appliesHere(c, r.text);
  const steps = problem.firstSteps.map((text) => point(text)).filter(here);
  const treatment = pointsIn(problem.treatment).filter(here);
  const callsVet = ({ text, detail = "" }: Reason): boolean =>
    WHEN.test(text) && VET.test(`${text} ${detail}`);
  const cases = [...treatment, ...problem.cautions.map((text) => point(text))].filter(callsVet);
  const isAnimal = ILLNESS.has(problem.category) || problem.category === "behaviour";
  const now =
    (isAnimal || c.q.animals.length > 0 || ANIMAL_WORDS.test(c.q.text)) && EMERGENCY.test(c.q.text);
  const soon = now || problem.urgency === "act-today";
  // "Act now" and "act today" carry the same marks in the answers about water tests.
  const severity: Severity | undefined = now ? "stop" : soon ? "warn" : undefined;
  // A record that already sends the reader to a vet needs no second line about it.
  const told = steps.some(({ text }) => VET.test(text)) || (!soon && cases.length > 0);
  return {
    isAnimal,
    severity,
    when: s.when[now ? "now" : problem.urgency],
    steps: [...steps].sort((a, b) => Number(isRisky(a)) - Number(isRisky(b))),
    why: { title: s.why, points: pointsIn(opening(problem.cause, 260)).slice(0, 3) },
    next: { title: s.next, points: treatment.filter((t) => !callsVet(t)).slice(0, 3) },
    vet: {
      title: s.seeVet,
      points: [isAnimal && !told ? reason(soon ? s.vetSoon : s.vet) : null, ...cases.slice(0, 2)],
    },
  };
}

/** The warnings that go with the steps: what can kill, and what touches something in this tank. */
function cautionsFor(c: Context, { cautions }: Problem): Reason[] {
  const kept = c.kept.map((k) => k.species);
  const touches = (text: string): boolean => {
    const lower = text.toLowerCase();
    return kept.some(
      (s) =>
        // Nearly every caution mentions fish, so only the other kinds say something about this tank.
        (s.kind !== "fish" && lower.includes(s.kind)) ||
        lower.includes(s.group.replace(/-/g, " ").replace(/s$/, "")) ||
        (s.kind !== "fish" && lower.includes("invertebrate")),
    );
  };
  const isGrave = (text: string): boolean => /\b(kills?|never|dangerous)\b/i.test(text);
  const weight = (text: string): number => 2 * Number(touches(text)) + Number(isGrave(text));
  return cautions
    .filter((text) => !(VET.test(text) && WHEN.test(text)))
    .sort((a, b) => weight(b) - weight(a))
    .filter((text, index) => index === 0 || touches(text))
    .slice(0, 2)
    .map((text) => point(text, isGrave(text) ? "warn" : "note"));
}

/** The question uses the name itself. "White spots" only describes ich, so there the answer is still a guess. */
const isNamed = ({ q }: Context, { name }: Problem): boolean =>
  q.text.includes(clean(lowerName(name)));

const EATING = /\b(eats?|eaters?|graz\w*)\b/;

/** The name of a problem is enough of a question: "Filter stopped working". */
const askAbout = ({ name }: Problem): Choice => {
  const short = name.replace(/\s*\(.*\)/, "");
  return { label: short, question: short };
};

/** "I got a shock from the tank": the person comes first, and nobody may reach into this water. */
function answerShock(c: Context, problem: Problem): Draft {
  const s = say.health;
  const [first, ...later] = problem.firstSteps.map((text) => point(text));
  return {
    ...answerProblem(c, problem, []),
    severity: "stop",
    headline: s.shock,
    steps: [first, reason(s.shockPower), ...later],
    sources: [
      sourceOf({ kind: "problems", item: problem }),
      ...citeArticles(c.kb, "electrical-safety-and-drip-loops"),
    ],
    followUps: [],
  };
}

/** An ill axolotl or frog. What helps a fish can kill it, so it gets no fish illness and no fish medicine. */
function answerAmphibian(c: Context, ill: readonly Species[]): Draft {
  const s = say.health;
  const { kb, prefs, design } = c;
  const low = Math.max(...ill.map((x) => x.tempC[0]));
  const high = Math.min(...ill.map((x) => x.tempC[1]));
  const { tempC } = design.water;
  const urgent = waterFirst(c);
  const article = kb.articlesById.get("axolotls-and-aquatic-frogs");
  const signs = article?.sections.find((x) => /health/.test(x.heading))?.body ?? "";
  return {
    verdict: "info",
    severity: "warn",
    headline: s.amphibian,
    steps: [
      urgent ? reason(urgent.first, "warn") : null,
      urgent?.then ? reason(urgent.then) : null,
      tempC > high || tempC < low
        ? reason(s.amphibianCool(fmtTemp(tempC, prefs), fmtRange("temp", [low, high], prefs)))
        : null,
      reason(s.addAir),
      reason(s.amphibianMedicine),
    ],
    reasons: pointsIn(signs).filter(({ text }) => /\b(watch for|vet|medicines?)\b/i.test(text)),
    actions: [
      urgent ? planChange(c, urgent.percent) : null,
      ...ill.slice(0, 1).map((x) => openRecord("species", x)),
    ],
    sources: citeArticles(kb, "axolotls-and-aquatic-frogs", "reading-test-results"),
    followUps: [say.ask.waterChange, say.ask.status, say.ask.tasks],
  };
}

export function answerHealth(c: Context): Draft {
  const { q, kb } = c;
  const who = q.animals.map((a) => a.item);
  const own = who.length ? who : c.kept.map((k) => k.species);
  const amphibians = own.filter((x) => x.kind === "amphibian");
  const aboutGear = q.problems.some((p) => p.category === "equipment" || p.category === "pest");
  if (amphibians.length && amphibians.length === own.length && !aboutGear && !isAboutPlants(q))
    return answerAmphibian(c, amphibians);
  if (q.linked && q.problems[0]?.id === SHOCK_ID) return answerShock(c, q.problems[0]);
  const [best, ...others] = candidates(c);
  const certain = best !== undefined && q.problems.includes(best.problem);
  const plantOnly = isAboutPlants(q);
  // A wrong guess about a plant does no harm, so the closest match stands and the others are offered beside it.
  const tied = !certain && !plantOnly && others.some((o) => o.score > (best?.score ?? 0) * TIE);
  if (!best || best.score < SURE || tied) {
    if (plantOnly) return answerGeneral(c);
    // Animals in trouble get the first steps, whatever an article has to say about the cause.
    const [article] =
      URGENT.test(q.text) || OWN_ANIMAL.test(q.text) ? [] : findPassages(kb, q.text, { limit: 1 });
    return article && article.asked >= SAME_QUESTION
      ? answerGeneral(c)
      : firstAid(c, best ? [best, ...others] : [], tied);
  }

  const near = isNamed(c, best.problem) ? [] : others.filter((o) => o.score > best.score * 0.6);
  return answerProblem(c, best.problem, near);
}

/** What to do about one problem: the steps first, then why it happens, and when to call a vet. */
function answerProblem(c: Context, problem: Problem, others: readonly ProblemMatch[]): Draft {
  const { q, kb } = c;
  const s = say.health;
  const asks = q.after ?? q.text;
  const name = lowerName(problem.name);
  const isAlgae = problem.category === "algae";
  const certain = q.problems.includes(problem);
  const { isAnimal, severity, steps, when, why, next, vet } = adviceOf(c, problem);
  const { lightHours } = c.design.equipment;
  const base = {
    verdict: "info" as const,
    sources: [
      sourceOf({ kind: "problems", item: problem }),
      ...citeArticles(
        kb,
        ...(isAnimal ? ["fish-first-aid", "stress-signs"] : []),
        ...(isAlgae ? ["photoperiod-and-timers"] : []),
      ),
    ],
    actions: [
      isAlgae && lightHours > MOST_LIGHT_HOURS ? dimTo(MOST_LIGHT_HOURS) : null,
      openRecord("problems", problem),
    ],
    followUps: isAnimal
      ? [say.ask.quarantine, say.ask.waterChange, say.ask.status]
      : isAlgae
        ? [say.ask.algaeCrew, say.ask.light, say.ask.waterChange]
        : [say.ask.waterChange, say.ask.tasks, say.ask.status],
    choices: others.slice(0, 3).map((o) => askAbout(o.problem)),
    about: { problems: [problem.id] },
  };
  const doNow = { title: s.doNow, points: steps, numbered: true };

  const eaters = pointsIn(`${problem.prevention} ${problem.treatment}`).filter(({ text }) =>
    EATING.test(text),
  );
  if (isAlgae && EATING.test(asks) && eaters.length)
    return {
      ...base,
      headline: eaters[0].text,
      reasons: eaters.slice(1),
      sections: [doNow, why],
    };
  // Ammonia or nitrite in the last test decides how much water to change today, whatever the illness is.
  const urgent = isAnimal || TOXIC.has(problem.id) ? waterFirst(c) : null;
  const water = urgent && [reason(urgent.first, "warn"), urgent.then ? reason(urgent.then) : null];
  const waterNow = { actions: [urgent ? planChange(c, urgent.percent) : null, ...base.actions] };
  const told = [
    ...pointsIn(problem.treatment),
    ...steps,
    ...pointsIn(problem.cause),
    ...problem.cautions.map((text) => point(text)),
  ];
  if (q.after && certain) {
    const reply = goingOn(c, problem);
    if (reply)
      return {
        ...base,
        ...waterNow,
        severity: reply.settled ? undefined : severity,
        headline: reply.headline,
        steps: reply.settled ? [] : [...(water ?? []), ...steps.slice(reply.said ? 1 : 0)],
        reasons: cautionsFor(c, problem),
        sections: reply.settled ? [why] : [why, vet],
      };
    const answers = ASKED_AFTER.find(([pattern]) => pattern.test(asks))?.slice(1) ?? [];
    const [found] = answers.flatMap((a) =>
      told.filter((p) => a.test(`${p.text} ${p.detail ?? ""}`)),
    );
    // "Should I change the water", "how long does it take", "what medicine": the record has a sentence about it.
    if (found && !(urgent && CHANGES_WATER.test(found.text)))
      return {
        ...base,
        ...waterNow,
        severity,
        headline: found.text,
        reasons: [
          ...(water ?? []),
          found.detail ? reason(found.detail) : null,
          ...cautionsFor(c, problem),
        ],
        sections: [doNow, vet],
      };
    // Nothing in the record calls for medicine, so the cause comes first.
    if ((MEDICINE.test(asks) || /\bsalt\b/.test(asks)) && !ILLNESS.has(problem.category))
      return { ...base, ...waterNow, severity, headline: s.noMedicine, sections: [doNow, vet] };
    if (
      /\b(die|dying|survive|live|make it|recover|get better|pull through|be ok(ay)?|be fine|be alright|deadly|fatal|lethal|go away|on (its|his|her|their) own|by itself|clear up)\b/.test(
        asks,
      )
    )
      return {
        ...base,
        ...waterNow,
        severity,
        headline: s.outlook[severity ? "act-today" : problem.urgency],
        steps: [...(water ?? []), ...steps],
        reasons: cautionsFor(c, problem),
        sections: [why, next, vet],
      };
  }
  if (/\b(contagious|infectious|spread(s|ing)?|catch(ing)?)\b/.test(asks))
    return {
      ...base,
      headline: ILLNESS.has(problem.category) ? s.spreads : s.spreadsNot,
      reasons: why.points,
      sections: [doNow, vet],
    };
  if (
    /^(is|are|does|do|can|will)\b.*\b(bad|harm(ful)?|dangerous|hurt|kill|safe|toxic)\b(?! (treatment|medicine|way|cure))/.test(
      asks,
    )
  )
    return {
      ...base,
      severity,
      headline: s.harm[problem.urgency],
      steps,
      reasons: cautionsFor(c, problem),
      sections: [why, next, vet],
    };
  if (/\b(prevent|avoid|stop .* (coming|happening)|come back)\b/.test(asks)) {
    const [{ text }, ...rest] = pointsIn(problem.prevention);
    return { ...base, headline: text, reasons: rest.slice(0, 4), sections: [why] };
  }
  if (
    /^(what (is|are|causes|caused)|why|whats|how did|how do (they|fish) (get|catch)|where (did|do|does))\b/.test(
      asks,
    ) &&
    certain
  ) {
    const [{ text, detail }, ...rest] = why.points;
    return {
      ...base,
      headline: text,
      reasons: [
        detail ? reason(detail) : null,
        ...rest,
        reason(s.signs(listNames(problem.signs, 5))),
      ],
      sections: [doNow, vet],
    };
  }
  return {
    ...base,
    ...waterNow,
    severity,
    headline:
      isNamed(c, problem) || SEEN.has(problem.category)
        ? s.act(name, when)
        : s.looksLike(name, when),
    steps: water ? [...water, ...steps.filter(({ text }) => !CHANGES_WATER.test(text))] : steps,
    reasons: [
      urgent && !TOXIC.has(problem.id) ? reason(say.animals.toxins(toxinsKnown(c)) + ".") : null,
      ...cautionsFor(c, problem),
    ],
    sections: [why, next, vet],
  };
}

/** What looks alarming and harms nobody. */
const HARMLESS: ReadonlySet<string> = new Set([
  "white-fuzz-on-wood",
  "harmless-flatworms",
  "copepods-cyclops",
  "seed-shrimp",
  "springtails",
  "detritus-worms",
  "malaysian-trumpet-snails",
  "pest-snail-outbreak",
  "freshwater-limpets",
  "tannin-stained-water",
  "diatoms-brown-algae",
  "green-spot-algae",
  "java-fern-black-spots",
  "microbubble-haze",
]);
const WATCHING = /\b(watch the|look at the wound|if it breathes)\b/i;

/**
 * What people ask next about a problem, and no sentence of its record says as such: what to do, whether it can wait,
 * what to watch for, whether to treat them all. `said` tells that the headline is the first step already, `settled`
 * that nothing has to be done.
 */
function goingOn(
  c: Context,
  problem: Problem,
): { headline: string; said?: boolean; settled?: boolean } | null {
  const s = say.health;
  const { meaning } = c.q;
  const asks = c.q.after ?? "";
  const { severity, steps, vet } = adviceOf(c, problem);
  if (meaning === "what-now" && steps[0]) return { headline: steps[0].text, said: true };
  if (meaning === "how-urgent")
    return {
      headline: s.urgent[severity === "stop" ? "now" : problem.urgency],
      settled: problem.urgency === "watch",
    };
  if (HARMLESS.has(problem.id) && (meaning === "harmful" || ASKS_HARM.test(asks)))
    return { headline: s.harmless, settled: true };
  if (meaning === "harmful") return { headline: s.harm[problem.urgency] };
  if (meaning === "get-rid") {
    const does = steps.find(({ text }) => !LOOKS_FIRST.test(text));
    if (does) return { headline: does.text };
  }
  if (meaning === "watch-for") {
    const told = [...pointsIn(problem.treatment), ...steps].findLast(({ text }) =>
      WATCHING.test(text),
    );
    const call = vet.points.find((p) => p && WATCHING.test(p.text));
    return {
      headline: call?.text ?? told?.text ?? s.watchFor(listNames(problem.signs, 4)),
    };
  }
  if (meaning === "treat-all" && ILLNESS.has(problem.category))
    return { headline: problem.category === "parasite" ? s.treatAll : s.treatOne };
  if (EATING.test(asks)) {
    const who = c.q.animals.map((a) => a.item.kind);
    const eaters = pointsIn(
      `${problem.firstSteps.join(" ")} ${problem.treatment} ${problem.prevention}`,
    ).flatMap(({ text, detail }) => [text, detail].filter((x) => x && EATERS.test(x)));
    const named = eaters.find((text) => who.some((kind) => text?.toLowerCase().includes(kind)));
    const found = named ?? eaters[0];
    if (found) return { headline: found, settled: problem.urgency === "watch" };
  }
  return null;
}
/** A step that finds something out and changes nothing yet. */
const LOOKS_FIRST = /^(check|test|look|note|read|rule|see|find)\b/i;
const EATERS = /\beats?\b/i;
const ASKS_HARM =
  /\b(bad|harm\w*|dangerous|danger|hurt\w*|kill\w*|safe|toxic|poison\w*|worry|worried|problem)\b/;

/** Asks for something to put in the water. */
const MEDICINE = /\b(medicines?|medications?|meds|drugs?|dose|buy)\b|\bwhat (treatment|cure)\b/;
/** What people ask next about a problem, and the sentences of its record that answer it, the best kind first. */
const ASKED_AFTER: readonly (readonly RegExp[])[] = [
  [
    /\bhow (long|soon|quick\w*)\b|\bwhen (will|does|is)\b/,
    /\b(\d+|a|an|one|two|three|four|five|six|few|several) (to (a few |\w+ )?)?(hours?|days?|weeks?|months?)\b/i,
  ],
  [
    /\b(temp\w*|heat\w*|warm\w*)\b/,
    /\braise the temperature\b|\bheat treatment\b/i,
    /\b(temperature|heater|warm\w*)\b/i,
  ],
  [/\b(feed\w*|food|eat)\b/, /\b(feed\w*|food|fast)\b/i],
  [/\b(isolate|separate|quarantine|move)\b/, /\b(isolate|separate|quarantine|hospital|move)\b/i],
  [/\bchang\w*\b.*\b(water|it)\b|\bwater\b.*\bchang/, /\bchange\b.*\bwater\b|\bwater changes?\b/i],
  [
    MEDICINE,
    /\b(antibiotics?|praziquantel|levamisole|fenbendazole|metronidazole|copper|formalin|malachite|antibacterial|antifungal|epsom)\b/i,
    /\b(medic\w+|dose|salt|drugs?)\b/i,
    /\b(treat(ed|ment)?|heal|wait|clears?)\b/i,
  ],
];

const TOXIC: ReadonlySet<string> = new Set(["ammonia-poisoning", "nitrite-poisoning"]);
/** A step of a record that gives an amount of its own. */
const CHANGES_WATER = /\bchange (about |around |up to )?(\d|half|a (third|quarter))/i;

/** Something is wrong, but the description does not say what, or fits several things. */
function firstAid(c: Context, matches: readonly ProblemMatch[], tied: boolean): Draft {
  const s = say.health;
  const near = matches.filter((m) => m.score > 0.3).slice(0, 3);
  // "The water smells bad" is about the tank, so a vet and medicine have no part in it.
  const ill = c.q.animals.length > 0 || ANIMAL_WORDS.test(c.q.text) || URGENT.test(c.q.text);
  const urgent = waterFirst(c);
  if (urgent)
    return {
      verdict: "info",
      severity: urgent.percent === 50 || urgent.trapped ? "stop" : "warn",
      headline: s.known(toxinsKnown(c)),
      steps: [
        /^(one|many)-died$/.test(c.q.meaning ?? "") ? reason(s.takeOut) : null,
        reason(urgent.first),
        urgent.then ? reason(urgent.then) : null,
        reason(s.addAir),
        reason(urgent.percent === 25 ? say.water.feedLessNow : say.water.feedNothing),
        reason(say.water.retestDaily),
      ],
      reasons: [ill ? reason(s.noMedicine, "warn") : null, reason(s.describe)],
      sections: [{ title: s.seeVet, points: [ill ? reason(s.vet) : null] }],
      actions: [planChange(c, urgent.percent)],
      sources: citeArticles(c.kb, "ammonia-toxicity", "fish-first-aid", "reading-test-results"),
      followUps: [say.ask.waterChange, say.ask.whenFish, say.ask.status],
      choices: near.map((m) => askAbout(m.problem)),
    };
  return {
    verdict: "info",
    severity: ill && EMERGENCY.test(c.q.text) ? "stop" : undefined,
    headline: MEDICINE.test(c.q.after ?? "") ? s.noMedicine : tied ? s.several : s.unclear,
    steps: [
      reason(s.testFirst),
      reason(s.addAir),
      { text: s.changeSome(fmtVolume(waterLitres(c.design) * 0.25, c.prefs)), detail: s.changeWhy },
    ],
    reasons: [ill ? reason(s.noMedicine, "warn") : null, tied ? null : reason(s.describe)],
    sections: [{ title: s.seeVet, points: [ill ? reason(s.vet) : null] }],
    sources: citeArticles(c.kb, "fish-first-aid", "stress-signs", "reading-test-results"),
    followUps: [say.ask.waterChange, say.ask.quarantine, say.ask.status],
    choices: near.map((m) => askAbout(m.problem)),
  };
}

/* --------------------------------------------------------------- algae */

/** The day that starves algae for a few weeks, and the longest that keeps them away afterwards. */
const ALGAE_LIGHT_HOURS = 6;
const MOST_LIGHT_HOURS = 8;

const dimTo = (lightHours: number): AdvisorAction => ({
  type: "set-equipment",
  patch: { lightHours },
  label: say.actions.lightHours(lightHours),
});

/** Words that tell one kind of algae from another. */
const ALGAE_LOOKS =
  /\b(green|brown|black|red|blue|grey|white|hair\w*|threads?|strings?|slim\w*|spots?|dots?|dust\w*|tufts?|beard|fuzz\w*|fluff\w*|film|smell\w*|cloud\w*|brush|antlers?|balls?|sheets?|carpet)\b/;

export function answerAlgae(c: Context): Draft {
  const { design, kb } = c;
  const s = say.algae;
  const [best, ...others] = candidates(c, "algae");
  const described = c.q.problems.length > 0 || ALGAE_LOOKS.test(c.q.text);
  if (best && best.score >= SURE && described)
    return answerProblem(c, best.problem, isNamed(c, best.problem) ? [] : others);

  const { equipment, water, plantLevel } = design;
  const { lightHours, lightLevel, co2 } = equipment;
  const asksHarm =
    /\bgood or bad\b|\b(bad|harm(ful)?|dangerous|hurt|kill|toxic) (for )?(my |the )?(fish|shrimps?|snails?|animals?|plants?)\b/;
  const eaters = pickAnimals(c, { algae: true }, { limit: 2 });
  return {
    verdict: "info",
    headline: asksHarm.test(c.q.text)
      ? s.harmless
      : /\blights?\b/.test(c.q.text) && lightHours > ALGAE_LIGHT_HOURS
        ? s.lessLight(ALGAE_LIGHT_HOURS, lightHours)
        : s.headline,
    steps: [
      lightHours > ALGAE_LIGHT_HOURS ? reason(s.lessLight(ALGAE_LIGHT_HOURS, lightHours)) : null,
      reason(s.clean),
      point(s.lessFood),
      plantLevel === "none" || plantLevel === "light" ? point(s.morePlants) : null,
    ],
    reasons: [
      lightLevel === "high" && co2 !== "injected" ? reason(say.light.algaeRisk, "warn") : null,
      c.test?.nitrate !== undefined && c.test.nitrate > 40
        ? reason(say.water.nitrate(say.water.ppm(c.test.nitrate), 40), "warn")
        : null,
      water.tapNitrate >= 20 ? reason(say.water.tapNitrate(water.tapNitrate)) : null,
      eaters.length
        ? reason(s.eaters(listNames(eaters.map((e) => pluralName(e.species.name)))))
        : null,
    ],
    actions: [
      lightHours > ALGAE_LIGHT_HOURS ? dimTo(ALGAE_LIGHT_HOURS) : null,
      ...eaters.map((e) => addPick(e)),
    ],
    sources: citeArticles(kb, "photoperiod-and-timers", "nitrate-targets"),
    followUps: [say.ask.algaeCrew, say.ask.light, say.ask.floating],
    choices: s.looks.flatMap(({ label, id }) => {
      const problem = kb.problemsById.get(id);
      return problem ? [{ label, question: askAbout(problem).question }] : [];
    }),
  };
}

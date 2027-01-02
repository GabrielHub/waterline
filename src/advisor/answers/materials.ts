import { advisorCopy as say } from "../../copy/advisor";
import type { Material, Species } from "../../data/schema";
import { bedEstimate } from "../../domain/calculators";
import { substrateOf } from "../../domain/chemistry";
import { checkTank, parameterWindow, ruleOf } from "../../domain/compatibility";
import { bedLitres } from "../../domain/geometry";
import { listNames, lowerName, pluralName } from "../../domain/names";
import { CAP_ID, DIRT_ID } from "../../domain/substrate";
import type { TankDesign } from "../../domain/types";
import { fmt, fmtLength, fmtMoneyRange, fmtRange, fmtVolume, fmtWeight } from "../../domain/units";
import { movedBy } from "../../domain/water";
import {
  citeArticles,
  citeSpecies,
  issueReason,
  opening,
  openRecord,
  pointsIn,
  reason,
  sourceOf,
} from "../context";
import type { Context, Draft } from "../context";
import { SHAPED } from "../intent";
import { resolveAnimal } from "../trial";
import type { AdvisorAction, AnswerSource, Reason } from "../types";
import { answerWalstad } from "./walstad";

/** "Natural fine gravel, 2 to 5 mm" is "natural fine gravel" in a sentence. */
const nameOf = (m: Material): string => lowerName(m.name.split(",")[0]);
/** "Gypsum, alabaster and selenite" is one record, but the question names one of them. */
const nameAsked = (m: Material, text: string): string =>
  (/, \D/.test(m.name) &&
    m.name
      .toLowerCase()
      .split(/, | and /)
      .find((part) => text.includes(part))) ||
  nameOf(m);

/** The bed in the plan. Older designs name it in general words, for example "aqua-soil". */
export function bedOf(c: Pick<Context, "design" | "kb">): Material | undefined {
  const words = c.design.substrateId.split("-");
  return (
    substrateOf(c.design, c.kb) ??
    c.kb.materials.find(
      (m) => m.type === "substrate" && words.every((w) => m.id.split("-").includes(w)),
    )
  );
}

const citeMaterials = (...items: readonly Material[]): AnswerSource[] =>
  items.map((item) => sourceOf({ kind: "materials", item }));

/* ------------------------------------------------------------- objects */

/** What everyday objects are usually made of, in words the library knows. */
const MADE_OF: readonly (readonly [RegExp, string])[] = [
  [/\b(flower ?pot|clay pot|terra ?cotta)\b/, "terracotta"],
  [/\b(mug|teapot|vase|plate|pottery|ceramics?|tiles?)\b/, "porcelain"],
  [SHAPED, "resin ornament"],
  [
    /\b(ornaments?|figurines?|statues?|castles?|skulls?|ship|resin|decorations?|decor)\b/,
    "resin ornament",
  ],
  [/\b(coins?|jewell?ery)\b/, "copper"],
  [/\b(bottles?|jars?|glass beads?)\b/, "glass"],
  [/\b(bricks?|concrete)\b/, "concrete"],
  [/\bdriftwood\b/, "malaysian driftwood"],
  [/\b(wood|branch|branches)\b/, "collected hardwood"],
  [/\b(shells?)\b/, "seashells"],
];

/** The material a question is about: named outright, or guessed from the object. */
function materialIn(c: Context): { material: Material; object: string | null } | null {
  const [named] = c.q.materials;
  // "Plastic" alone is the name of fake plants, and a plastic castle is an ornament like any other.
  const isOrnament =
    named?.id === "artificial-plants" && !/\b(plants?|leaf|leaves|silk)\b/.test(c.q.text);
  if (named && !isOrnament) return { material: named, object: null };
  for (const [pattern, name] of MADE_OF) {
    const object = pattern.exec(c.q.text)?.[0];
    if (!object) continue;
    const material = c.kb.findMaterial(name)?.item;
    if (material) return { material, object };
  }
  if (named) return { material: named, object: null };
  return null;
}

/** How to get a material ready. */
const preparing = (m: Material) => ({
  title: say.materials.prep,
  points: pointsIn(opening(m.prep, 260)),
});

/** The tanks a material does not belong in. */
const leavingOut = (m: Material) => ({
  title: say.materials.avoid,
  points: pointsIn(opening(m.avoidWhen, 260)),
});

/** Above this carbonate hardness, limestone barely dissolves. */
const HARD_KH = 8;

/** What a material does to the water of this tank, and whether the animals can take it. */
function effectOnWater(
  c: Context,
  m: Material,
): { reasons: Reason[]; clash: boolean; shifts: boolean } {
  const s = say.materials;
  const { prefs, design, kb } = c;
  const { water } = design;
  const stain = m.tannins === "none" ? [] : [reason(s.tannins[m.tannins])];
  const lowered = movedBy(m, "lowers");
  const raised = movedBy(m, "raises");
  if (lowered)
    return { reasons: [reason(s.lowers[lowered]), ...stain], clash: false, shifts: true };
  if (!raised) return { reasons: [reason(s.neutral), ...stain], clash: false, shifts: false };

  const rises = s.raises[raised];
  if (raised === "both" && water.kh >= HARD_KH && water.ph >= 7.4)
    return { reasons: [reason(rises), reason(s.alreadyHard)], clash: false, shifts: false };
  const { ph, gh } = parameterWindow(design, kb);
  if (!ph || !gh) return { reasons: [reason(rises)], clash: false, shifts: true };
  if (ph.low >= 7.2)
    return { reasons: [reason(rises), reason(s.suitsHard)], clash: false, shifts: false };
  // Limestone in soft water settles a degree or more of pH higher, and hardness climbs for months.
  const watched = [
    { key: "ph", moves: raised !== "hardness", range: ph, margin: 1 },
    { key: "gh", moves: raised !== "ph", range: gh, margin: 6 },
  ] as const;
  const moving = watched.filter((w) => w.moves);
  const tight = moving.some(({ key, range, margin }) => range.high - water[key] < margin);
  const limiting = moving.flatMap(({ range }) => {
    const item = kb.speciesById.get(range.highFrom) ?? kb.plantsById.get(range.highFrom);
    return item ? ["kind" in item ? pluralName(item.name) : lowerName(item.name)] : [];
  });
  const now = listNames(moving.map(({ key }) => fmt(key, water[key], prefs)));
  return {
    reasons: [
      reason(rises, tight ? "warn" : "note"),
      reason(
        tight
          ? s.limits(
              listNames([...new Set(limiting)]),
              moving.map(({ key, range }) => fmt(key, range.high, prefs)),
              now,
            )
          : s.roomToSpare(now),
      ),
    ],
    clash: tight,
    shifts: true,
  };
}

/** "Is marble safe?", "can I use an old brass bell?" */
export function answerMaterial(c: Context): Draft {
  const s = say.materials;
  const found = materialIn(c);
  if (!found)
    return {
      verdict: "info",
      headline: s.unknown,
      reasons: [reason(s.unknownDetail), reason(s.vinegar)],
      actions: [{ type: "open-page", page: "library", label: say.actions.openPlants }],
      sources: citeArticles(
        c.kb,
        "hardscape-safety-tests",
        "decorating-with-antiques-marble-and-wood",
      ),
      followUps: [
        say.ask.material("glazed ceramic"),
        say.ask.material("driftwood"),
        say.ask.whatNext,
      ],
    };

  const { material, object } = found;
  const asksEffect =
    /\b(change|raise|lower|affect|alter|increase|decrease|drop|influence|(mess|play|interfere) with|do (anything )?to)\b.*\b(ph|hardness|kh|gh|water)\b/.test(
      c.q.text,
    );
  const asksHarm = /\b(bad|harm\w*|danger\w*|hurt\w*|kill\w*|toxic|poison\w*|deadly|unsafe)\b/.test(
    c.q.text,
  );
  const name = nameAsked(material, c.q.text);
  const unsafe = material.safeForBottomDwellers === "no";
  const effect = effectOnWater(c, material);
  const inverts = [
    ...c.kept.map((k) => k.species),
    ...c.q.animals.map((a) => resolveAnimal(c, a).species),
  ].filter((x) => x.kind !== "fish" && x.kind !== "amphibian" && x.kind !== "turtle");
  const metal = /copper|zinc|lead|metal/i.test(`${material.avoidWhen} ${material.name}`);

  const raised = movedBy(material, "raises");
  const lowered = movedBy(material, "lowers");

  let verdict: Draft["verdict"] = "yes";
  let headline = asksHarm ? s.harmless(name) : s.yes(name);
  if (unsafe) {
    verdict = "no";
    headline = asksHarm ? s.harmful(name) : s.no(name);
  } else if (effect.clash) {
    verdict = "no";
    headline = asksHarm ? s.harmsHard(name) : s.hardens(name);
  } else if (material.safeForBottomDwellers === "caution") {
    verdict = "maybe";
    headline = s.care(name);
  } else if (effect.shifts) {
    verdict = "maybe";
    headline = raised ? s.shifts.raises(name, raised) : s.shifts.lowers(name, lowered ?? "both");
  }
  if (asksEffect && !unsafe) {
    verdict = raised || lowered ? "yes" : "no";
    headline = raised
      ? s.effectUp(name, raised)
      : lowered
        ? s.effectDown(name, lowered)
        : s.effectNone(name);
  }

  const neutral =
    material.type === "rock" && effect.clash
      ? c.kb.materials
          .filter(
            (m) =>
              m.type === "rock" &&
              m.ph === "neutral" &&
              m.hardness === "neutral" &&
              m.safeForBottomDwellers === "yes",
          )
          .slice(0, 3)
      : [];

  return {
    verdict,
    headline,
    reasons: [
      ...(unsafe ? [reason(material.avoidWhen, "stop")] : effect.reasons),
      unsafe && metal && inverts.length
        ? reason(s.metalsAndShrimp(listNames(inverts.map((x) => pluralName(x.name)))), "stop")
        : null,
      unsafe ? reason(s.best(material.bestFor)) : null,
      neutral.length ? reason(s.neutralInstead(listNames(neutral.map((m) => nameOf(m))))) : null,
      material.type === "rock" && !unsafe && !raised ? reason(s.vinegar) : null,
      object && !name.includes(object) ? reason(s.takenAs(object, name)) : null,
    ],
    // A material that does not belong here needs no preparation, and no more cases to leave it out.
    sections:
      unsafe || effect.clash
        ? []
        : asksEffect
          ? [leavingOut(material)]
          : [preparing(material), leavingOut(material)],
    actions: [
      openRecord("materials", material),
      ...neutral.slice(0, 2).map((m) => openRecord("materials", m)),
    ],
    sources: [
      ...citeMaterials(material, ...neutral),
      ...citeArticles(
        c.kb,
        "hardscape-safety-tests",
        ...(material.type === "decor-material" || material.type === "rock"
          ? ["decorating-with-antiques-marble-and-wood"]
          : []),
      ),
    ],
    followUps: [
      ...(neutral[0] ? [say.ask.material(nameOf(neutral[0]))] : []),
      say.ask.parameters,
      say.ask.substrate,
    ],
    about: { materials: [material.id] },
  };
}

/* ----------------------------------------------------------- substrate */

/** The floor of the 3D view that looks most like a material. */
function floorAsset(m: Pick<Material, "id" | "nutrientRich" | "hardness" | "grainMm">): string {
  if (m.nutrientRich) return "aqua-soil";
  if (m.hardness === "raises") return "white-aragonite";
  if (/black|dark/.test(m.id)) return "black-sand";
  const grain = m.grainMm ? (m.grainMm[0] + m.grainMm[1]) / 2 : 3;
  return grain <= 1.6 ? "natural-sand" : "river-gravel";
}

// A soil layer and its cap need to be planned together before the tank is filled.
const changeTo = (m: Material): AdvisorAction | null =>
  m.id === DIRT_ID
    ? null
    : {
        type: "set-substrate",
        materialId: m.id,
        asset: floorAsset(m),
        label: say.actions.substrate(nameOf(m)),
      };

interface Needs {
  /** Animals that sift or lie on the bottom and need fine, smooth grains. */
  sifters: Species[];
  /** Names of plants that live on a rich bed. */
  rooted: string[];
  soft: boolean;
  hard: boolean;
}

function needsOf(c: Context, extra: readonly Species[]): Needs {
  const all = [
    ...new Map([...extra, ...c.kept.map((k) => k.species)].map((s) => [s.id, s])).values(),
  ];
  const { ph } = parameterWindow(c.design, c.kb);
  return {
    sifters: all.filter((s) => s.flags.includes("fine-sand") || s.group === "corydoras"),
    rooted: c.design.plants.flatMap(({ plantId, count }) => {
      const plant = c.kb.plantsById.get(plantId);
      return plant?.richSubstrate && count > 0 ? [lowerName(plant.name)] : [];
    }),
    soft: (ph?.high ?? 9) < 7.6,
    hard: (ph?.low ?? 0) >= 7.2,
  };
}

/** Higher is better. Smooth grains for animals matter more than food for plants, which tabs can supply. */
function bedScore(m: Material, needs: Needs, forPlants = false): number {
  const grain = m.grainMm?.[1] ?? 9;
  let score = { yes: 2, caution: 0, no: -10 }[m.safeForBottomDwellers];
  if (needs.sifters.length) score += grain <= 2 ? 3 : -3;
  // The finest sands pack down hard and foul underneath.
  if ((m.grainMm?.[0] ?? 0) < 0.3) score -= 0.6;
  // "Which substrate is best for plants" asks about the plants, so they come before the animals.
  if (needs.rooted.length || forPlants) score += m.nutrientRich ? (forPlants ? 9 : 2.5) : 0;
  if (needs.soft && (m.ph === "raises" || m.hardness === "raises")) score -= 6;
  if (needs.hard) score += m.hardness === "raises" ? 2 : m.ph === "lowers" ? -6 : 0;
  if (!needs.hard && !needs.soft && m.ph === "raises") score -= 3;
  score += { high: 0.5, medium: 0, low: -1 }[m.confidence];
  // Per litre, because a light soil fills the same bed with fewer kilograms.
  score -= 0.35 * ((m.priceUsdPerKg[0] + m.priceUsdPerKg[1]) / 2) * m.densityKgPerL;
  return score;
}

/** Families that people name instead of a product: "sand or gravel". */
const FAMILY: readonly (readonly [RegExp, (m: Material) => boolean])[] = [
  [/\bsand\b/, (m) => (m.grainMm?.[1] ?? 9) <= 2.1 && m.ph === "neutral" && !m.nutrientRich],
  [/\bgravel\b/, (m) => (m.grainMm?.[0] ?? 0) >= 1.5 && m.ph === "neutral" && !m.nutrientRich],
  [/\b(aqua |planted |plant )?soil\b/, (m) => m.nutrientRich && m.hardness === "lowers"],
];

/** Litres, kilograms and price of a bed as deep as the one in the plan. */
function bedAmount(c: Context, m: Material): { litres: number; kg: number; price: string } {
  const litres = bedLitres(c.design);
  const cap = c.kb.materialsById.get(CAP_ID);
  const { kg, price } = bedEstimate(c.design.tank, m.id, litres, m, cap, 0, c.prefs);
  return { litres, kg, price: fmtMoneyRange(...(price ?? [kg, 3 * kg])) };
}

/** Depth of the bed for each use, cm. */
const BED_DEPTH = { rooted: [5, 8], sifters: [4, 6], plain: [3, 5] } as const;

const YES_OR_NO = /^(is|are|can|could|may|would|will|do|does|should)\b/;

export function answerSubstrate(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.substrate;
  const extra = q.animals.map((a) => resolveAnimal(c, a).species);
  const needs = needsOf(c, extra);
  const current = bedOf(c);
  const beds = kb.materials.filter((m) => m.type === "substrate" && m.id !== DIRT_ID);
  const forPlants = /\bplants?\b/.test(q.text) && !extra.length;
  const best = (of: readonly Material[]): Material | undefined => {
    const score = (m: Material): number => bedScore(m, needs, forPlants);
    // Between two soils, the one that is in the tank already.
    if (forPlants && current?.nutrientRich && of.includes(current) && score(current) > 0)
      return current;
    return [...of].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0];
  };
  const { frontCm, backCm } = design.scene.substrate;
  const depths = [fmtLength(frontCm, prefs), fmtLength(backCm, prefs)] as const;
  const followUps = [say.ask.whatPlants, say.ask.bottom, say.ask.cost];
  const articles = citeArticles(kb, "substrate-choices-and-depth");

  const asked = q.materials.find((m) => m.type === "substrate") ?? familyIn(q.text, beds, best);
  const measured = asked ?? current ?? best(beds);
  if (/\bhow (much|many|deep|thick)\b|\bdepth\b/.test(q.text) && measured) {
    if (measured.id === DIRT_ID) return answerWalstad(c, "depth");
    const chosen = measured;
    const { litres, kg, price } = bedAmount(c, chosen);
    const deep = /\b(deep|thick|depth)\b/.test(q.text);
    const range =
      BED_DEPTH[needs.rooted.length ? "rooted" : needs.sifters.length ? "sifters" : "plain"];
    const amount = reason(s.amount(fmtVolume(litres, prefs), fmtWeight(kg, prefs)));
    return {
      verdict: "info",
      headline: deep ? s.depth(fmtRange("length", range, prefs)) : amount.text,
      reasons: [
        reason(deep ? s.depthNow(...depths) : s.amountDetail(...depths)),
        deep ? amount : null,
        needs.rooted.length ? reason(s.depthRooted(fmtLength(BED_DEPTH.rooted[0], prefs))) : null,
        needs.sifters.length
          ? reason(s.depthSifters(fmtLength(BED_DEPTH.sifters[0], prefs)))
          : null,
        reason(s.price(nameOf(chosen), price)),
        reason(s.depthGas),
      ],
      actions: [{ type: "open-page", page: "tools", label: say.actions.openTools }],
      sources: [...citeMaterials(chosen), ...articles],
      followUps: [say.ask.substrate, ...followUps],
      about: { materials: [chosen.id] },
    };
  }

  const named =
    q.materials.filter((m) => m.type === "substrate").length > 0
      ? q.materials.filter((m) => m.type === "substrate")
      : FAMILY.flatMap(([pattern, is]) => {
          const member = pattern.test(q.text) ? best(beds.filter(is)) : undefined;
          return member ? [member] : [];
        });
  const chosen = best(named.length ? named : beds);
  if (!chosen) return { verdict: "info", headline: s.neutral, sources: articles, followUps };
  if (chosen.id === DIRT_ID && !extra.length) return answerWalstad(c, "method");

  const chosenName = nameOf(chosen);
  const keeps = current?.id === chosen.id;
  const sifters = listNames(needs.sifters.map((x) => pluralName(x.name)));
  const plantsFirst = forPlants && chosen.nutrientRich;
  const why: (Reason | null)[] = [
    sifters && !plantsFirst ? reason(s.sifters(sifters)) : null,
    plantsFirst && !needs.rooted.length ? reason(s.rootedSoil) : null,
    needs.rooted.length
      ? reason(
          `${s.rooted(listNames(needs.rooted))} ${chosen.nutrientRich ? s.rootedSoil : s.rootedTabs}`,
        )
      : null,
    needs.hard ? reason(s.hardAnimals) : needs.soft ? reason(s.softAnimals) : null,
    chosen.ph === "neutral" && chosen.hardness === "neutral" ? reason(s.neutral) : null,
    sifters && plantsFirst ? reason(s.sandPatch(sifters)) : null,
  ];

  const forRoots = (keeps ? s.keepForPlants : s.forPlants)(chosenName);

  // One material named: judge it. "Do I need aqua soil?" asks about need, "can I switch to sand" about fit.
  // "Is gravel all right for corydoras?" judges it for a tank with corydoras.
  if (named.length === 1 && (!extra.length || YES_OR_NO.test(q.text))) {
    const kept = new Set(c.kept.map((k) => k.species.id));
    const tank: TankDesign = {
      ...design,
      livestock: [
        ...design.livestock,
        ...extra
          .filter((x) => !kept.has(x.id))
          .map((x) => ({ speciesId: x.id, count: Math.max(1, x.minGroup) })),
      ],
    };
    const after = { ...tank, substrateId: chosen.id };
    // What is wrong with the bed in the tank already counts when the question is about that bed.
    const old = new Set(extra.length || keeps ? [] : checkTank(design, kb, prefs).map(ruleOf));
    const issues = checkTank(after, kb, prefs).filter(
      (i) => (i.topic === "substrate" || ruleOf(i) === "soil-hard-fish") && !old.has(ruleOf(i)),
    );
    const effect = effectOnWater({ ...c, design: tank }, chosen);
    const raised = movedBy(chosen, "raises");
    const wantsNeed = /\bneed\b|\bnecessary\b|\bworth\b/.test(q.text) && chosen.nutrientRich;
    const problem = issues.find(
      (i) => i.severity !== "note" || extra.some((x) => i.speciesIds.includes(x.id)),
    );
    const yes = wantsNeed ? needs.rooted.length > 0 : !problem && !effect.clash;
    const top = best(beds);
    const [verdict, headline]: [Draft["verdict"], string] = wantsNeed
      ? yes
        ? ["yes", s.soilYes]
        : ["no", s.soilNo]
      : effect.clash
        ? ["no", say.materials.hardens(chosenName)]
        : problem
          ? ["maybe", `${problem.title}.`]
          : raised && effect.shifts
            ? ["maybe", say.materials.shifts.raises(chosenName, raised)]
            : [
                "yes",
                plantsFirst ? forRoots : keeps ? s.keep(chosenName) : say.materials.yes(chosenName),
              ];
    return {
      verdict,
      headline,
      reasons: [
        ...issues.map(issueReason),
        wantsNeed && !yes ? reason(s.soilNoDetail) : null,
        ...effect.reasons,
        ...(yes ? why : []),
        chosen.nutrientRich && design.status === "running" ? reason(s.fresh, "warn") : null,
        design.status === "planning" || keeps || effect.clash ? null : reason(s.swapSlow),
        keeps || effect.clash ? null : reason(s.price(chosenName, bedAmount(c, chosen).price)),
      ],
      sections: keeps || effect.clash ? [] : [preparing(chosen)],
      actions: [
        keeps || effect.clash || (wantsNeed && !yes) ? null : changeTo(chosen),
        !yes && top && top.id !== chosen.id && top.id !== current?.id ? changeTo(top) : null,
        openRecord("materials", chosen),
      ],
      sources: [...citeMaterials(chosen), ...articles],
      followUps,
      about: { materials: [chosen.id], animals: extra.map((x) => ({ id: x.id, count: null })) },
    };
  }

  return {
    verdict: "info",
    headline: extra.length
      ? s.forAnimals(chosenName, listNames(extra.map((x) => pluralName(x.name))))
      : plantsFirst
        ? forRoots
        : keeps
          ? s.keep(chosenName)
          : s.best(chosenName),
    reasons: [
      ...why,
      ...named
        .filter((m) => m.id !== chosen.id && needs.sifters.length > 0 && (m.grainMm?.[1] ?? 0) > 2)
        .map((m) => reason(s.coarse(nameOf(m), `${m.grainMm?.[1]} mm`), "note")),
      current && !keeps ? reason(s.current(nameOf(current))) : null,
      design.status === "planning" || keeps ? null : reason(s.swapSlow),
      keeps ? null : reason(s.price(chosenName, bedAmount(c, chosen).price)),
    ],
    sections: keeps ? [] : [preparing(chosen)],
    actions: [keeps ? null : changeTo(chosen), openRecord("materials", chosen)],
    sources: [...citeMaterials(chosen), ...citeSpecies(...extra), ...articles],
    followUps,
    about: { materials: [chosen.id], animals: extra.map((x) => ({ id: x.id, count: null })) },
  };
}

function familyIn(
  text: string,
  beds: readonly Material[],
  best: (of: readonly Material[]) => Material | undefined,
): Material | undefined {
  const family = FAMILY.find(([pattern]) => pattern.test(text));
  return family && best(beds.filter(family[1]));
}

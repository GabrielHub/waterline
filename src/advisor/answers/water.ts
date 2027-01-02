import { advisorCopy as say } from "../../copy/advisor";
import { estimatedValues } from "../../copy/chemistry";
import { RECOMMEND_COPY } from "../../copy/recommend";
import type { Species } from "../../data/schema";
import { freeAmmonia, mixWater, saltDose, settledNitrate } from "../../domain/calculators";
import {
  adviceFrom,
  forecast,
  freshSoil,
  nitrateChange,
  nitrateRise,
  OLD_WATER_PPM,
  plannedWaterChange,
  summarise,
} from "../../domain/chemistry";
import type { WaterChange } from "../../domain/chemistry";
import { parameterWindow, withAdditions } from "../../domain/compatibility";
import type { ParameterWindow, SharedRange } from "../../domain/compatibility";
import { dayNumber } from "../../domain/days";
import { waterLitres } from "../../domain/geometry";
import { countName, listNames, pluralName } from "../../domain/names";
import { COMFORT_PERCENT, FULL_PERCENT } from "../../domain/additions";
import { nitrateTarget, outside } from "../../domain/limits";
import { ADD_ANIMALS_JOB, animalsInside, readiness, untested } from "../../domain/readings";
import { isHarmedBySalt } from "../../domain/salt";
import { arrivalDay, oldTankGroup } from "../../domain/order";
import { stockingOrder } from "../../domain/schedule";
import type { StockingStage } from "../../domain/schedule";
import { FREE_AMMONIA_LIMITS, TRAPPED_AMMONIA, URGENT_PPM } from "../../domain/toxins";
import type { Toxin } from "../../domain/toxins";
import type { Severity, TankDesign } from "../../domain/types";
import { fmt, fmtRange, fmtTemp, fmtTempStep, fmtVolume } from "../../domain/units";
import type { Quantity } from "../../domain/units";
import { isMeasured } from "../../domain/water";
import {
  citeArticles,
  citeProblems,
  citeSpecies,
  countIn,
  openRecord,
  opening,
  leadWith,
  point,
  reason,
} from "../context";
import type { Context, Draft } from "../context";
import { resolveAnimal } from "../trial";
import { ADD_ANY, JUST_STARTED } from "../intent";
import { calledHigh } from "../readings";
import type { AnswerSource, Reason, TestValues } from "../types";
import {
  filterProof,
  changeVolume,
  holdReasons,
  nameOfRecord,
  passage,
  planChange,
  poorWater,
  quote,
  toxinPlan,
  waterFirst,
} from "./shared";
import type { ToxinPlan } from "./shared";
import { answerWalstad } from "./walstad";

const round1 = (v: number): number => Math.round(v * 10) / 10;

/* ------------------------------------------------------------- readings */

type Ranged = "ph" | "gh" | "kh" | "tempC";
const QUANTITY: Record<Ranged, Quantity> = { ph: "ph", gh: "gh", kh: "kh", tempC: "temp" };

/** A value beside its name, so pH loses the unit it would otherwise repeat: "6.8", "6 dGH", "25 °C". */
const show = ({ prefs }: Pick<Context, "prefs">, key: Ranged, value: number): string =>
  fmt(QUANTITY[key], value, prefs).replace(/^pH /, "");

/** Compares a value with the range the tank shares and names who sets the limit. */
function againstWindow(
  c: Context,
  key: Ranged,
  value: number,
  range: SharedRange | null,
): Reason | null {
  if (!range) return null;
  const s = say.water;
  const text = s.valued[key](show(c, key, value));
  if (value < range.low)
    return reason(s.below(text, nameOfRecord(c, range.lowFrom), show(c, key, range.low)), "warn");
  if (value > range.high)
    return reason(s.above(text, nameOfRecord(c, range.highFrom), show(c, key, range.high)), "warn");
  return reason(s.within(text));
}

const RANK: Record<Severity, number> = { stop: 3, warn: 2, note: 1 };
const rank = ({ severity }: Reason): number => (severity ? RANK[severity] : 0);
/** Below this many degrees of carbonate hardness, pH can fall suddenly. */
const LOW_KH = 3;

/** Who in this tank salt could harm, for a sentence. Null when there is nobody. */
function harmedBySalt(c: Context): string | null {
  const names = [
    ...(c.design.plants.some((p) => p.count > 0) ? [say.water.yourPlants] : []),
    ...c.kept.filter((k) => isHarmedBySalt(k.species)).map((k) => pluralName(k.species.name)),
  ];
  return names.length ? listNames(names) : null;
}

const thenOf = ({ then }: ToxinPlan): Reason[] => (then ? [reason(then)] : []);

/** High readings are part of cycling, but animals on the list may be in the water already. */
function whileCycling(c: Context, plan: ToxinPlan): Pick<Draft, "headline" | "steps" | "sections"> {
  const s = say.water;
  const empty = [reason(freshSoil(c.design, c.now) ? say.walstad.tests : s.cycleEmpty)];
  if (!c.kept.length)
    return {
      headline: s.cycleAtWork,
      steps: empty,
      sections: [
        {
          title: s.withAnimals,
          points: [reason(plan.first), ...thenOf(plan), reason(s.cycleDaily)],
          numbered: true,
        },
      ],
    };
  const inTank = plan.trapped
    ? s.cycleAnimalsBind
    : s.cycleAnimals(plan.percent, changeVolume(c, plan.percent));
  return {
    headline: s.cycleAtWork,
    steps: [reason(inTank), ...thenOf(plan), reason(s.cycleDaily)],
    sections: [{ title: s.withoutAnimals, points: empty }],
  };
}

/** Results that somebody gives for the water from the tap, not for the tank. */
const FROM_TAP =
  /\btap water\b|\b(from|out of) (the|my|our) tap\b|\b(my|our) tap\b|^(and |the )?tap\b|\btap (ph|gh|kh|ammonia|nitrates?|nitrites?|is|has|reads?|says|shows|tests?)\b/;

/** "Nitrite is 1 ppm, what do I do?" Without a number, as in "is my water safe", it is about the last test. */
export function answerReading(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.water;
  const own = !Object.keys(q.readings).length;
  if (own && !c.test) return withoutTest(c);
  if (!own && FROM_TAP.test(q.text)) return answerTap(c);
  // What the last test found still decides what to do today, whatever value the question is about.
  const known = own || !waterFirst(c) ? {} : foundIn(c.test, q.readings);
  const test: TestValues = own ? (c.test ?? {}) : { ...known, ...q.readings };
  const { ammonia = 0, nitrite = 0, nitrate, kh } = test;
  const toxic = ammonia > 0 || nitrite > 0;
  // A last test that was clear stands in for a value the question leaves out.
  const missing = untested(test).filter((toxin) => c.test?.[toxin] !== 0);
  const cycling = design.status !== "running";
  const litres = waterLitres(design);
  const problems: Reason[] = [];
  const recorded: Reason[] = [];
  const steps: Reason[] = [];
  const warnings: Reason[] = [];
  const fine: Reason[] = [];
  const sources: AnswerSource[] = [];
  let percent = 0;

  if (ammonia > 0) {
    const ph = test.ph ?? design.water.ph;
    const tempC = test.tempC ?? design.water.tempC;
    const { free } = freeAmmonia(ammonia, ph, tempC);
    const shown = free < 0.01 ? "under 0.01" : free.toFixed(2);
    const { harm } = FREE_AMMONIA_LIMITS;
    const danger = free >= harm || ammonia >= 1;
    const at = [s.ppm(ammonia), shown, fmt("ph", ph, prefs)] as const;
    (known.ammonia ? recorded : problems).push(
      reason(
        danger ? s.ammoniaHarm(...at, fmtTemp(tempC, prefs), harm) : s.ammoniaMild(...at),
        danger ? "stop" : "warn",
      ),
    );
    sources.push(...citeArticles(kb, "ammonia-toxicity"), ...citeProblems(kb, "ammonia-poisoning"));
  }
  if (nitrite > 0) {
    (known.nitrite ? recorded : problems).push(
      reason(s.nitriteHarm(s.ppm(nitrite)), nitrite >= URGENT_PPM ? "stop" : "warn"),
    );
    sources.push(
      ...citeArticles(kb, "nitrite-and-chloride"),
      ...citeProblems(kb, "nitrite-poisoning"),
    );
  }
  const plan = toxic ? toxinPlan(c, test) : null;
  if (plan) percent = plan.percent;
  if (plan && !cycling) {
    steps.push(
      reason(plan.first),
      ...thenOf(plan),
      reason(s.addAir),
      reason(percent === 25 ? s.feedLessNow : s.feedNothing),
    );
    if (nitrite >= URGENT_PPM && c.kept.length) {
      const harmed = harmedBySalt(c);
      const { grams } = saltDose(litres, "nitrite", nitrite);
      if (harmed) warnings.push(reason(s.saltNot(harmed), "warn"));
      else steps.push(reason(s.salt(Math.round(grams), fmtVolume(litres, prefs))));
    }
    if (ammonia > 0) warnings.push(reason(s.lessAcid, "warn"));
    steps.push(reason(s.retestDaily));
  }

  const limit = nitrateTarget(design, kb);
  if (nitrate !== undefined) sources.push(...citeArticles(kb, "nitrate-targets"));
  if (nitrate !== undefined && nitrate <= limit) fine.push(reason(s.nitrateOk(s.ppm(nitrate))));
  else if (nitrate !== undefined) {
    problems.push(
      reason(s.nitrate(s.ppm(nitrate), limit), nitrate > OLD_WATER_PPM ? "stop" : "warn"),
    );
    if (!toxic) {
      const change = nitrateChange(design, kb, nitrate);
      percent = change?.percent ?? 0;
      steps.push(
        reason(change ? s.changeNow(percent, changeVolume(c, percent)) : s.tapTooHigh),
        ...(change?.everyDays ? [reason(s.changeRepeat(change.everyDays))] : []),
        reason(s.feedLess),
        reason(s.fastPlants),
      );
    }
  }

  // "Is pH 8 ok for neon tetras?" is about them, whoever else lives here.
  const asked = q.animals.filter((a) => !a.generic);
  const window = parameterWindow(
    asked.length
      ? { ...design, plants: [], livestock: asked.map((a) => ({ speciesId: a.item.id, count: 1 })) }
      : design,
    kb,
  );
  for (const key of ["ph", "gh", "tempC"] as const) {
    const value = test[key];
    const judged = value === undefined ? null : againstWindow(c, key, value, window[key]);
    if (value === undefined || !judged) continue;
    if (!judged.severity) fine.push(judged);
    else {
      problems.push(judged);
      if (!toxic && key !== "tempC") warnings.push(reason(s.steady));
    }
  }
  if (kh !== undefined) sources.push(...citeArticles(kb, "gh-kh-and-buffering"));
  if (kh !== undefined && kh < LOW_KH) {
    problems.push(reason(`${s.lowKh} ${s.khLow(show(c, "kh", kh))}`, kh < 2 ? "warn" : "note"));
  } else if (kh !== undefined) fine.push(reason(s.within(s.valued.kh(show(c, "kh", kh)))));
  // Two zeros alone say little about the filter, especially when plants take up ammonium.
  const cleared = test.ammonia === 0 && test.nitrite === 0;
  const unproven = cleared && (cycling || !c.kept.length);
  const fresh = freshSoil(design, c.now);
  if (cleared && !unproven) fine.push(reason(s.filterWorks));
  // Half of the pair says nothing about the other half.
  if (!toxic && missing.length > 0 && (own || missing.length === 1))
    warnings.push(reason(s.testToo(missing)));

  problems.sort((a, b) => rank(b) - rank(a));
  // The value in the question comes before the one from the last test.
  const ownFault = problems.length > 0;
  problems.push(...recorded);
  const gravest = problems.toSorted((a, b) => rank(b) - rank(a)).at(0)?.severity;
  // The worst reading is the headline, so below it only its explanation is left to say.
  const [worst, ...others] = problems.map(({ text, severity }) => point(text, severity));
  const why = worst?.detail ? [reason(worst.detail)] : [];
  const good = own ? s.lastFine : s.allGood;
  const body: Pick<Draft, "headline" | "steps" | "reasons" | "sections"> = unproven
    ? {
        headline: s.unproven,
        steps,
        reasons: [
          nitrate === undefined ? null : reason(nitrate > 0 ? s.nearlyProven : s.noNitrate),
          reason(fresh ? say.walstad.wait : filterProof(c)),
          ...problems,
          ...fine,
        ],
      }
    : !plan
      ? {
          headline: worst?.text ?? good,
          steps,
          reasons: [...why, ...others, ...warnings, ...fine],
        }
      : cycling
        ? { ...whileCycling(c, plan), reasons: problems }
        : {
            headline: own
              ? s.notSafe(listNames(toxinsIn(test)))
              : ownFault
                ? `${worst.text} ${gravest === "stop" ? s.actNow : s.actToday}`
                : s.fineBut(listNames(toxinsIn(known))),
            steps,
            reasons: [
              ownFault && recorded.length
                ? reason(say.animals.toxins(listNames(toxinsIn(known))) + ".", gravest)
                : null,
              ...warnings,
            ],
            sections: [
              {
                title: s.meaning,
                points: [...(own || !ownFault ? [worst] : why), ...others, ...fine],
              },
              { title: say.health.why, points: [reason(s.cause)] },
            ],
          };
  return {
    verdict: unproven ? "no" : problems.length ? "info" : own && missing.length ? "maybe" : "yes",
    // While the filter starts up, ammonia and nitrite are part of the plan.
    severity: cycling ? undefined : gravest,
    ...body,
    actions: [
      percent > 0 && !(cycling && toxic && !c.kept.length) ? planChange(c, percent) : null,
      own
        ? { type: "open-page", page: "plan", label: say.actions.openPlan }
        : { type: "record-test", test: q.readings, label: say.actions.record },
    ],
    sources: [
      ...sources,
      ...citeArticles(
        kb,
        ...(fresh ? ["dirted-tank"] : []),
        ...(unproven ? ["fishless-cycling"] : []),
        "reading-test-results",
      ),
    ],
    followUps: toxic
      ? [say.ask.whenFish, say.ask.speedCycle, say.ask.waterChange]
      : [say.ask.waterChange, say.ask.parameters, say.ask.lowerNitrate],
  };
}

/** "2 ppm ammonia" and "1 ppm nitrite", for the ones a test found. */
const toxinsIn = (test: TestValues): string[] =>
  (["ammonia", "nitrite"] as const).flatMap((toxin) =>
    test[toxin] ? [say.animals.toxin(toxin, String(test[toxin]))] : [],
  );

/** The ammonia and nitrite that the last test found, without those that the question gives itself. */
const foundIn = (test: TestValues | null, given: TestValues): TestValues => ({
  ...(test?.ammonia && given.ammonia === undefined ? { ammonia: test.ammonia } : {}),
  ...(test?.nitrite && given.nitrite === undefined ? { nitrite: test.nitrite } : {}),
});

/** Nobody has tested this water lately, so nothing can be said about it yet. */
const withoutTest = ({ kb }: Context): Draft => ({
  verdict: "info",
  headline: say.water.noTest,
  reasons: [reason(say.water.testAll), reason(say.water.testMeans)],
  actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
  sources: citeArticles(kb, "reading-test-results"),
  followUps: [say.ask.whenFish, say.ask.parameters, say.ask.waterChange],
});

/** Products and powders that people pour in to change pH. */
const PH_PRODUCT = /\bph (up|down|plus|minus|buffers?)\b|\b(acid|baking soda|vinegar|lemon)\b/;

/** What comes out of the tap sets the least that a water change can reach. */
function answerTap(c: Context): Draft {
  const { q, design, kb } = c;
  const s = say.water;
  const { nitrate, ammonia, nitrite, kh } = q.readings;
  const limit = nitrateTarget(design, kb);
  const window = parameterWindow(design, kb);
  const unsuitable = (["ph", "gh", "kh"] as const).flatMap((key) => {
    const value = q.readings[key];
    const judged =
      value === undefined || key === "kh" ? null : againstWindow(c, key, value, window[key]);
    return judged?.severity ? [judged] : [];
  });
  // Pure water takes hardness out, so it only helps where the tap brings too much.
  const tooSoft = (["ph", "gh"] as const).some(
    (key) => (q.readings[key] ?? Infinity) < (window[key]?.low ?? 0),
  );
  const tooMuch = nitrate !== undefined && nitrate >= limit;
  const product = PH_PRODUCT.test(q.text);
  // Half the target leaves room for what the animals add between two changes.
  const pure = tooMuch ? Math.ceil(10 * (1 - limit / 2 / nitrate)) * 10 : 0;
  const leads = !product && !tooMuch && unsuitable.length > 0 ? leadWith(unsuitable[0].text) : null;
  const headline = product
    ? s.noPhProduct
    : tooMuch
      ? s.tapFloor(nitrate)
      : (leads?.headline ?? (ammonia ? point(s.tapAmmonia).text : s.tapSuits));
  return {
    verdict: product ? "no" : tooMuch || unsuitable.length || ammonia ? "maybe" : "yes",
    headline,
    steps: tooMuch
      ? [
          reason(s.tapMix(pure, Math.round(nitrate * (1 - pure / 100)))),
          reason(s.tapResin),
          reason(s.fastPlants),
        ]
      : [],
    reasons: [
      ...(leads ? [leads.rest, ...unsuitable.slice(1)] : unsuitable),
      unsuitable.length ? reason(tooSoft ? s.tapRaise : s.tapChoose) : null,
      kh !== undefined && kh < LOW_KH && !product
        ? reason(`${s.lowKh} ${s.khLow(show(c, "kh", kh))}`, "note")
        : null,
      nitrate !== undefined && !tooMuch ? reason(s.nitrateOk(s.ppm(nitrate))) : null,
      ammonia || nitrite ? reason(s.tapAmmonia, "warn") : null,
      unsuitable.length || product ? reason(s.tapDiffers) : null,
    ],
    actions: [
      nitrate === undefined
        ? null
        : { type: "set-tap-nitrate", ppm: nitrate, label: say.actions.recordTap },
    ],
    sources: citeArticles(
      kb,
      ...(nitrate === undefined ? [] : ["nitrate-targets"]),
      ...(unsuitable.length || product ? ["ph-and-stability"] : []),
      "ro-water-and-remineralising",
    ),
    followUps: [say.ask.lowerNitrate, say.ask.parameters, say.ask.waterChange],
  };
}

/* ----------------------------------------------------------- parameters */

type Subject = "ph" | "gh" | "kh" | "nitrate" | "toxins" | "all";

function subjectOf(text: string): Subject {
  if (/\bnitrates?\b/.test(text)) return "nitrate";
  if (/\b(ammonia|nitrites?)\b/.test(text)) return "toxins";
  if (/\bkh\b|\bcarbonate\b|\balkalin|\bbuffer/.test(text)) return "kh";
  if (/\bgh\b|\bhard(ness|er)?\b|\bsoft(er|en|ness)?\b/.test(text)) return "gh";
  return /\b(ph|acidic?)\b/.test(text) ? "ph" : "all";
}

const LOWER =
  /\b(lower|reduce|bring down|get down|drop|decrease|get rid of|remove|soften|softer|less)\b/;
const RAISE = /\b(raise|increase|bring up|higher|boost|harden|harder|add|more)\b/;

/** What this tank's water should be, or how to move it there. */
export function answerParameter(c: Context): Draft {
  const { q, design, kb } = c;
  const s = say.water;
  const about = subjectOf(q.text);
  if (about === "nitrate") return answerNitrate(c);
  if (about === "toxins") return answerToxins(c);
  const window = parameterWindow(design, kb);
  if (about === "all") return answerWindow(c, window);

  const down = LOWER.test(q.text);
  if (down || RAISE.test(q.text)) return answerShift(c, about, down ? "lower" : "raise", window);
  if (about !== "kh") return answerOneValue(c, about, window[about]);

  const { kh } = design.water;
  const steady = kh >= LOW_KH;
  return {
    verdict: steady ? "yes" : "maybe",
    headline: steady ? s.suits(s.names.kh, show(c, "kh", kh)) : s.lowKh,
    reasons: [
      steady ? null : reason(s.khLow(show(c, "kh", kh)), "warn"),
      ...quote(c, ["gh-kh-and-buffering"]),
    ],
    sources: citeArticles(kb, "gh-kh-and-buffering", "ph-and-stability"),
    followUps: [say.ask.waterChange, say.ask.parameters, say.ask.status],
  };
}

/** How to raise or lower one value, with the amounts for this tank. */
function answerShift(
  c: Context,
  about: "ph" | "gh" | "kh",
  way: "raise" | "lower",
  window: ParameterWindow,
): Draft {
  const { design, kb, prefs } = c;
  const s = say.water;
  const { water } = design;
  // Carbonate hardness takes pH up with it.
  const urgent = way === "raise" && about !== "gh" && c.test?.ammonia ? waterFirst(c) : null;
  if (urgent)
    return {
      verdict: "no",
      headline: s.notWithAmmonia,
      steps: [reason(urgent.first, "warn"), ...thenOf(urgent), reason(s.retestDaily)],
      reasons: [reason(say.cycle.lastTest(...toxinTexts(c.test))), reason(s.raiseLater)],
      actions: [planChange(c, urgent.percent)],
      sources: citeArticles(kb, "ammonia-toxicity", "ph-and-stability"),
      followUps: [say.ask.whenFish, say.ask.parameters, say.ask.status],
    };
  const tap = { gh: water.gh, kh: water.kh };
  const steps: Reason[] = [];
  const warnings: Reason[] = [];
  if (way === "raise") {
    const extra = (gh: number, kh: number) =>
      mixWater({
        litres: waterLitres(design),
        tap,
        target: { gh: tap.gh + gh, kh: tap.kh + kh },
        source: "mix",
      });
    steps.push(
      reason(
        about === "gh"
          ? s.raiseGh(extra(1, 0).mixG.toFixed(0))
          : s.raiseKh(extra(0, 1).sodaG.toFixed(0)),
      ),
      reason(s.perDay),
    );
    warnings.push(reason(s.slowRise));
  } else {
    const key = about === "gh" ? "gh" : "kh";
    const to = Math.max(1, Math.round(tap[key] / 2));
    const batch = (waterLitres(design) * plannedWaterChange(design, kb).percent) / 100;
    if (tap[key] > to) {
      const { roL } = mixWater({
        litres: batch,
        tap,
        target: { ...tap, [key]: to },
        source: "mix",
      });
      steps.push(
        reason(
          s.lowerHardness(
            fmtVolume(roL, prefs),
            fmtVolume(batch, prefs),
            show(c, key, tap[key]),
            show(c, key, to),
          ),
        ),
      );
    }
    if (about === "ph") steps.push(reason(s.gentleDrop));
    warnings.push(reason(s.noAcid, "warn"));
  }
  const range = about === "kh" ? null : window[about];
  const fits = range?.overlaps && water[about] >= range.low && water[about] <= range.high;
  const how = s.how[about][way];
  const past =
    range?.overlaps && (way === "raise" ? water[about] > range.high : water[about] < range.low);
  if (past)
    return {
      verdict: "no",
      headline: s.wrongWay[way](s.names[about], show(c, about, water[about])),
      reasons: [againstWindow(c, about, water[about], range), reason(s.steady)],
      sources: citeArticles(kb, "ph-and-stability", "gh-kh-and-buffering"),
      followUps: [say.ask.parameters, say.ask.waterChange, say.ask.status],
    };
  return {
    verdict: "info",
    // Water that already suits everyone is best left alone, whatever was asked.
    ...(fits
      ? {
          headline: s.leaveIt(s.names[about], show(c, about, water[about])),
          sections: [{ title: s.changeAnyway, points: [reason(how), ...steps], numbered: true }],
        }
      : { headline: how, steps }),
    reasons: [reason(s.steady), ...warnings],
    sources: citeArticles(
      kb,
      "ph-and-stability",
      "gh-kh-and-buffering",
      "ro-water-and-remineralising",
    ),
    followUps: [say.ask.parameters, say.ask.waterChange, say.ask.status],
  };
}

/** Says which of these values nobody has measured. */
function estimateNote({ design }: Context, keys: readonly ("ph" | "gh")[]): Reason | null {
  const which = estimatedValues(keys.filter((key) => !isMeasured(design, key)));
  return which ? reason(say.water.estimated(which)) : null;
}

function answerOneValue(c: Context, key: "ph" | "gh", range: SharedRange | null): Draft {
  const { design, kb, prefs } = c;
  const s = say.water;
  const value = design.water[key];
  const article = key === "ph" ? "ph-and-stability" : "gh-kh-and-buffering";
  const judged = againstWindow(c, key, value, range);
  const name = s.names[key];
  const wrong = judged?.severity ? judged : null;
  return {
    verdict: !judged ? "info" : wrong ? "no" : "yes",
    headline: !range
      ? s.windowEmpty
      : !range.overlaps
        ? s.clash(
            name,
            nameOfRecord(c, range.lowFrom),
            show(c, key, range.low),
            nameOfRecord(c, range.highFrom),
            show(c, key, range.high),
          )
        : wrong
          ? s.suitsNot(name, show(c, key, value))
          : s.suits(name, show(c, key, value)),
    reasons: [
      wrong,
      ...(range?.overlaps
        ? [
            reason(s.shouldBe(fmtRange(key, [range.low, range.high], prefs))),
            reason(s.sets(name, nameOfRecord(c, range.lowFrom), nameOfRecord(c, range.highFrom))),
          ]
        : []),
      estimateNote(c, [key]),
    ],
    sources: citeArticles(kb, article),
    followUps: [say.ask.parameters, say.ask.waterChange, say.ask.temperature],
  };
}

function answerWindow(c: Context, { ph, gh, tempC }: ParameterWindow): Draft {
  const { design, kb, prefs } = c;
  const { water } = design;
  const s = say.water;
  const sources = citeArticles(kb, "reading-test-results", "gh-kh-and-buffering");
  const followUps = [say.ask.temperature, say.ask.waterChange, say.ask.status];
  if (!ph || !gh || !tempC)
    return {
      verdict: "info",
      headline: s.windowEmpty,
      reasons: [reason(s.bacteria(nitrateTarget(design, kb)))],
      sources,
      followUps,
    };

  const rowFor = (key: Ranged, range: SharedRange, value: number) => {
    const [low, high] = [nameOfRecord(c, range.lowFrom), nameOfRecord(c, range.highFrom)];
    return {
      now: fmt(QUANTITY[key], value, prefs),
      overlaps: range.overlaps,
      span: fmtRange(QUANTITY[key], [range.low, range.high], prefs),
      clash: s.clash(s.names[key], low, show(c, key, range.low), high, show(c, key, range.high)),
      sets: s.sets(s.names[key], low, high),
      judged: againstWindow(c, key, value, range),
    };
  };
  const rows = [
    rowFor("ph", ph, water.ph),
    rowFor("gh", gh, water.gh),
    rowFor("tempC", tempC, water.tempC),
  ] as const;
  const clashes = rows.filter((r) => !r.overlaps);
  const off = rows.flatMap((r) => (r.judged?.severity ? [r.judged] : []));
  return {
    verdict: clashes.length ? "no" : off.length ? "maybe" : "info",
    headline: clashes.length
      ? clashes[0].clash
      : s.windowHeadline(rows[0].span, rows[1].span, rows[2].span),
    reasons: [
      ...clashes.slice(1).map((r) => reason(r.clash, "stop")),
      ...off,
      clashes.length || off.length
        ? null
        : reason(s.nowFits(say.animals.waterValues(rows[0].now, rows[1].now, rows[2].now))),
      reason(s.bacteria(nitrateTarget(design, kb))),
      estimateNote(c, ["ph", "gh"]),
    ],
    sections: [
      { title: s.limits, points: rows.filter((r) => r.overlaps).map((r) => reason(r.sets)) },
    ],
    sources,
    followUps,
  };
}

/** Why nitrate is high here, and what brings it down. */
function answerNitrate(c: Context): Draft {
  const { design, kb } = c;
  const s = say.water;
  const { tapNitrate } = design.water;
  const limit = nitrateTarget(design, kb);
  const rise = nitrateRise(design, kb);
  const top = [...c.stock.perSpecies].sort((a, b) => b.share - a.share).slice(0, 2);
  const share = Math.round(top.reduce((sum, x) => sum + x.share, 0) * 100);
  const animals = top.flatMap((x) => kb.speciesById.get(x.speciesId) ?? []);
  const measured = c.test?.nitrate;
  const planned = plannedWaterChange(design, kb);
  const routine = routineText(c);
  // Ammonia or nitrite decides how much water to change today, and that lowers nitrate as well.
  const urgent = waterFirst(c);
  const change =
    !urgent && design.status === "running" && measured !== undefined && measured > limit
      ? nitrateChange(design, kb, measured)
      : null;
  const tapTooHigh =
    measured !== undefined && measured > limit
      ? nitrateChange(design, kb, measured) === null
      : tapNitrate >= limit;
  const today = change && s.changeNow(change.percent, changeVolume(c, change.percent));
  const high = measured !== undefined && measured > limit;
  const why = /\b(why|causes?|comes? from|how did|how come)\b/.test(c.q.text);
  return {
    verdict: "info",
    severity: urgent ? "stop" : high ? "warn" : undefined,
    headline: urgent
      ? say.status.toxic
      : why && !tapTooHigh
        ? s.nitrateWhy
        : high
          ? s.nitrate(s.ppm(measured), limit)
          : tapTooHigh
            ? s.tapTooHigh
            : s.lowerNitrate,
    reasons: why && high && !urgent ? [reason(s.nitrate(s.ppm(measured), limit), "warn")] : [],
    steps: [
      urgent ? reason(urgent.first) : null,
      urgent?.then ? reason(urgent.then) : null,
      high && tapTooHigh ? reason(s.tapTooHigh) : null,
      today ? reason(today) : null,
      change?.everyDays ? reason(s.changeRepeat(change.everyDays)) : null,
      reason(urgent || today ? `${s.changeRoutine} ${routine}` : routine),
      reason(s.feedLess),
      reason(s.fastPlants),
    ],
    sections: [
      {
        title: s.whereFrom,
        points: [
          reason(
            rise > 0 ? s.rises(String(round1(rise * 7)), c.design.plants.length > 0) : s.risesNot,
          ),
          tapNitrate > 0 ? reason(s.tapNitrate(tapNitrate)) : null,
          animals.length && share < 100
            ? reason(s.contributors(listNames(animals.map((a) => pluralName(a.name))), share))
            : null,
          measured !== undefined && !high ? reason(s.nitrateOk(s.ppm(measured))) : null,
        ],
      },
    ],
    actions: [planChange(c, urgent?.percent ?? change?.percent ?? planned.percent)],
    sources: [
      ...citeArticles(kb, "nitrate-targets", "water-change-sizing"),
      ...citeSpecies(...animals),
    ],
    followUps: [say.ask.floating, say.ask.feedAll, say.ask.waterChange],
  };
}

/** Says that there is too much, or wants to be rid of it. */
const TOXIN_ALARM =
  /\b((why|how come)\b.* (is|are) there|high|higher|spik\w*|rising|rises|rose|going up|too much|a lot of|burn\w*|poison\w*|i have|ive got|there is|theres|traces?|detect\w*|wont go|not zero|still|com(es|ing) back|off the|(not|isnt|never) (going|coming) down|stuck|gone up)\b/;
/** "Is my nitrite level ok" asks about this tank, "where does ammonia come from" does not. */
const OWN_TOXIN =
  /\b(my|our|the) (\w+ ){0,2}(ammonia|nitrites?)\b(?! (tests?|kits?|cycle)\b)|^(ammonia|nitrites?)\W*$/;

/** Ammonia or nitrite without a number. */
function answerToxins(c: Context): Draft {
  const nitrite =
    (calledHigh(c.q.text) ?? (/\bnitrites?\b/.test(c.q.text) ? "nitrite" : "ammonia")) ===
    "nitrite";
  const article = nitrite ? "nitrite-and-chloride" : "ammonia-toxicity";
  const s = say.water;
  const toxin = nitrite ? "nitrite" : "ammonia";
  const value = c.test?.[toxin];
  const why = /^(why|how come|how did|what (caused|causes|is causing))\b/.test(c.q.text);
  if (!TOXIN_ALARM.test(c.q.text) && !calledHigh(c.q.text)) {
    const remedy = LOWER.test(c.q.text) || /\bget\b.*\bdown\b/.test(c.q.text);
    if (value === 0 && (remedy || OWN_TOXIN.test(c.q.text)))
      return c.design.status === "running" && c.kept.length && !waterFirst(c)
        ? {
            verdict: "yes",
            headline: s.levelOk(toxin),
            reasons: [reason(s.filterWorks)],
            sources: citeArticles(c.kb, "reading-test-results", article),
            followUps: [say.ask.waterChange, say.ask.parameters, say.ask.status],
          }
        : answerReading(c);
    if (!remedy)
      return OWN_TOXIN.test(c.q.text)
        ? value === undefined
          ? withoutTest(c)
          : answerReading(c)
        : aboutToxin(c, toxin, article);
  }
  const last = toxinPlan(c, c.test ?? {});
  // "High" without a number is taken as serious.
  const plan: ToxinPlan = last.trapped
    ? last
    : { ...last, percent: 50, first: s.changeNow(50, changeVolume(c, 50)) };
  const cycling = c.design.status !== "running";
  const mayBeTrapped =
    !nitrite &&
    !plan.trapped &&
    (c.test?.ph ?? c.design.water.ph) < TRAPPED_AMMONIA.belowPh &&
    !(cycling && !c.kept.length);
  const harmed = nitrite ? harmedBySalt(c) : null;
  const salt =
    nitrite && !harmed && c.kept.length ? quote(c, [article], 4, "using salt chloride") : [];
  const bind = mayBeTrapped ? reason(s.bindIfHigh(TRAPPED_AMMONIA.fromPpm), "warn") : null;
  const body: Pick<Draft, "headline" | "steps" | "reasons" | "sections"> = cycling
    ? { ...whileCycling(c, plan), reasons: [bind] }
    : {
        headline: why ? point(s.cause).text : s.harmful(nitrite ? "nitrite" : "ammonia"),
        steps: [
          bind,
          reason(plan.first),
          ...thenOf(plan),
          reason(s.addAir),
          reason(s.feedNothing),
          reason(s.retestDaily),
        ],
        reasons: [harmed ? reason(s.saltNot(harmed), "warn") : null, ...salt],
        sections: [{ title: say.health.why, points: [reason(s.cause)] }],
      };
  return {
    verdict: "info",
    severity: cycling ? undefined : "stop",
    ...body,
    actions: [cycling && !c.kept.length ? null : planChange(c, plan.percent)],
    sources: [
      ...citeArticles(c.kb, article),
      ...citeProblems(c.kb, nitrite ? "nitrite-poisoning" : "ammonia-poisoning"),
    ],
    followUps: [say.ask.speedCycle, say.ask.whenFish, say.ask.status],
  };
}

/** "Where does ammonia come from": what the guide says, after a warning when the last test found some. */
function aboutToxin(c: Context, toxin: Toxin, article: string): Draft {
  const draft = passage(
    c,
    [toxin === "ammonia" && /\b(from|causes?|why)\b/.test(c.q.text) ? "nitrogen-cycle" : article],
    [say.ask.speedCycle, say.ask.waterChange, say.ask.status],
  );
  return {
    ...draft,
    reasons: [...(waterFirst(c) ? holdReasons(c) : []), ...(draft.reasons ?? [])],
  };
}

/** How a value that the glossary explains stands in this tank. Null for every other term. */
export function ownValue(c: Context, id: string): Reason | null {
  const s = say.water;
  if (id === "ammonia" || id === "nitrite") {
    const value = c.test?.[id];
    if (value === undefined) return reason(s.noTest);
    const text = `${say.animals.toxins(say.animals.toxin(id, String(value)))}.`;
    return reason(text, value > 0 && c.design.status === "running" ? "warn" : undefined);
  }
  if (id !== "ph" && id !== "gh" && id !== "kh") return null;
  const value = c.design.water[id];
  const range = id === "kh" ? null : parameterWindow(c.design, c.kb)[id];
  const suits = id === "kh" ? value >= LOW_KH : !range || !outside(value, [range.low, range.high]);
  return reason((suits ? s.suits : s.suitsNot)(s.names[id], show(c, id, value)));
}

/* --------------------------------------------------------- water change */

/** How close new water has to be to the tank, C. From the library's daily routine for a new filter. */
const MATCH_WITHIN_C = 2;

/** The regular water change in the plan. */
function routineText(c: Context): string {
  const s = say.water;
  const { percent, everyDays } = plannedWaterChange(c.design, c.kb);
  const litres = changeVolume(c, percent);
  return everyDays < 7 ? s.changeTwice(percent, litres) : s.changeWeekly(percent, litres);
}

/** Where nitrate settles, in the words of the forecast in Plan, or null while it has not settled there. */
function settlesInPlan({ design, kb }: Context, waterChange: WaterChange): string | null {
  const days = design.status === "running" ? 42 : 84;
  const points = forecast(design, kb, { days, method: "fishless", waterChange });
  const line = adviceFrom(points).find(({ id }) => id === "nitrate-settles");
  return line ? `${line.text}.` : null;
}

export function answerWaterChange(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.water;
  const { percent, everyDays } = plannedWaterChange(design, kb);
  const routine = routineText(c);
  const { tapNitrate, tapTreatment, tempC } = design.water;
  const { co2, lightLevel } = design.equipment;
  const settled = settledNitrate({
    tapNitrate,
    risePerDay: nitrateRise(design, kb),
    percent,
    everyDays,
  });
  const share = /\b(\d{1,3})\s*(?:%|percent)/.exec(q.text)?.[1];
  const asked = /\ball (of )?(the|my) water\b/.test(q.text) ? 100 : share ? Number(share) : null;
  const how = /\bhow (do|should|to)\b/.test(q.text);
  // A bad test decides how much to change today, whatever the routine is.
  const urgent = waterFirst(c);
  // Water this old has to be renewed in steps.
  const nitrate = c.test?.nitrate ?? 0;
  const limit = nitrateTarget(design, kb);
  const high = !urgent && nitrate > limit ? nitrateChange(design, kb, nitrate) : null;
  const old = nitrate > OLD_WATER_PPM ? high : null;
  const most = old?.percent ?? 50;
  // What brings nitrate down to its target, for a test that found too much.
  const step = high ? s.changeNow(high.percent, changeVolume(c, high.percent)) : null;
  // "And how often", after the answer that told how much.
  const often = /\bhow (often|many times|frequent\w*|regular\w*)\b/.test(q.typed ?? q.text);
  const again = urgent
    ? s.changeUntilZero
    : high
      ? high.everyDays
        ? s.changeAgain(high.everyDays)
        : s.changeOnceThen(routine)
      : null;
  const fresh = freshSoil(design, c.now);
  const guide = q.walstad === "changes" || fresh ? kb.articlesById.get("dirted-tank") : undefined;
  const base = {
    actions: [
      planChange(c, urgent?.percent ?? high?.percent ?? percent),
      guide ? openRecord("articles", guide) : null,
    ],
    sources: citeArticles(
      kb,
      ...(guide ? [guide.id] : []),
      "water-change-sizing",
      "weekly-and-monthly-maintenance",
      "chlorine-and-chloramine",
    ),
    followUps: [say.ask.lowerNitrate, say.ask.tasks, say.ask.parameters],
  };
  const prepare = [
    guide ? reason(fresh ? say.walstad.tests : say.walstad.changes) : null,
    reason(s.changeTreat[tapTreatment]),
    reason(
      s.changeHow(fmtTemp(tempC, prefs), fmtTempStep(MATCH_WITHIN_C, prefs, { atMost: true })),
    ),
  ];
  if (asked !== null && !urgent?.trapped)
    return {
      ...base,
      verdict: asked > most ? "maybe" : "yes",
      headline:
        asked > 50 ? s.changeTooMuch(asked) : asked > most && step ? step : s.changeOk(asked),
      reasons: [
        urgent ? reason(urgent.first, "warn") : null,
        asked > 50 && step ? reason(step) : null,
        old?.everyDays ? reason(s.changeRepeat(old.everyDays)) : null,
        asked > 50 ? reason(s.changeTooMuchDetail, "note") : null,
        reason(`${s.changeRoutine} ${routine}`),
        ...prepare,
      ],
    };
  // Without animals nothing in the water harms anyone, and the bacteria need the ammonia.
  if (design.status === "cycling" && !c.kept.length && !fresh)
    return {
      ...base,
      verdict: "info",
      headline: s.changeCycling,
      reasons: quote(c, ["fishless-cycling"], 4, "nitrite below 5 change half the water pH KH"),
      actions: [],
      sources: citeArticles(kb, "fishless-cycling", "water-change-sizing"),
    };
  // No routine keeps up with far too many animals.
  const hopeless = settled > 2 * limit && c.stock.percent > FULL_PERCENT;
  return {
    ...base,
    verdict: "info",
    headline: (often ? again : null) ?? urgent?.first ?? step ?? routine,
    reasons: [
      often && again && urgent ? reason(urgent.first, "warn") : null,
      often && again && !urgent && step ? reason(step) : null,
      hopeless ? reason(s.changeNotEnough(Math.round(c.stock.percent)), "stop") : null,
      high ? reason(s.nitrate(s.ppm(nitrate), limit), "warn") : null,
      urgent?.then ? reason(urgent.then, "warn") : null,
      high?.everyDays ? reason(s.changeRepeat(high.everyDays)) : null,
      urgent || high ? reason(`${s.changeRoutine} ${routine}`) : null,
      co2 === "injected" && lightLevel === "high" ? reason(s.changeCo2) : null,
      reason(settlesInPlan(c, { percent, everyDays }) ?? s.changeSettles(Math.round(settled))),
      ...prepare,
      ...(how
        ? quote(c, ["weekly-and-monthly-maintenance"], 4, "weekly water change siphon refill")
        : [reason(s.changeOver)]),
    ],
  };
}

/* --------------------------------------------------------------- cycle */

/** The readings of ammonia and nitrite for a sentence. Null when nobody tested for it. */
const toxinTexts = (test: TestValues | null): [string | null, string | null] => {
  const text = (value: number | undefined): string | null =>
    value === undefined ? null : String(value);
  return [text(test?.ammonia), text(test?.nitrite)];
};

/** The numbered steps of a guide, each with the sentence or so that explains it. */
const guideSteps = ({ kb }: Context, id: string): Reason[] =>
  (kb.articlesById.get(id)?.sections ?? []).flatMap(({ body }) =>
    [...body.matchAll(/^Step \d+\. (.+)$/gm)].map(([, text]) => reason(opening(text, 180))),
  );

export function answerCycle(c: Context): Draft {
  const { q, design, kb, now, test } = c;
  const s = say.cycle;
  const sources = citeArticles(kb, "fishless-cycling", "seeding-a-filter", "stocking-order");
  const followUps = [say.ask.speedCycle, say.ask.order, say.ask.waterChange];

  if (/\bfish in\b(?! (on|the|my|a|today|now)\b)/.test(q.text) && !ADD_ANY.test(q.said))
    return passage(c, ["fish-in-cycling"], followUps);
  if (/\border\b|\bfirst\b(?! day)/.test(q.text)) return answerOrder(c);
  if (!q.animals.length && freshSoil(design, now)) return answerWalstad(c, "cycle");
  if (/\b(speed|faster|quick(er|ly)?|shorten|instant|bottled|seed)\b/.test(q.text))
    return {
      verdict: "yes",
      headline: s.faster,
      reasons: quote(c, ["seeding-a-filter"], 5),
      sources: citeArticles(kb, "seeding-a-filter", "fishless-cycling"),
      followUps: [say.ask.whenFish, say.ask.order],
    };
  if (/\bhow (do|should|can|to)\b/.test(q.text) && /\bcycl/.test(q.text))
    return {
      verdict: "info",
      headline: s.steps,
      steps: guideSteps(c, "fishless-cycling"),
      reasons: [reason(filterProof(c))],
      sources,
      followUps: [say.ask.speedCycle, say.ask.whenFish, say.ask.order],
    };

  const lastTest =
    test && (test.ammonia !== undefined || test.nitrite !== undefined)
      ? reason(s.lastTest(...toxinTexts(test)))
      : null;
  // "How long does a new tank take" is not about one that has been running for months.
  const inGeneral =
    JUST_STARTED.test(q.text) ||
    /\bnew filter\b|\bthe (first|same) day\b|\bhow long\b.*\b(cycl|set ?up)/.test(q.text);
  const status = inGeneral ? "planning" : design.status;
  if (status === "running") {
    const ready = readiness(c.design, kb, c.now);
    const poor = poorWater(c);
    const next = [say.ask.whatNext, say.ask.order, say.ask.acclimate];
    if (ready.state === "toxic") {
      const plan = toxinPlan(c, test ?? {});
      return {
        verdict: "no",
        headline: s.notNow(say.animals.toxinsDetail),
        reasons: [reason(plan.first, "warn"), plan.then ? reason(plan.then) : null, lastTest],
        actions: [planChange(c, plan.percent)],
        sources: [...citeArticles(kb, "reading-test-results"), ...sources],
        followUps: [say.ask.reading(ready.toxin, ready.ppm), ...next],
      };
    }
    const aboutCycle = /\bcycl/.test(q.text);
    const percent = Math.round(c.stock.percent);
    if (!poor && !aboutCycle && percent > FULL_PERCENT && !q.animals.length)
      return {
        verdict: "no",
        headline: say.animals.roomNone(percent),
        reasons: [lastTest],
        actions: [{ type: "open-page", page: "stock", label: say.actions.openStock }],
        sources,
        followUps: [say.ask.stocked, ...next],
      };
    if (poor && !aboutCycle)
      return {
        verdict: "no",
        headline: s.notNow(`${poor.problem}.`),
        reasons: [reason(poor.detail, "warn"), lastTest],
        actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
        sources: citeArticles(kb, "reading-test-results"),
        followUps: [say.ask.parameters, say.ask.status, ...next],
      };
    const missing = ready.state === "untested" ? ready.missing : null;
    const empty = !c.kept.length;
    const [when, whether] = missing
      ? [s.readyIf(missing), s.cycledIf(missing)]
      : empty
        ? [s.readyEmpty, s.cycledEmpty]
        : [s.ready, s.cycled];
    return {
      verdict: missing || empty ? "maybe" : "yes",
      headline: aboutCycle ? whether : when,
      reasons: [
        lastTest ?? reason(s.noTest),
        empty ? reason(filterProof(c)) : null,
        aboutCycle || empty
          ? null
          : reason(
              (percent > COMFORT_PERCENT ? say.animals.roomTight : say.animals.roomFor)(percent),
            ),
        reason(s.readyDetail),
        aboutCycle ? reason(s.established) : null,
      ],
      sources,
      followUps: next,
    };
  }

  const cycling = status === "cycling";
  const start: TankDesign = cycling ? design : { ...design, status: "planning", startedAt: null };
  const points = forecast(start, kb, { days: 120, method: "fishless" });
  const ready = points.find((p) => p.phase !== "cycling")?.day ?? points.length;
  const { ammoniaPeak, nitritePeak } = summarise(points.slice(0, ready + 1));
  const elapsed =
    cycling && design.startedAt
      ? // Calendar days, as the jobs in Plan count them.
        Math.max(0, dayNumber(now) - dayNumber(design.startedAt))
      : 0;
  const left = ready - elapsed;
  const later = ready < points.length ? laterGroup(c) : null;
  if (later && !inGeneral) {
    const names = listNames(later.species.map((x) => pluralName(x.name)));
    return {
      verdict: "info",
      headline: s.onDay(names, ready + arrivalDay(later)),
      reasons: [
        reason(later.why),
        elapsed > 0 ? reason(s.day(elapsed)) : null,
        reason(s.readyAround(ready)),
        lastTest,
        reason(filterProof(c)),
      ],
      actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
      sources: citeArticles(kb, "stocking-order", "fishless-cycling"),
      followUps,
      about: { animals: later.species.map((x) => ({ id: x.id, count: null })) },
    };
  }
  const old = ready < points.length && !inGeneral ? oldTankGroup(design, kb) : null;
  // The forecast is good to about a quarter either way.
  const inWeeks = (days: number): number => Math.max(1, Math.round(days / 7));
  const weeks = s.weeks(inWeeks(left * 0.8), inWeeks(left * 1.25));
  // "Can I add fish now" and "is it cycled" want a yes or a no, "when can I" a time.
  const yesOrNo =
    /\b(can|could|should|may) i\b(?<!\b(when|how (long|soon)) (can|could|should|may) i)|^is\b/.test(
      q.text,
    );
  return {
    verdict: yesOrNo && !inGeneral ? "no" : "info",
    headline: cycling
      ? left <= 3
        ? s.soon
        : yesOrNo
          ? s.waitMore(weeks)
          : s.left(weeks)
      : yesOrNo
        ? s.wait(weeks)
        : s.after(weeks),
    reasons: [
      cycling ? reason(s.day(Math.max(1, elapsed))) : null,
      lastTest ?? (cycling ? reason(s.noTest) : null),
      reason(filterProof(c)),
      old &&
        reason(
          RECOMMEND_COPY.cautions.oldTank(
            listNames(old.species.map((x) => pluralName(x.name))),
            ready + arrivalDay(old.stage),
          ),
        ),
      // Behind a tank that holds animals or is nearly ready.
      left > 3 && animalsInside(design) !== "yes"
        ? reason(s.peak(String(round1(ammoniaPeak)), String(round1(nitritePeak))))
        : null,
      reason(s.seed),
      reason(s.readyDetail),
    ],
    actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
    sources,
    followUps,
  };
}

/**
 * The group of animals that a question names, or else the first one of the plan, when that goes in later than the first day the
 * filter is ready.
 */
function laterGroup(c: Context): (StockingStage & { species: Species[] }) | null {
  const named = c.q.animals.map((animal) => resolveAnimal(c, animal));
  const asked = new Set(named.map((x) => x.species.id));
  // "When can I add shrimp" may be about animals that are not in the plan yet.
  const wanted = named.filter((x) => !countIn(c, x.species.id));
  const planned = withAdditions(
    c.design,
    wanted.map(({ species, count }) => ({ speciesId: species.id, count })),
  );
  const stages = stockingOrder(planned, c.kb).map((stage) => ({
    ...stage,
    species: stage.animals.flatMap(({ speciesId }) => c.kb.speciesById.get(speciesId) ?? []),
  }));
  const found = asked.size
    ? stages.find((stage) => stage.species.some((x) => asked.has(x.id)))
    : // Groups that are in already wait for nothing.
      /\bcycl/.test(c.q.text)
      ? stages[0]
      : stages.find((_, i) => !c.design.tasksDone[`${ADD_ANIMALS_JOB}${i + 1}`]);
  return found && found.week > 0 ? found : null;
}

function answerOrder(c: Context): Draft {
  const { design, kb } = c;
  const s = say.cycle;
  const stages = stockingOrder(design, kb).map(({ week, animals }) => ({
    week,
    names: listNames(
      animals.flatMap((a) => {
        const species = kb.speciesById.get(a.speciesId);
        return species ? [countName(species, a.count)] : [];
      }),
    ),
  }));
  const [first, ...later] = stages;
  return {
    verdict: "info",
    headline: first ? s.order(first.names) : s.orderEmpty,
    reasons: [
      ...later.map((stage) => reason(s.orderWeek(stage.week, stage.names))),
      first ? reason(s.orderWhy) : null,
      reason(s.readyDetail),
    ],
    actions: [{ type: "open-page", page: "plan", label: say.actions.openPlan }],
    sources: citeArticles(kb, "stocking-order", "adding-new-fish"),
    followUps: [say.ask.whenFish, say.ask.acclimate, say.ask.quarantine],
  };
}

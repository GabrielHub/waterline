import { advisorCopy as say } from "../../copy/advisor";
import { calmOutlet } from "../../copy/flow";
import type { Plant } from "../../data/schema";
import {
  COLD_ROOM_C,
  equipmentFor,
  FILTER_ROWS,
  heaterRow,
  heaterYearWatts,
} from "../../domain/budget";
import {
  filterFlow,
  heaterSize,
  heatLossPerDegree,
  lightPlan,
  REAL_FLOW,
} from "../../domain/calculators";
import type { FlowNeed } from "../../domain/calculators";
import { checkTank, parameterWindow, ruleOf } from "../../domain/compatibility";
import { checkFlow } from "../../domain/flow";
import { grossLitres } from "../../domain/geometry";
import { listNames, lowerName, pluralName } from "../../domain/names";
import { STRONGEST_HEATER } from "../../domain/productFit";
import type { EquipmentSpec, LightLevel, TankDesign } from "../../domain/types";
import { fmtRange, fmtTemp, fmtTempStep, fmtVolume } from "../../domain/units";
import { citeArticles, citeProblems, issueReason, openRecord, reason, sourceOf } from "../context";
import type { Context, Draft } from "../context";
import { resolveAnimal } from "../trial";
import type { AdvisorAction, AnswerSource, Reason } from "../types";
import { citePlants } from "./plants";
import { holdReasons, nameOfRecord, planChange, quote, waterFirst } from "./shared";

const LEVEL: Record<LightLevel, number> = { low: 0, medium: 1, high: 2 };
const LEVELS = ["low", "medium", "high"] as const;
const NEW_TANK_DAYS = 21;

const plantsIn = (c: Context): Plant[] =>
  c.design.plants.flatMap((p) => (p.count > 0 ? (c.kb.plantsById.get(p.plantId) ?? []) : []));

const isNew = ({ design, now }: Context): boolean =>
  design.status !== "running" ||
  (design.startedAt !== null &&
    now.getTime() - Date.parse(design.startedAt) < NEW_TANK_DAYS * 86_400_000);

const setEquipment = (label: string, patch: Partial<EquipmentSpec>): AdvisorAction => ({
  type: "set-equipment",
  patch,
  label,
});

/* --------------------------------------------------------------- light */

export function answerLight(c: Context): Draft {
  const { q, design, kb } = c;
  const s = say.light;
  const { equipment, tank } = design;
  const plants = /\b(no|without) (live |real )?plants\b/.test(q.text) ? [] : plantsIn(c);
  const names = say.plants.levels;
  const need = plants.length ? LEVELS[Math.max(...plants.map((p) => LEVEL[p.light]))] : "none";
  const demanding = plants.filter((p) => p.light === need);
  const co2 = equipment.co2 === "injected";
  const plan = lightPlan({ need, co2, isNew: isNew(c), tankL: grossLitres(tank) });
  const [from, to] = plan.hours;
  const sources = [
    ...citeArticles(kb, "photoperiod-and-timers", "lighting-and-par"),
    ...citePlants(...demanding.slice(0, 2)),
  ];
  const followUps = [say.ask.co2, say.ask.whatPlants, say.ask.algae];

  const hours: Reason[] = [
    reason(
      `${s.hoursNow(equipment.lightHours)}${equipment.lightHours > to ? ` ${s.hoursLong}` : equipment.lightHours < from ? ` ${s.hoursShort}` : ""}`,
      equipment.lightHours > to + 1 ? "warn" : undefined,
    ),
  ];
  const setHours =
    equipment.lightHours > to || equipment.lightHours < from
      ? setEquipment(say.actions.lightHours(to), { lightHours: to })
      : null;
  const have = equipment.lightLevel;
  const strong = have === "high" && !co2 && need !== "none";

  if (/\b(night|overnight|all day|24)\b/.test(q.text)) {
    const off = /\boff\b/.test(q.text);
    return {
      verdict: off ? "yes" : "no",
      headline: off ? s.nightOff : s.night,
      reasons: [
        reason(s.hours(from === to ? String(to) : `${from} to ${to}`)),
        ...hours,
        reason(s.timer),
      ],
      actions: [setHours],
      sources,
      followUps,
    };
  }

  const aboutStrength =
    /\b(strong|bright|enough|level|which|what (kind|type|sort)|what light|par|lumens?|watts?|weak|too much|power|need)\b/.test(
      q.text,
    ) && !/\bhow (long|many hours)\b|\bhours\b/.test(q.text);
  if (!aboutStrength)
    return {
      verdict: "info",
      headline: s.hours(from === to ? String(to) : `${from} to ${to}`),
      reasons: [
        ...hours,
        isNew(c) && plants.length ? reason(s.hoursNew) : null,
        strong ? reason(s.algaeRisk, "warn") : null,
        reason(s.timer),
      ],
      actions: [setHours, strong ? lowerLight() : null],
      sources,
      followUps,
    };

  const target = need === "none" ? null : need;
  const weak = target !== null && LEVEL[have] < LEVEL[target] && !plan.capped;
  const amount =
    plan.lumens && plan.par
      ? reason(
          s.amount(
            plan.lumens
              .map((l) => (Math.round(l / 100) * 100).toLocaleString("en-US"))
              .join(" to "),
            plan.par.join(" to "),
          ),
        )
      : null;
  return {
    verdict: need === "none" ? "info" : weak ? "no" : strong ? "maybe" : "yes",
    headline:
      need === "none"
        ? s.noPlants
        : weak
          ? s.tooLow(names[have])
          : strong
            ? s.tooHigh(names[have])
            : s.enough(names[have]),
    reasons: [
      need === "none"
        ? null
        : reason(
            s.needs(listNames(demanding.map((p) => lowerName(p.name))), names[need]),
            weak ? "warn" : undefined,
          ),
      amount,
      plan.capped || strong ? reason(plan.capped ? s.capped : s.algaeRisk, "note") : null,
      strong ? reason(s.shade) : null,
      ...hours,
    ],
    actions: [
      weak ? setEquipment(say.actions.lightLevel(names[target]), { lightLevel: target }) : null,
      strong ? lowerLight() : null,
      setHours,
    ],
    sources,
    followUps,
  };
}

const lowerLight = (): AdvisorAction =>
  setEquipment(say.actions.lightLevel(say.plants.levels.medium), { lightLevel: "medium" });

/* ----------------------------------------------------------------- co2 */

export function answerCo2(c: Context): Draft {
  const { q, design, kb } = c;
  const s = say.co2;
  const injected = design.equipment.co2 === "injected";
  const plants = [...plantsIn(c), ...q.plants.map((p) => p.item)];
  const needy = plants.filter((p) => p.co2 === "required");
  const fonder = plants.filter((p) => p.co2 === "helpful");
  const comfort = kb.parametersById.get("co2-comfort-limit-fish")?.value;
  const danger = kb.parametersById.get("co2-danger-level-fish")?.value;
  const limit =
    comfort !== undefined && danger !== undefined ? reason(s.limit(comfort, danger)) : null;
  const sources = [
    ...citeArticles(kb, "co2-and-drop-checkers"),
    ...citePlants(...[...needy, ...fonder].slice(0, 3)),
  ];
  const followUps = [say.ask.light, say.ask.whatPlants, say.ask.algae];

  if (
    injected ||
    /\b(how much|how many|level|bubbles?|safe|harm|ppm|dangerous|drop checker|set)\b/.test(q.text)
  )
    return {
      verdict: "info",
      headline: /\b(when|time|timer|hours?|night|overnight|before|come on)\b/.test(q.text)
        ? s.timing
        : injected
          ? s.have
          : s.target,
      reasons: [limit, reason(s.slowly), reason(s.checker), reason(s.timing)],
      sources,
      followUps,
    };

  const strong = design.equipment.lightLevel === "high" && plants.length > 0;
  const named = (list: readonly Plant[]): string =>
    listNames([...new Set(list.map((p) => lowerName(p.name)))]);
  return {
    verdict: needy.length ? "yes" : "no",
    headline: needy.length ? s.yes(named(needy)) : plants.length ? s.no : s.noPlants,
    reasons: [
      strong ? reason(s.strongLight, "warn") : null,
      fonder.length ? reason(s.helpful(named(fonder))) : null,
      reason(s.effort),
      needy.length ? limit : null,
    ],
    actions: [
      needy.length || strong ? setEquipment(say.actions.co2, { co2: "injected" }) : null,
      strong ? lowerLight() : null,
    ],
    sources,
    followUps,
  };
}

/* -------------------------------------------------------------- filter */

/** "Canister filter, medium (150 to 350 L)" is "a medium canister filter" in a sentence. */
export function gearName(title: string): string {
  const [type, size] = title
    .replace(/\s*\(.*\)/, "")
    .split(", ")
    .map((part) => lowerName(part));
  const name = size ? `${size} ${type}` : type;
  return `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}

/** The filter type for a tank: sponge for nurseries and tiny tanks, hang-on for the middle, canister above. */
function filterPattern(c: Context, litres: number, need: FlowNeed): RegExp {
  const small =
    c.kept.length > 0 && c.kept.every((k) => k.species.kind !== "fish" || k.species.sizeCm < 3);
  if (small || (need === "gentle" && litres < 76)) return /^sponge/;
  return litres < 150 ? /^hang-on/ : /^canister-filter-(small|medium|large|extra)/;
}

export function answerFilter(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.filter;
  const litres = grossLitres(design.tank);
  const { equipment } = design;
  const article = citeArticles(kb, "choosing-a-filter-and-flow");
  const followUps = [say.ask.waterChange, say.ask.stocked, say.ask.running];

  if (/\b(night|off|unplug)\b/.test(q.text)) {
    const howLong = /\bhow (long|many hours)\b/.test(q.text);
    return {
      verdict: howLong ? "info" : "no",
      headline: howLong ? s.offFor : s.night,
      reasons: quote(c, ["choosing-a-filter-and-flow", "nitrogen-cycle"], 3),
      sources: article,
      followUps,
    };
  }
  const type = /\b(sponge|hang on back|internal|canister|matten|undergravel) filters?\b/.exec(
    q.text,
  )?.[1];
  if (type && /\b(enough|good|ok|okay|work|suitable|suit|use)\b/.test(q.text)) {
    const row = equipmentFor(kb, "filter", litres, new RegExp(`^${type.replaceAll(" ", "-")}`));
    return {
      verdict: row ? "yes" : "no",
      headline: row ? s.choose(gearName(row.name)) : s.wrongSize(type),
      reasons: row
        ? [
            reason(row.bestFor),
            reason(row.drawbacks),
            reason(s.price(fmtRange("money", row.priceUsd, prefs))),
          ]
        : quote(c, ["choosing-a-filter-and-flow"], 4),
      actions: [row ? openRecord("equipment", row) : null],
      sources: [...article, ...(row ? [sourceOf({ kind: "equipment", item: row })] : [])],
      followUps,
    };
  }
  if (/\b(clean(ing)?|rinse|wash|replace|cartridge|media|carbon|sponge)\b/.test(q.text)) {
    const water = waterFirst(c);
    return {
      verdict: "info",
      headline: water ? s.cleanLater : s.clean,
      reasons: [
        water ? reason(water.first, "warn") : null,
        ...quote(c, ["choosing-a-filter-and-flow"], 5, `${q.text} cleaning bacteria media`),
      ],
      sources: article,
      followUps,
    };
  }

  const { need, low, high, fit, calm } = checkFlow(design, kb);
  const range = filterFlow(litres, need);
  const none = fit === "none";
  const issues = checkTank(design, kb, prefs).filter(
    (i) => i.topic === "flow" || ruleOf(i) === "no-filter",
  );
  const weak = none || fit === "weak";
  const strong = fit === "strong";
  // The filter in the plan is the first choice, as on the Plan page, as long as it does the job.
  const pick =
    (weak || strong
      ? undefined
      : equipmentFor(kb, "filter", litres, FILTER_ROWS[equipment.filterType])) ??
    equipmentFor(kb, "filter", litres, filterPattern(c, litres, need));
  const pickName = pick && gearName(pick.name);
  const choosing =
    /\b(which|what (kind|type|sort|filter|size)|best|recommend|suggest|get|buy)\b/.test(q.text);
  const source: AnswerSource[] = pick ? [sourceOf({ kind: "equipment", item: pick })] : [];
  const flow = (l: number): string => fmtVolume(Math.round(l / 10) * 10, prefs);
  const suggestion =
    pick && pickName && (choosing || weak)
      ? [
          choosing ? null : reason(s.choose(pickName)),
          reason(pick.bestFor),
          reason(s.price(fmtRange("money", pick.priceUsd, prefs))),
        ]
      : [];
  const target = Math.round((low + high) / 2);
  const tooMuch = /\b(too (strong|powerful|much|fast|big)|less (flow|current)|slow down)\b/.test(
    q.text,
  );
  // "Do I need a bigger filter" is a yes when the planned one is too weak.
  const stronger =
    /\b(bigger|stronger|larger|better|new|(more|extra) (powerful|flow|filtration)|upgrade|second|another)\b/.test(
      q.text,
    );
  const second = /\b(second|another|two|2|extra) filters?\b/.test(q.text);
  const crowded = c.stock.percent > 100;
  const [verdict, headline]: [Draft["verdict"], string] =
    stronger && crowded && !(weak && /\bneed\b/.test(q.text))
      ? ["no", say.basics.changesNoRoom]
      : second && !weak
        ? /^can\b/.test(q.text)
          ? ["yes", s.twoFine]
          : ["no", s.oneEnough]
        : choosing && pickName
          ? ["info", s.choose(pickName)]
          : none
            ? ["no", s.none]
            : weak
              ? stronger
                ? ["yes", s.needsMore]
                : ["no", s.weak]
              : strong
                ? ["maybe", s.strong]
                : stronger
                  ? ["no", s.oneEnough]
                  : ["yes", tooMuch ? s.gentleEnough : s.enough];

  return {
    verdict,
    headline,
    reasons: [
      reason(
        s.flow(
          `${low} to ${high}`,
          s.perHour(
            fmtRange(
              "volume",
              [Math.round(range[0] / 10) * 10, Math.round(range[1] / 10) * 10],
              prefs,
            ),
          ),
        ),
        weak && !choosing ? "warn" : undefined,
      ),
      none ? null : reason(s.now(String(equipment.turnover), flow(equipment.turnover * litres))),
      reason(s.needs[need]),
      calm.length ? reason(calmOutlet(listNames(calm.map((x) => pluralName(x.name))))) : null,
      ...issues.map(issueReason),
      ...suggestion,
      reason(s.real(REAL_FLOW * 100)),
    ],
    actions: [
      weak
        ? setEquipment(say.actions.turnover, {
            turnover: target,
            ...(none
              ? { filterType: litres < 76 ? "sponge" : litres < 150 ? "hob" : "canister" }
              : {}),
          })
        : null,
      pick ? openRecord("equipment", pick) : null,
    ],
    sources: [...article, ...source],
    followUps,
  };
}

/* -------------------------------------------------------------- heater */

/** What a heated room keeps an unheated tank at. */
const ROOM_WATER_C = 20;
const TOO_STRONG = /\b(too (much|strong|powerful|big|hot|many)|cook|boil|overheat|fry|overkill)\b/i;

export function answerHeater(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.heater;
  const { tank, water, equipment } = design;
  const { tempC } = parameterWindow(design, kb);
  const roomC = design.costs?.roomTempC ?? COLD_ROOM_C;
  const size = heaterSize({ ...tank, targetC: water.tempC, roomC });
  const pick = size ? heaterRow(kb, size.eachW) : undefined;
  const sources = [
    ...citeArticles(kb, "heaters-and-wattage"),
    ...(pick ? [sourceOf({ kind: "equipment", item: pick })] : []),
  ];
  const followUps = [say.ask.temperature, say.ask.running, say.ask.filter];
  // "Do goldfish need a heater?" is about goldfish, whoever else lives here.
  const named = q.animals.map((a) => resolveAnimal(c, a).species);
  const span = named.length
    ? {
        low: Math.max(...named.map((x) => x.tempC[0])),
        high: Math.min(...named.map((x) => x.tempC[1])),
      }
    : tempC;
  const unneeded = span !== null && span.low <= ROOM_WATER_C && span.high >= ROOM_WATER_C;
  const without = /\b(without|skip|leave out|unheated)\b/.test(q.text);
  const whether =
    /\b(need|necessary|without|skip|unheated)\b/.test(q.text) &&
    !/\b(size|watts?|big|what|which)\b/.test(q.text);

  if ((unneeded && (whether || !equipment.heater)) || !size)
    return {
      verdict: without ? "yes" : "no",
      headline: named.length ? s.noneFor(pluralName(named[0].name)) : s.none,
      reasons: [
        span ? reason(s.noneDetail(fmtRange("temp", [span.low, span.high], prefs))) : null,
        reason(s.thermometer),
      ],
      actions:
        equipment.heater && !named.length
          ? [
              {
                type: "set-temperature",
                tempC: ROOM_WATER_C,
                label: say.actions.temperature(fmtTemp(ROOM_WATER_C, prefs)),
              },
            ]
          : [],
      sources,
      followUps,
    };

  // "Will a 50w heater work": the one they have or hold in their hands.
  const offered = Number(/\b(\d{2,4}) ?w(atts?)?\b/.exec(q.raw.toLowerCase())?.[1] ?? 0);
  const told = s.watts(size.count, size.eachW);
  const judged: Pick<Draft, "verdict" | "headline"> | null = !offered
    ? null
    : offered * size.count < size.neededW
      ? { verdict: "no", headline: s.tooWeak(offered) }
      : TOO_STRONG.test(q.raw) || offered > size.eachW * STRONGEST_HEATER
        ? offered > size.eachW * STRONGEST_HEATER
          ? { verdict: "maybe", headline: s.tooStrong(offered) }
          : { verdict: "no", headline: s.notTooStrong(offered) }
        : size.count > 1
          ? { verdict: "yes", headline: s.useTwo(offered, size.count) }
          : { verdict: "yes", headline: s.enough(offered) };
  const coldest = named[0] ? pluralName(named[0].name) : tempC && nameOfRecord(c, tempC.lowFrom);
  const lidSaving =
    1 - heatLossPerDegree({ ...tank, lid: true }) / heatLossPerDegree({ ...tank, lid: false });
  return {
    verdict: whether ? (without ? "no" : "yes") : "info",
    headline: whether ? (without ? s.notWithout : s.yes) : s.size(told),
    ...judged,
    reasons: [
      judged ? reason(s.better(told)) : null,
      // A heater can stick at any strength, and a strong one does more harm until somebody sees it.
      judged &&
      offered >= size.neededW &&
      (TOO_STRONG.test(q.raw) || offered > size.eachW * STRONGEST_HEATER)
        ? reason(say.products.tooHot, offered > size.eachW * STRONGEST_HEATER ? "warn" : undefined)
        : null,
      whether && span && coldest ? reason(s.yesDetail(coldest, fmtTemp(span.low, prefs))) : null,
      whether && !judged ? reason(s.size(told)) : null,
      reason(
        s.lift(
          fmtTemp(water.tempC, prefs),
          fmtTemp(roomC, prefs),
          Math.round(size.neededW / 5) * 5,
        ),
      ),
      size.count > 1 ? reason(s.two) : null,
      tank.lid ? null : reason(s.lid(Math.round(lidSaving * 100))),
      reason(s.running(Math.round(heaterYearWatts(design, kb)))),
      reason(s.thermometer),
      whether && equipment.heater ? reason(s.planned) : null,
    ],
    actions: [
      equipment.heater ? null : setEquipment(say.actions.heater, { heater: true }),
      tank.lid ? null : { type: "set-lid", lid: true, label: say.actions.lid },
    ],
    sources,
    followUps,
  };
}

/* ----------------------------------------------------------------- air */

/** "Can I add an air stone?" It never hurts the animals, but it wastes injected CO2. */
export function answerAir(c: Context): Draft {
  const { design, kb, prefs } = c;
  const s = say.air;
  const { airStone, co2 } = design.equipment;
  const pick = kb.equipment.find((e) => e.category === "air");
  const wasteful = co2 === "injected";
  const article = citeArticles(kb, "temperature-oxygen-and-gas-exchange");
  if (/\b(off|remove|unplug|without|stop)\b/.test(c.q.text)) {
    const urgent = waterFirst(c);
    return {
      verdict: urgent ? "no" : "maybe",
      headline: urgent ? s.offNot : s.off,
      reasons: urgent
        ? holdReasons(c).slice(0, 1)
        : quote(c, [article[0].id], 3, "air stone at night"),
      actions: urgent ? [planChange(c, urgent.percent)] : [],
      sources: article,
      followUps: [say.ask.status, say.ask.waterChange, say.ask.filter],
    };
  }
  return {
    verdict: airStone || !wasteful ? "yes" : "maybe",
    headline: airStone ? s.has : wasteful ? s.wastesCo2 : s.yes,
    reasons: [
      reason(say.basics.airPump),
      reason(s.valve),
      pick ? reason(s.price(fmtRange("money", pick.priceUsd, prefs))) : null,
    ],
    actions: [
      airStone ? null : setEquipment(say.actions.airStone, { airStone: true }),
      pick ? openRecord("equipment", pick) : null,
    ],
    sources: [...(pick ? [sourceOf({ kind: "equipment", item: pick })] : []), ...article],
    followUps: [say.ask.filter, say.ask.co2, say.ask.running],
  };
}

/* ----------------------------------------------------------------- lid */

/** "Do I need a lid?": it depends on who jumps, and on the warmth and water a lid keeps in. */
export function answerLid(c: Context): Draft {
  const { design, kb } = c;
  const s = say.lid;
  const named = c.q.animals.map((a) => resolveAnimal(c, a).species);
  const jumpers = [...named, ...c.kept.map((k) => k.species)].filter(
    (x, i, all) => x.flags.includes("jumper") && all.indexOf(x) === i,
  );
  // "Do hatchetfish need a lid" is about hatchetfish, whoever else jumps.
  const asked = named.filter((x) => jumpers.includes(x));
  const names = listNames((asked.length ? asked : jumpers).map((x) => pluralName(x.name)));
  const { lid } = design.tank;
  return {
    verdict: asked.length && !lid ? "yes" : jumpers.length && !lid ? "no" : "info",
    headline: jumpers.length ? s.needed(names) : s.optional,
    reasons: [
      reason(lid ? s.has : s.hasNot, jumpers.length && !lid ? "warn" : undefined),
      reason(s.saves),
      reason(s.gap),
      reason(s.floaters),
    ],
    actions: lid ? [] : [{ type: "set-lid", lid: true, label: say.actions.lid }],
    sources: [
      ...jumpers.slice(0, 3).map((item) => sourceOf({ kind: "species", item })),
      ...citeProblems(kb, "jumping"),
      ...citeArticles(kb, "topping-up-and-evaporation"),
    ],
    followUps: [say.ask.heater, say.ask.floating, say.ask.status],
  };
}

/* --------------------------------------------------------- temperature */

const DEFAULT_TROPICAL_C = 25;

const setTemperature = (c: Context, tempC: number): AdvisorAction | null =>
  tempC === c.design.water.tempC
    ? null
    : { type: "set-temperature", tempC, label: say.actions.temperature(fmtTemp(tempC, c.prefs)) };

export function answerTemperature(c: Context): Draft {
  const { q, design, kb, prefs } = c;
  const s = say.temperature;
  const now = design.water.tempC;
  const asked = q.readings.tempC;
  const animals = q.animals.map((a) => resolveAnimal(c, a).species);
  const window = parameterWindow(design, kb).tempC;
  const sources = citeArticles(kb, "temperature-oxygen-and-gas-exchange", "heaters-and-wattage");
  const followUps = [say.ask.heater, say.ask.parameters, say.ask.status];
  const range = window && fmtRange("temp", [window.low, window.high], prefs);
  const step = kb.parametersById.get("maximum-temperature-change-rate")?.value ?? 1;
  const slowly = reason(s.slowly(fmtTempStep(step, prefs, { atMost: true })));

  // "The tank is at 31 degrees, how do I cool it down?"
  const tooHotNow =
    /\b(cool(ing)?|heat ?wave|overheat\w*|too (hot|warm)|summer)\b/.test(q.text) &&
    !animals.length &&
    (asked === undefined || /\bcool\b/.test(q.text));
  if (tooHotNow)
    return {
      verdict: "info",
      headline: s.coolFirst,
      reasons: [
        ...quote(
          c,
          ["temperature-oxygen-and-gas-exchange"],
          6,
          "heat waves cool down hot tank fan air stone",
        ),
        range ? reason(s.range(range)) : null,
      ],
      actions: [
        design.equipment.airStone ? null : setEquipment(say.actions.airStone, { airStone: true }),
      ],
      sources,
      followUps,
    };

  if (asked !== undefined) {
    const at: TankDesign = { ...design, water: { ...design.water, tempC: asked } };
    const value = fmtTemp(asked, prefs);
    const judged: { id: string; tempC: readonly [number, number] }[] = animals.length
      ? animals
      : [...c.kept.map((k) => k.species), ...plantsIn(c)];
    const hot = judged.filter((x) => asked > x.tempC[1]);
    const cold = judged.filter((x) => asked < x.tempC[0]);
    const bad = hot.length ? hot : cold;
    const names = listNames(bad.map((x) => nameOfRecord(c, x.id)));
    const problems = checkTank(at, kb, prefs).filter(
      (i) => i.topic === "temperature" && i.severity !== "note",
    );
    return {
      verdict: bad.length ? "no" : "yes",
      headline: hot.length
        ? s.tooWarm(value)
        : cold.length
          ? s.tooCold(value)
          : animals.length
            ? s.fineFor(value, listNames(animals.map((a) => pluralName(a.name))))
            : s.fine(value),
      reasons: [
        bad.length
          ? reason(
              hot.length
                ? s.tooWarmFor(names, fmtTemp(Math.min(...hot.map((x) => x.tempC[1])), prefs))
                : s.tooColdFor(names, fmtTemp(Math.max(...cold.map((x) => x.tempC[0])), prefs)),
              "warn",
            )
          : null,
        ...(animals.length || bad.length ? [] : problems.map(issueReason)),
        range && window?.overlaps ? reason(s.range(range)) : null,
        bad.length ? slowly : null,
      ],
      actions: problems.length || bad.length ? [] : [setTemperature(c, asked)],
      sources,
      followUps,
    };
  }

  if (!window)
    return {
      verdict: "info",
      headline: s.empty(fmtTemp(DEFAULT_TROPICAL_C, prefs)),
      reasons: quote(c, ["temperature-oxygen-and-gas-exchange"], 3),
      actions: [setTemperature(c, DEFAULT_TROPICAL_C)],
      sources,
      followUps: [say.ask.whatNext, ...followUps],
    };
  const [low, high] = [nameOfRecord(c, window.lowFrom), nameOfRecord(c, window.highFrom)];
  if (!window.overlaps)
    return {
      verdict: "no",
      headline: s.noOverlap,
      reasons: [
        reason(
          s.noOverlapDetail(low, fmtTemp(window.low, prefs), high, fmtTemp(window.high, prefs)),
          "stop",
        ),
      ],
      sources,
      followUps: [say.ask.remove(low), say.ask.remove(high), say.ask.status],
    };
  // Nearer the cool end, but never on the edge, because heaters swing by a degree.
  const best = Math.round((window.low + Math.min(window.high, window.low + 4)) / 2);
  const suits = now >= window.low && now <= window.high;
  const target = suits ? now : best;
  return {
    verdict: suits ? "yes" : "info",
    headline: suits ? s.keep(fmtTemp(now, prefs)) : s.set(fmtTemp(target, prefs)),
    reasons: [
      range ? reason(s.range(range)) : null,
      reason(s.limits(low, high)),
      reason(s.warmLife),
      suits ? null : slowly,
    ],
    actions: [suits ? null : setTemperature(c, target)],
    sources,
    followUps,
  };
}

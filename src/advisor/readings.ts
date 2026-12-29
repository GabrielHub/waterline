import type { TestValues } from "./types";

/** Test results written in a question: "nitrite is 1 ppm", "0 ammonia, 0 nitrite, 40 nitrate", "ph 8.2 and kh 3". */

type Key = Exclude<keyof TestValues, "tempC">;

const NAMES: readonly (readonly [Key, RegExp])[] = [
  ["ammonia", /^(ammonia|ammonium|nh3|nh4|tan)$/],
  ["nitrite", /^(nitrites?|no2)$/],
  ["nitrate", /^(nitrates?|no3)$/],
  ["ph", /^ph$/],
  ["gh", /^d?gh$/],
  ["kh", /^(d?kh|alkalinity)$/],
];
/** Highest value a kit or a tank could plausibly show. Above this the number means something else. */
const LIMIT: Record<Key, number> = {
  ammonia: 20,
  nitrite: 50,
  nitrate: 500,
  ph: 14,
  gh: 60,
  kh: 60,
};

/** Words allowed between a name and its number. */
const LINK =
  /^(?:[\s:=~,()-]|\b(?:levels?|readings?|tests?|results?|is|are|was|at|of|to|on|has|have|been|reads?|shows?|showing|says?|measures?|went|goes|gone|up|down|now|still|around|about|roughly|approximately|currently|consistently|over|under|above|below|just|only|my|spiked|jumped|rose|risen|dropped|fell|hit|the|a|between|keeps|going|climbing|value|as|high|low|too|very|so|came|back|out)\b)*$/;
/** What may stand between a number and the name after it: "1 ppm of ammonia". */
const UNIT = /^\s*(?:ppm|mg\/?l|mg per litre|degrees?|d)?\s*(?:of\s+)?(?:total\s+)?$/;
/** A number followed by one of these counts something else. */
const OTHER =
  /^\s*(?:%|percent|weeks?|days?|hours?|months?|minutes?|litres?|l\b|gal|cm|inch|fish|c\b|f\b|\u00b0)/;

interface Token {
  key: Key | null;
  value: number;
  start: number;
  end: number;
}

function tokensOf(text: string): Token[] {
  const out: Token[] = [];
  for (const hit of text.matchAll(/\d+(?:\.\d+)?|\.\d+|[a-z][a-z0-9]*/g)) {
    const [word] = hit;
    const start = hit.index;
    const end = start + word.length;
    if (/^[\d.]/.test(word) || word === "zero") {
      if (!OTHER.test(text.slice(end)))
        out.push({ key: null, value: word === "zero" ? 0 : Number(word), start, end });
      continue;
    }
    const name = NAMES.find(([, pattern]) => pattern.test(word));
    if (name) out.push({ key: name[0], value: 0, start, end });
  }
  return out;
}

export function readingsIn(text: string): TestValues {
  const out: TestValues = {};
  const tokens = tokensOf(text);
  const numbersFirst = tokens[0]?.key === null;
  tokens.forEach(({ key, start, end }, i) => {
    if (!key || out[key] !== undefined) return;
    const before = tokens[i - 1];
    const after = tokens[i + 1];
    const left =
      before?.key === null && UNIT.test(text.slice(before.end, start)) ? before.value : undefined;
    const right =
      after?.key === null && LINK.test(text.slice(end, after.start)) ? after.value : undefined;
    const value = numbersFirst ? (left ?? right) : (right ?? left);
    if (value !== undefined && value <= LIMIT[key] && (key !== "ph" || value >= 3))
      out[key] = value;
  });
  const tempC = temperatureIn(text);
  if (tempC !== null) out.tempC = tempC;
  return out;
}

/** The toxin that a question calls high without a number: "ammonia is 0 but nitrite is high". */
export function calledHigh(text: string): "ammonia" | "nitrite" | null {
  const [, after, before] =
    /\b(ammonia|nitrite)s? (?:levels? |readings? |tests? |results? )?(?:(?:is|are|was|has|have|still|too|very|really|so|quite|a bit|off|through|gone|going|went|now|keeps?|the) )*(?:high|up|elevated|spik\w+|charts?|roof|rising|climbing|there|present|(?:com\w+|came) back|(?:not |wont |isnt |never )(?:go\w* |com\w* )?down|wont drop|stuck)\b|\bstill (?:\w+ )?(?:ammonia|nitrite)\b(?! \d)|\b(?:high|raised|elevated|rising) (ammonia|nitrite)/.exec(
      text,
    ) ?? [];
  const toxin = after ?? before;
  return toxin === "ammonia" || toxin === "nitrite" ? toxin : null;
}

/** A water temperature in degrees Celsius. Without a unit, numbers above 45 are read as Fahrenheit. */
function temperatureIn(text: string): number | null {
  const hit =
    /(-?\d+(?:\.\d+)?)\s*(?:\u00b0|degrees?|deg)?\s*(c|f|celsius|centigrade|fahrenheit)\b/.exec(
      text,
    ) ??
    /(-?\d+(?:\.\d+)?)\s*(?:\u00b0|degrees?\b)/.exec(text) ??
    /\btemp(?:erature)?\b(?:\s|:|=|\b(?:is|are|at|of|to|from|now|reads?|up|down|it|be)\b)*(\d+(?:\.\d+)?)(?!\s*(?:%|litre|l\b|gal|day|hour|week))/.exec(
      text,
    );
  if (!hit) return null;
  // Degrees of hardness are not a temperature.
  if (/^\s*(?:d?gh|d?kh|of hardness)\b/.test(text.slice(hit.index + hit[0].length))) return null;
  const value = Number(hit[1]);
  const unit = hit[2]?.[0];
  const celsius = unit === "f" || (!unit && value > 45) ? (value - 32) / 1.8 : value;
  return celsius >= -5 && celsius <= 60 ? Math.round(celsius * 10) / 10 : null;
}

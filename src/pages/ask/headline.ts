import type { Answer } from "../../advisor";
import { common } from "../../copy/common";
import type { StockingBand } from "../../domain/stocking";
import { LEVEL, SEVERITY } from "../../ui";

/** Longer first sentences end at a colon where they have one, so that a list of names does not float. */
const COMFORTABLE = 48;

export interface Headline {
  /** Floats in the surface. */
  title: string;
  /** What else the headline says, as the first line in the water. */
  rest: string | null;
}

/** Keeps a number on the line of what it counts: "40 W". */
export const whole = (text: string): string => text.replaceAll(/(?<=\d) (?=\S)/g, "\u00a0");

/** The first sentence of an answer is the title of the page. */
export function split(said: string): Headline {
  const headline = whole(said);
  const parts = /^(.+?[.!?]["”’)]?)\s+(?=["“‘(]?[\p{Lu}\d])(.+)$/su.exec(headline);
  const title = parts?.[1] ?? headline;
  const rest = parts?.[2] ?? null;
  const colon = title.indexOf(": ");
  if (title.length <= COMFORTABLE || colon < 0) return { title, rest };
  const list = title.slice(colon + 2);
  return {
    title: `${title.slice(0, colon)}.`,
    rest: [list.charAt(0).toUpperCase() + list.slice(1), rest].filter(Boolean).join(" "),
  };
}

/** Beside an answer that says no for another reason, a stocking level that is fine would sound like a yes. */
export const clashes = ({ verdict, severity }: Answer, band: StockingBand): boolean =>
  (verdict === "no" || severity === "stop") && LEVEL[band].tone === "fern";

/** Yes and no are in the words already. A mark only adds how serious it is. */
export const urgencyOf = ({ severity }: Pick<Answer, "severity">) =>
  severity && severity !== "note"
    ? { ...SEVERITY[severity], label: common.issues.severity[severity] }
    : null;

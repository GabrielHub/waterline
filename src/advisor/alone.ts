import { advisorCopy as say } from "../copy/advisor";
import { sentence } from "../domain/names";
import type { Draft } from "./context";
import type { Query } from "./understand";

const ALONE: ReadonlyMap<string, string> = new Map(
  Object.entries(say.alone).map(([key, text]) => [say.basics[key as keyof typeof say.alone], text]),
);

/**
 * The same answer without a yes or no in front. "Can they live without a heater" means "do I need a heater", but the
 * "yes" to one is a "no" to the other.
 */
export function standingAlone<T extends Pick<Draft, "headline" | "verdict">>(draft: T): T {
  const { headline, verdict } = draft;
  return {
    ...draft,
    verdict: verdict === "yes" || verdict === "no" ? "info" : verdict,
    headline:
      ALONE.get(headline) ??
      headline
        .replace(/^Yes, if /, () => say.common.onlyIf)
        .replace(/^(Yes|No)[.,] (?:though )?(.+)$/, (_, __, rest: string) => sentence(rest)),
  };
}

const HARMS =
  /\b(kill(s|ing)?|harm(s|ful|ing)?|hurt(s|ing)?|poison(s|ous)?|toxic|dangerous|damages?|bad for)\b/i;
const HUNTS = /\b(eat|attack|fight|kill|harm|hurt|nip|bother|bully|chase)s?\b/i;
/** "Can I use it without killing my snails" asks for leave after all, and so does "is it safe". */
const ASKS_LEAVE =
  /\b(can|could|should|may) (i|we)\b|\b(safe|ok|okay)\b|\b(without|not|never|wont|won['’]t|doesnt|doesn['’]t) (\w+ )?(kill|harm|hurt)/i;

/**
 * "Will it kill my shrimp" gets its answer without a "no" in front: "No. It can harm shrimp" says both at once, and the
 * first word is the one that people act on.
 */
export function asksForHarm({ intent, label, raw }: Query): boolean {
  if (ASKS_LEAVE.test(raw)) return false;
  return intent === "together"
    ? HUNTS.test(raw)
    : (intent === "product" || intent === "medicine" || label?.say === "substance") &&
        HARMS.test(raw);
}

/** Only a "no" turns round. "Yes, they can eat it" is right as it stands. */
export const withoutNo = (draft: Draft): Draft =>
  /^(No\.|Not in this tank\.) /.test(draft.headline)
    ? {
        ...draft,
        verdict: "info",
        severity: draft.severity ?? "warn",
        headline: sentence(draft.headline.replace(/^(No|Not in this tank)\. /, "")),
      }
    : draft;

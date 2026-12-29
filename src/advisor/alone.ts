import { advisorCopy as say } from "../copy/advisor";
import { sentence } from "../domain/names";
import type { Draft } from "./context";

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
        .replace(/^(Yes|No)[.,] (.+)$/, (_, __, rest: string) => sentence(rest)),
  };
}

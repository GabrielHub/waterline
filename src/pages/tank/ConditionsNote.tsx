import { useMemo } from "react";
import { tank as copy } from "../../copy/tank";
import { useKb } from "../../data";
import { checkTank } from "../../domain/compatibility";
import { listNames } from "../../domain/names";
import { toxinState } from "../../domain/readings";
import { useDesign, usePrefs } from "../../domain/store";
import { CLEAR_PPM, TOXINS } from "../../domain/toxins";
import type { Toxin } from "../../domain/toxins";
import { IssueList, TextLink } from "../../ui";
import { conditionsOf } from "./conditions";
import type { ConditionReason, Conditions, Reading } from "./conditions";

const words = copy.conditions;

/** Library records with the signs and the first steps. */
const ADVICE: Record<Toxin, string> = {
  ammonia: "/library/problems/ammonia-poisoning",
  nitrite: "/library/problems/nitrite-poisoning",
};

function readingText({ ppm, source }: Reading): string {
  // Test kits step in quarters. A forecast is not that exact.
  const digits = source === "test" ? 2 : 1;
  return words.reading[source](String(Number(ppm.toFixed(digits))));
}

function reasonText(reason: ConditionReason, { toxins }: Conditions): string {
  switch (reason.type) {
    case "bloom":
      return words.reasons.bloom(readingText(toxins.ammonia), readingText(toxins.nitrite));
    case "start":
      return words.reasons.start;
    case "green":
      return words.reasons.green;
    case "algae":
      return words.reasons.algae;
    case "some-algae":
      return words.reasons.someAlgae;
    case "tint":
      return words.reasons.tint;
  }
}

function basisText(basis: Conditions["basis"]): string {
  if (basis.type !== "test") return words.basis[basis.type];
  const missing = listNames(basis.missing.map((measure) => words.measures[measure]));
  return [words.basis.test(basis.days), missing && words.basis.missing(missing)]
    .filter(Boolean)
    .join(" ");
}

/** Says in words what the water in the 3D view shows, and where that comes from. */
export function ConditionsNote() {
  const design = useDesign();
  const kb = useKb();
  const prefs = usePrefs();
  const conditions = useMemo(() => (kb ? conditionsOf(design, kb) : null), [design, kb]);
  // Clear water can still harm, so this does not depend on how the water looks.
  const danger = useMemo(
    () =>
      kb
        ? checkTank(design, kb, prefs).filter(
            ({ topic, severity }) => topic === "cycle" && severity !== "note",
          )
        : [],
    [design, kb, prefs],
  );
  const shown = toxinState(design).response?.shows ?? [];
  if (!conditions) return <p className="mt-2 text-sm text-silt">{words.loading}</p>;
  const { reasons, basis, toxins } = conditions;
  return (
    <div className="mt-2 text-sm">
      {danger.length > 0 && (
        <IssueList
          issues={danger}
          className="my-4"
          actions={() =>
            TOXINS.filter((toxin) => shown.includes(toxin) || toxins[toxin].ppm >= CLEAR_PPM).map(
              (toxin) => (
                <TextLink key={toxin} to={ADVICE[toxin]} className="text-sm">
                  {words.advice[toxin]}
                </TextLink>
              ),
            )
          }
        />
      )}
      {reasons.length === 0 ? (
        <p>{words.clear}</p>
      ) : (
        <ul className="space-y-1">
          {reasons.map((reason) => (
            <li key={reason.type}>{reasonText(reason, conditions)}</li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-sm text-silt">{basisText(basis)}</p>
      <p className="mt-1.5">
        <TextLink to="/plan">{words.plan}</TextLink>
      </p>
    </div>
  );
}

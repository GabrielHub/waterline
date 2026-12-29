import { useMemo, useState } from "react";
import { library } from "../../../copy/library";
import type { Kb, Species } from "../../../data";
import { answerFor, firstCount } from "../../../domain/answer";
import type { AnimalAnswer } from "../../../domain/answer";
import { useApp, useDesign, usePrefs } from "../../../domain/store";
import { withUndo } from "../../../ui";
import { keptCount } from "../lib/fit";
import { countOf } from "../lib/text";

const copy = library.yours;

/** The answer about a number of one animal in the reader's tank, and what can be done about it. */
export interface AnimalCheck {
  answer: AnimalAnswer;
  /** Something speaks against adding them: a no, a not yet, or a caution. A group that is too small is only made larger. */
  against: boolean;
  /** How many are being considered, and how many already live there. Zero for a fish that lives alone and is there. */
  count: number;
  setCount: (count: number) => void;
  kept: number;
  add: () => void;
}

/** Runs the compatibility check for a number of one animal against the reader's tank. */
export function useAnimalInTank(kb: Kb, species: Species): AnimalCheck {
  const design = useDesign();
  const prefs = usePrefs();
  const keep = useApp((s) => s.setCount);
  const [count, setCount] = useState(() => firstCount(species, design));
  const kept = keptCount(design, species.id);

  const answer = useMemo(
    () => answerFor(design, kb, species, count, prefs),
    [design, kb, species, count, prefs],
  );

  return {
    answer,
    against:
      answer.kind === "no" ||
      answer.kind === "wait" ||
      (answer.kind === "maybe" && answer.issues.some((i) => i.severity !== "note")),
    count,
    setCount,
    kept,
    add: () => {
      withUndo(() => keep(species.id, kept + answer.add), {
        text: copy.added(countOf(species, answer.add)),
        tone: "fern",
      });
      setCount(species.minGroup > 1 ? 1 : 0);
    },
  };
}

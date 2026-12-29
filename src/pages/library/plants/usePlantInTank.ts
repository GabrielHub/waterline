import { useMemo, useState } from "react";
import { library } from "../../../copy/library";
import type { Kb, Plant } from "../../../data";
import { useApp, useDesign, usePrefs } from "../../../domain/store";
import type { Issue } from "../../../domain/types";
import { withUndo } from "../../../ui";
import { levelOf, plantedCount, plantIssues } from "../lib/fit";
import type { FitLevel } from "../lib/fit";
import { countOf } from "../lib/text";

const copy = library.yours;

export interface PlantCheck {
  verdict: FitLevel;
  headline: string;
  issues: readonly Issue[];
  /** How many are being considered, and how many already grow there. */
  count: number;
  setCount: (count: number) => void;
  planted: number;
  add: () => void;
}

/** Checks a plant against the light, CO2, water, substrate and animals of the reader's tank. */
export function usePlantInTank(kb: Kb, plant: Plant): PlantCheck {
  const design = useDesign();
  const prefs = usePrefs();
  const own = useApp((s) => s.hasOwnTank);
  const setPlantCount = useApp((s) => s.setPlantCount);
  const [count, setCount] = useState(1);
  const planted = plantedCount(design, plant.id);
  const issues = useMemo(() => plantIssues(design, kb, plant, prefs), [design, kb, plant, prefs]);
  const verdict = levelOf(issues);
  const where = own ? copy.here.own : copy.here.sample;
  return {
    verdict,
    headline: { yes: copy.plantYes, maybe: copy.plantMaybe, no: copy.plantNo }[verdict](where),
    issues,
    count,
    setCount,
    planted,
    add: () => {
      withUndo(() => setPlantCount(plant.id, planted + count), {
        text: copy.added(countOf(plant, count)),
        tone: "fern",
      });
      setCount(1);
    },
  };
}

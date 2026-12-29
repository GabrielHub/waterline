import { useMemo } from "react";
import { stockCopy } from "../../copy/stock";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import { withAdditions } from "../../domain/compatibility";
import { stocking } from "../../domain/stocking";
import type { Livestock, Preferences, TankDesign } from "../../domain/types";
import { fmtLength } from "../../domain/units";
import { useSteadyList } from "./hooks";
import type { Judged, PreviewHandlers } from "./hooks";
import type { Assessment } from "./logic/assess";
import { suggest, whyNone } from "./logic/suggest";
import { MovingRows } from "./shared/MovingRows";
import { SpeciesRow } from "./SpeciesRow";

const copy = stockCopy.suggest;

interface SuggestionsProps {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  judged: Judged<Assessment> | null;
  preview: (speciesId: string, count: number) => PreviewHandlers;
  onAdd: (species: Species, count: number) => void;
  onCount: (species: Species, count: number) => void;
}

/** A short list of animals that suit the tank as it is, and what each would bring to it. */
export function Suggestions({ design, kb, prefs, judged, ...row }: SuggestionsProps) {
  // Answers for the tank before would give a list that is in another order a moment later.
  const newest = useMemo(() => {
    if (judged?.design !== design) return null;
    const list = suggest(design, kb, judged.byId, prefs);
    return { list, none: list.length ? null : whyNone(design, kb, judged.byId) };
  }, [design, kb, judged, prefs]);
  const { list: found, hold } = useSteadyList(newest, design.id);
  if (!found) return null;
  const level = (rows: Livestock[]): number =>
    stocking(withAdditions(design, rows), kb, prefs).percent;
  const now = level([]);
  const size = (species: Species): string => fmtLength(species.sizeCm, prefs);
  const empty = design.livestock.length === 0;
  return (
    <section className="mt-14">
      <h2 className="text-xl">{empty ? copy.titleEmpty : copy.title}</h2>
      {found.none ? (
        <p className="mt-2 max-w-[60ch] text-silt">{copy.none[found.none]}</p>
      ) : (
        <MovingRows {...hold}>
          <ul className="mt-3">
            {found.list.map(({ species, count, reason }) => {
              // One that has just been added stays until the pointer has left.
              const kept = design.livestock.find((l) => l.speciesId === species.id)?.count ?? 0;
              const after = level([{ speciesId: species.id, count }]);
              return (
                <SpeciesRow
                  key={species.id}
                  species={species}
                  fit="fits"
                  reason={copy.reasons[reason]}
                  detail={copy.detail(size(species), kept ? null : [now, after])}
                  group={count}
                  count={kept}
                  prefs={prefs}
                  {...row}
                />
              );
            })}
          </ul>
        </MovingRows>
      )}
    </section>
  );
}

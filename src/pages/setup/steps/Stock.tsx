import { setupCopy } from "../../../copy/setup";
import { lowerName, titleName } from "../../../domain/names";
import { fmtLength } from "../../../domain/units";
import { SpeciesFigure } from "../../../ui";
import { CountedRow } from "../parts/CountedRow";
import type { StepProps } from "../parts/step";
import { AnimalSearch } from "./Animals";

const copy = setupCopy.stock;

/** A tank that exists: who lives in it. */
export function Stock({ form, patch, kb, prefs }: StepProps) {
  const rows = form.stock.flatMap(({ speciesId, count }) => {
    const species = kb?.speciesById.get(speciesId);
    return species ? [{ species, count }] : [];
  });
  const setCount = (speciesId: string, count: number) =>
    patch({
      stock:
        count > 0
          ? form.stock.map((l) => (l.speciesId === speciesId ? { ...l, count } : l))
          : form.stock.filter((l) => l.speciesId !== speciesId),
    });
  return (
    <div>
      {kb && (
        <AnimalSearch
          kb={kb}
          label={copy.add}
          placeholder={copy.placeholder}
          onSelect={(s) => {
            if (!form.stock.some((l) => l.speciesId === s.id))
              patch({ stock: [...form.stock, { speciesId: s.id, count: s.minGroup }] });
          }}
        />
      )}
      {rows.length > 0 && (
        <ul className="mt-5">
          {rows.map(({ species, count }) => (
            <CountedRow
              key={species.id}
              name={titleName(species.name)}
              what={lowerName(species.name)}
              figure={
                <SpeciesFigure species={species} decorative className="mx-auto max-h-16 w-full" />
              }
              detail={copy.adult(fmtLength(species.sizeCm, prefs))}
              count={count}
              onCount={(n) => setCount(species.id, n)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

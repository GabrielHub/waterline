import { CircleAlert, CircleCheck } from "lucide-react";
import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Kb } from "../../../data";
import type { Species } from "../../../data/schema";
import { rankHits } from "../../../domain/findAnimals";
import { lowerName, sentence, titleName } from "../../../domain/names";
import { tankFit } from "../../../domain/stocking";
import type { Preferences, TankDesign } from "../../../domain/types";
import { fmtLength, fmtRange, fmtVolume } from "../../../domain/units";
import { Combobox, PictureRow, SpeciesFigure } from "../../../ui";
import { bestOf, showcase, suits, temperatureRange } from "../design";
import type { SetupForm } from "../form";
import { Group } from "../parts/Group";
import { Picks } from "../parts/Options";
import { RemoveButton } from "../parts/RemoveButton";
import type { StepProps } from "../parts/step";

const copy = setupCopy.animals;

/** Search results in the list. */
const SHOWN = 12;

/** The first reason an animal does not fit the answers, or null when it does. */
function obstacle(
  s: Species,
  form: SetupForm,
  design: TankDesign,
  prefs: Preferences,
): string | null {
  const { volumeOk, workable } = tankFit(design, s);
  if (!workable && !volumeOk) return copy.needsVolume(fmtVolume(s.minTankL, prefs));
  if (!workable) return copy.needsLength(fmtLength(s.minTankLengthCm, prefs));
  const range = temperatureRange(form);
  if (range && (s.tempC[1] < range[0] || s.tempC[0] > range[1]))
    return copy.needsTemp(fmtRange("temp", s.tempC, prefs));
  if (!suits(s, { ...form, avoid: [] }, design))
    return copy.needsWater(`${fmtRange("ph", s.ph, prefs)}, ${fmtRange("gh", s.gh, prefs)}`);
  return null;
}

/** Search box for an animal, with its picture in the list. */
export function AnimalSearch({
  kb,
  label,
  placeholder,
  onSelect,
}: {
  kb: Kb;
  label: string;
  placeholder: string;
  onSelect: (species: Species) => void;
}) {
  return (
    <Combobox
      className="max-w-lg"
      label={label}
      hideLabel
      size="lg"
      placeholder={placeholder}
      clearOnSelect
      search={(query) =>
        rankHits(kb.search(query, ["species"], kb.species.length), query).slice(0, SHOWN)
      }
      getKey={(s) => s.id}
      getLabel={(s) => s.name}
      renderItem={(s) => (
        <span className="flex items-center gap-4">
          <SpeciesFigure species={s} decorative className="h-9 w-18" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{s.name}</span>
            <span className="block truncate text-sm text-silt">{s.scientific}</span>
          </span>
        </span>
      )}
      onSelect={onSelect}
    />
  );
}

export function Animals({ form, patch, design, kb, prefs }: StepProps) {
  const species = (ids: readonly string[]): Species[] =>
    ids.flatMap((id) => kb?.speciesById.get(id) ?? []);
  const favourites = species(form.favourites);
  const avoided = species(form.avoid);
  /** What stands for shrimp and for snails in the pictures. */
  const example = useMemo(() => {
    const of = (kind: Species["kind"]) =>
      bestOf(
        (kb?.species ?? []).filter((s) => s.kind === kind),
        showcase,
      );
    return { shrimp: of("shrimp"), snails: of("snail") };
  }, [kb]);
  const figure = (kind: "shrimp" | "snails") => {
    const shown = example[kind];
    return shown && <SpeciesFigure species={shown} decorative className="max-h-18 w-full" />;
  };
  return (
    <>
      <Group title={copy.favourite}>
        {kb && (
          <AnimalSearch
            kb={kb}
            label={copy.favourite}
            placeholder={copy.favouritePlaceholder}
            onSelect={(s) => {
              if (!form.favourites.includes(s.id))
                patch({
                  favourites: [...form.favourites, s.id],
                  avoid: form.avoid.filter((id) => id !== s.id),
                });
            }}
          />
        )}
        {favourites.length > 0 && (
          <ul className="mt-4 max-w-lg">
            {favourites.map((s) => {
              const problem = obstacle(s, form, design, prefs);
              return (
                <li key={s.id} className="py-2">
                  <PictureRow
                    picture={
                      <SpeciesFigure species={s} decorative className="mx-auto max-h-16 w-full" />
                    }
                    name={<span className="title block text-lg">{titleName(s.name)}</span>}
                    detail={
                      <span className="flex items-start gap-2 text-ink">
                        {problem ? (
                          <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber" aria-hidden />
                        ) : (
                          <CircleCheck className="mt-0.5 size-4 shrink-0 text-fern" aria-hidden />
                        )}
                        {problem ?? copy.fits}
                      </span>
                    }
                    control={
                      <RemoveButton
                        label={copy.remove(s.name)}
                        onRemove={() =>
                          patch({ favourites: form.favourites.filter((id) => id !== s.id) })
                        }
                      />
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Group>
      <Picks
        legend={copy.alsoLegend}
        named
        values={form.invertebrates}
        onChange={(invertebrates) => patch({ invertebrates })}
        options={[
          {
            value: "shrimp",
            title: copy.shrimp,
            hint: copy.shrimpHint,
            figure: figure("shrimp"),
          },
          {
            value: "snails",
            title: copy.snails,
            hint: copy.snailsHint,
            figure: figure("snails"),
          },
        ]}
      />
      <Group title={copy.avoid}>
        {kb && (
          <AnimalSearch
            kb={kb}
            label={copy.avoid}
            placeholder={copy.avoidPlaceholder}
            onSelect={(s) => {
              if (!form.avoid.includes(s.id))
                patch({
                  avoid: [...form.avoid, s.id],
                  favourites: form.favourites.filter((id) => id !== s.id),
                });
            }}
          />
        )}
        {avoided.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {avoided.map((s) => (
              <li key={s.id} className="drop flex items-center rounded-full pl-5">
                {sentence(lowerName(s.name))}
                <RemoveButton
                  label={copy.remove(s.name)}
                  onRemove={() => patch({ avoid: form.avoid.filter((id) => id !== s.id) })}
                />
              </li>
            ))}
          </ul>
        )}
      </Group>
    </>
  );
}

import { useCallback, useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import { inSentence } from "../../../copy/names";
import type { Kb, Species } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import type { Preferences } from "../../../domain/types";
import { fmtLength, fmtVolume } from "../../../domain/units";
import { SpeciesFigure, useCarried } from "../../../ui";
import type { FilterPart } from "../../../ui";
import {
  GROUPS,
  ACTIVITIES,
  ANIMAL_SORTS,
  DIFFICULTIES,
  FITS,
  LEVELS,
  matchesAnimal,
  METHODS,
  NO_ANIMAL_FILTERS,
  readAnimalFilters,
  SIZE_STOPS,
  sortAnimals,
  TANK_STOPS,
  TEMPERAMENTS,
  WATERS,
} from "../lib/animalFilters";
import type { AnimalFilters, AnimalSort } from "../lib/animalFilters";
import type { Fit } from "../lib/fit";
import { useFits } from "../lib/fitQueue";
import { useFilterParams } from "../lib/params";
import type { Patch } from "../lib/params";
import { libraryPath } from "../lib/paths";
import { displayName, pictureShare } from "../lib/text";
import { useRecords } from "../lib/useRecords";
import { useVisibleIds } from "../lib/useVisibleIds";
import { anyOf, facet, order } from "../parts/filterParts";
import { Borrowed } from "../parts/Borrowed";
import { FitMark } from "../parts/FitMark";
import { IndexFrame } from "../parts/IndexFrame";
import type { Box } from "../parts/packRows";
import { useShown } from "../parts/ShowMore";
import { useShapes } from "../parts/useShapes";
import { VirtualGrid } from "../parts/VirtualGrid";
import { whole } from "../parts/whole";

const copy = library.animals;

/** Animals that pass every filter except the fit with the tank, in the chosen order. */
function useCandidates(kb: Kb, filters: AnimalFilters): Species[] {
  const { water } = useDesign();
  const found = useRecords(kb, "species", filters.query);
  return useMemo(() => {
    const matching = found.filter((s) => matchesAnimal(s, filters, water));
    if (filters.query && !filters.sort) return matching;
    return sortAnimals(matching, filters.sort ?? "easy");
  }, [found, filters, water]);
}

const NONE: readonly Species[] = [];

/** Text under a picture, and the way down to the next row. */
const BELOW = 12.5;

const layout = (room: number) =>
  room < 700
    ? { gap: 16, least: (room - 16) / 2 - 1, most: 2, below: BELOW + 1 }
    : { gap: room < 1100 ? 36 : 56, least: 196, most: 6, below: BELOW };

/** Longest and tallest picture for a width of the list. */
function pictureBox(species: Species, aspect: number, room: number): Box {
  const share = pictureShare(species.sizeCm);
  const phone = room < 700;
  let width = share * (room < 1100 ? 390 : 480);
  // Two small ones share a row on a phone, and one that would not fit beside another gets nearly all of it.
  if (phone) width = share < 0.66 ? share * room * 0.74 : room * (0.5 + share * 0.5);
  const height = Math.min(phone ? 210 : 270, width / aspect);
  return { width: height * aspect, height };
}

export function AnimalIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const filters = useMemo(() => readAnimalFilters(params), [params]);
  const prefs = usePrefs();
  const design = useDesign();
  const candidates = useCandidates(kb, filters);
  const { shapeOf, ready } = useShapes();
  const sizeOf = useCallback(
    (s: Species, room: number) => pictureBox(s, shapeOf(s).aspect, room),
    [shapeOf],
  );

  const [visible, onVisible] = useVisibleIds();
  const byFit = filters.fit !== "any";
  const candidateIds = useMemo(() => candidates.map((s) => s.id), [candidates]);
  const fits = useFits("species", kb, design, byFit ? candidateIds : visible);
  const items = byFit
    ? candidates.filter((s) => {
        const level = fits.get(s.id)?.level;
        return level === "yes" || (filters.fit === "maybe" && level === "maybe");
      })
    : candidates;
  const { shown, more } = useShown(items);

  return (
    <IndexFrame
      kb={kb}
      kind="species"
      count={items.length}
      progress={
        byFit && fits.checked < candidates.length
          ? library.index.checking(fits.checked, candidates.length)
          : null
      }
      query={filters.query}
      onChange={change}
      parts={animalParts(filters, change, prefs)}
      clear={NO_ANIMAL_FILTERS}
      table={() => ({
        heads: [copy.title, copy.table.size, copy.table.tank],
        rows: items.map((s) => [
          displayName(s.name),
          fmtLength(s.sizeCm, prefs),
          fmtVolume(s.minTankL, prefs),
        ]),
      })}
    >
      <VirtualGrid
        // A drawing that turns into a photo a moment later would flicker.
        items={ready ? shown : NONE}
        sizeOf={sizeOf}
        layout={layout}
        keyOf={(s) => s.id}
        onVisible={onVisible}
        label={copy.title}
        render={(s, size) => (
          <AnimalCell
            species={s}
            size={size}
            fit={fits.get(s.id)}
            prefs={prefs}
            scientific={!!filters.query}
          />
        )}
      />
      {more}
      <p className="mt-10 max-w-[68ch] text-silt">
        {filters.chain && living.animals.sold.note} {copy.pictures}
      </p>
    </IndexFrame>
  );
}

function AnimalCell({
  species,
  size,
  fit,
  prefs,
  scientific,
}: {
  species: Species;
  size: Box;
  fit: Fit | undefined;
  prefs: Preferences;
  /** Whoever searches may have typed it. Otherwise it is one line more to read past. */
  scientific: boolean;
}) {
  const [params] = useSearchParams();
  const picture = useCarried<HTMLSpanElement>(`animal ${species.id}`);
  return (
    <Link
      to={libraryPath("species", species.id)}
      state={{ from: params.toString() }}
      className="group block rounded-sm outline-offset-8"
    >
      <span
        ref={picture}
        className="block transition-transform duration-500 ease-float group-hover:-translate-x-2.5"
        style={size}
      >
        <SpeciesFigure species={species} decorative className="size-full" />
      </span>
      <span className="title mt-4 -mb-1 line-clamp-2 pb-1 text-lg leading-6 max-md:line-clamp-3 decoration-rim decoration-1 underline-offset-4 group-hover:underline max-md:mt-3">
        {displayName(species.name)}
      </span>
      {scientific && <span className="block truncate text-sm italic">{species.scientific}</span>}
      <span className="mt-1 block text-sm">
        {copy.line(
          whole(fmtLength(species.sizeCm, prefs)),
          whole(fmtVolume(species.minTankL, prefs)),
        )}
      </span>
      <FitMark fit={fit} className="mt-1" />
      <Borrowed subject={species} />
    </Link>
  );
}

type Sort = AnimalSort | "best";

/** The filters as a sentence. The first three and the order are always said, the others once they are in use. */
function animalParts(
  f: AnimalFilters,
  onChange: (patch: Patch) => void,
  prefs: Preferences,
): FilterPart[] {
  const { values, index, fit } = library;
  const { filters: labels, now } = copy;
  const usual: Sort = f.query ? "best" : "easy";
  const sort = f.sort ?? usual;
  const { sold, method, easyToBreed } = living.animals;
  return [
    {
      kind: "one",
      label: fit.label,
      words: fit.now[f.fit],
      set: f.fit !== "any",
      options: FITS.map((value) => ({ value, label: fit.filter[value] })),
      value: f.fit,
      onChange: (next: string) => onChange({ fit: next === "any" ? null : next }),
    },
    facet({
      label: labels.group,
      words: f.group ? inSentence(copy.groups[f.group]) : now.allGroups,
      all: labels.allGroups,
      options: GROUPS,
      labels: copy.groups,
      value: f.group,
      onChange: (group) => onChange({ group }),
    }),
    {
      kind: "limit",
      label: labels.size,
      words: f.maxSizeCm ? now.upTo(fmtLength(f.maxSizeCm, prefs)) : now.anySize,
      set: f.maxSizeCm !== null,
      stops: SIZE_STOPS,
      value: f.maxSizeCm,
      format: (cm) => labels.upTo(fmtLength(cm, prefs)),
      none: labels.anySize,
      onChange: (size) => onChange({ size }),
    },
    {
      kind: "limit",
      label: labels.tank,
      words: f.maxTankL ? now.tankUpTo(fmtVolume(f.maxTankL, prefs)) : now.anyTank,
      set: f.maxTankL !== null,
      rare: true,
      stops: TANK_STOPS,
      value: f.maxTankL,
      format: (litres) => labels.upTo(fmtVolume(litres, prefs)),
      none: labels.anyTank,
      onChange: (tank) => onChange({ tank }),
    },
    {
      kind: "one",
      label: labels.water,
      words: now.water[f.water],
      set: f.water !== "any",
      rare: true,
      options: WATERS.map((value) => ({ value, label: copy.water[value] })),
      value: f.water,
      onChange: (next: string) => onChange({ water: next === "any" ? null : next }),
    },
    anyOf({
      label: labels.temperament,
      words: index.either(f.temperament.map((v) => now.temper[v])),
      options: TEMPERAMENTS,
      labels: values.temperament,
      value: f.temperament,
      onChange: (temper) => onChange({ temper }),
    }),
    anyOf({
      label: labels.level,
      words: index.either(f.level.map((v) => values.level[v])),
      options: LEVELS,
      labels: values.level,
      value: f.level,
      onChange: (level) => onChange({ level }),
    }),
    anyOf({
      label: labels.activity,
      words: index.either(f.activity.map((v) => copy.activity[v])),
      options: ACTIVITIES,
      labels: copy.activity,
      value: f.activity,
      onChange: (activity) => onChange({ activity }),
    }),
    anyOf({
      label: labels.difficulty,
      words: now.care(index.either(f.difficulty.map((v) => values.difficulty[v]))),
      options: DIFFICULTIES,
      labels: values.difficulty,
      value: f.difficulty,
      onChange: (care) => onChange({ care }),
    }),
    {
      kind: "switch",
      label: sold.label,
      words: sold.words,
      set: f.chain,
      rare: true,
      onChange: (chain) => onChange({ sold: chain ? "chain" : null }),
    },
    anyOf({
      label: method.label,
      words: index.either(f.method.map((v) => method.now[v])),
      options: METHODS,
      labels: method.options,
      value: f.method,
      onChange: (next) => onChange({ method: next }),
    }),
    {
      kind: "switch",
      label: easyToBreed.label,
      words: easyToBreed.words,
      set: f.easyToBreed,
      rare: true,
      onChange: (easy) => onChange({ breeding: easy ? "easy" : null }),
    },
    order<Sort>({
      label: index.order,
      words: now.sorts[sort],
      options: f.query ? ["best", ...ANIMAL_SORTS] : ANIMAL_SORTS,
      labels: copy.sorts,
      value: sort,
      onChange: (next) => onChange({ sort: next === usual ? null : next }),
    }),
  ];
}

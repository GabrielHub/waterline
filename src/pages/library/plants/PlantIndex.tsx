import { useMemo } from "react";
import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import type { Kb, Plant } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import type { FilterPart } from "../../../ui";
import { FITS } from "../lib/animalFilters";
import { useFits } from "../lib/fitQueue";
import { useFilterParams } from "../lib/params";
import type { Patch } from "../lib/params";
import {
  CO2_NEEDS,
  FORMS,
  GROWTHS,
  LIGHTS,
  matchesPlant,
  NO_PLANT_FILTERS,
  PLACES,
  PLANT_CARE,
  PLANT_SORTS,
  readPlantFilters,
  sortPlants,
} from "../lib/plantFilters";
import type { PlantFilters, PlantSort } from "../lib/plantFilters";
import { displayName } from "../lib/text";
import { useRecords } from "../lib/useRecords";
import { useVisibleIds } from "../lib/useVisibleIds";
import { anyOf, facet, order } from "../parts/filterParts";
import { IndexFrame } from "../parts/IndexFrame";
import { useShown } from "../parts/ShowMore";
import { VirtualGrid } from "../parts/VirtualGrid";
import { PlantCell } from "./PlantCell";
import { usePlantBox } from "./usePlantBox";

const copy = library.plantsIndex;
const { values } = library;

const NONE: readonly Plant[] = [];

/** Text under a plant, and the way down to the next row. */
const BELOW = 12.5;

const layout = (room: number) =>
  room < 700
    ? { gap: 16, least: (room - 16) / 2 - 1, most: 2, below: BELOW + 1 }
    : { gap: room < 1100 ? 36 : 56, least: 196, most: 6, below: BELOW };

export function PlantIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const filters = useMemo(() => readPlantFilters(params), [params]);
  const prefs = usePrefs();
  const design = useDesign();
  const { sizeOf, liftOf, ready } = usePlantBox();

  const found = useRecords(kb, "plants", filters.query);
  const candidates = useMemo(() => {
    const matching = found.filter((p) => matchesPlant(p, filters));
    if (filters.query && !filters.sort) return matching;
    return sortPlants(matching, filters.sort ?? "easy");
  }, [found, filters]);

  const [visible, onVisible] = useVisibleIds();
  const byFit = filters.fit !== "any";
  const candidateIds = useMemo(() => candidates.map((p) => p.id), [candidates]);
  const fits = useFits("plants", kb, design, byFit ? candidateIds : visible);
  const items = byFit
    ? candidates.filter((p) => {
        const level = fits.get(p.id)?.level;
        return level === "yes" || (filters.fit === "maybe" && level === "maybe");
      })
    : candidates;
  const { shown, more } = useShown(items);

  return (
    <IndexFrame
      kb={kb}
      kind="plants"
      count={items.length}
      progress={
        byFit && fits.checked < candidates.length
          ? library.index.checking(fits.checked, candidates.length)
          : null
      }
      query={filters.query}
      onChange={change}
      parts={plantParts(filters, change)}
      clear={NO_PLANT_FILTERS}
      table={() => ({
        heads: [copy.title, copy.table.height, copy.table.light, copy.table.co2],
        rows: items.map((p) => [
          displayName(p.name),
          fmtLength(p.heightCm[1], prefs),
          values.light[p.light],
          values.co2[p.co2],
        ]),
      })}
    >
      <VirtualGrid
        // A drawing that turns into a photo a moment later would flicker.
        items={ready ? shown : NONE}
        sizeOf={sizeOf}
        layout={layout}
        keyOf={(p) => p.id}
        onVisible={onVisible}
        label={copy.title}
        render={(p, size) => (
          <PlantCell
            plant={p}
            size={size}
            lift={liftOf(p, size.width)}
            fit={fits.get(p.id)}
            prefs={prefs}
            scientific={!!filters.query}
          />
        )}
      />
      {more}
      <p className="mt-10 max-w-[68ch] text-silt">
        {copy.pictures} {items.some((p) => p.underwater) && living.housePlants.pictures}
      </p>
    </IndexFrame>
  );
}

type Sort = PlantSort | "best";

/** The filters as a sentence. The first two and the order are always said, the others once they are in use. */
function plantParts(f: PlantFilters, onChange: (patch: Patch) => void): FilterPart[] {
  const { index, fit } = library;
  const { filters: labels, now } = copy;
  const usual: Sort = f.query ? "best" : "easy";
  const sort = f.sort ?? usual;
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
      label: labels.form,
      words: f.form ? now.form[f.form] : now.allForms,
      all: labels.allForms,
      options: FORMS,
      labels: values.form,
      value: f.form,
      onChange: (form) => onChange({ form }),
    }),
    anyOf({
      label: labels.light,
      words: now.light(index.either(f.light.map((v) => values.light[v]))),
      options: LIGHTS,
      labels: values.light,
      value: f.light,
      onChange: (light) => onChange({ light }),
    }),
    anyOf({
      label: labels.co2,
      words: index.either(f.co2.map((v) => now.co2[v])),
      options: CO2_NEEDS,
      labels: values.co2,
      value: f.co2,
      onChange: (co2) => onChange({ co2 }),
    }),
    anyOf({
      label: labels.place,
      words: index.either(f.place.map((v) => now.place[v])),
      options: PLACES,
      labels: values.placement,
      value: f.place,
      onChange: (place) => onChange({ place }),
    }),
    anyOf({
      label: labels.growth,
      words: now.growth(index.either(f.growth.map((v) => values.growth[v]))),
      options: GROWTHS,
      labels: values.growth,
      value: f.growth,
      onChange: (growth) => onChange({ growth }),
    }),
    anyOf({
      label: labels.difficulty,
      words: now.care(index.either(f.difficulty.map((v) => values.difficulty[v]))),
      options: PLANT_CARE,
      labels: values.difficulty,
      value: f.difficulty,
      onChange: (care) => onChange({ care }),
    }),
    {
      kind: "switch",
      label: labels.tough,
      words: now.tough,
      set: f.tough,
      rare: true,
      onChange: (tough) => onChange({ tough: tough ? "yes" : null }),
    },
    {
      kind: "switch",
      label: living.housePlants.filter,
      words: living.housePlants.words,
      set: f.house,
      rare: true,
      onChange: (house) => onChange({ house: house ? "yes" : null }),
    },
    order<Sort>({
      label: index.order,
      words: now.sorts[sort],
      options: f.query ? ["best", ...PLANT_SORTS] : PLANT_SORTS,
      labels: copy.sorts,
      value: sort,
      onChange: (next) => onChange({ sort: next === usual ? null : next }),
    }),
  ];
}

import { useCallback, useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { library } from "../../../copy/library";
import type { Kb, Plant } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import type { Preferences } from "../../../domain/types";
import { fmtLength } from "../../../domain/units";
import { PlantFigure, useAssetIndex, useAssetStatus, useCarried } from "../../../ui";
import type { FilterPart } from "../../../ui";
import { FITS } from "../lib/animalFilters";
import type { Fit } from "../lib/fit";
import { useFits } from "../lib/fitQueue";
import { useFilterParams } from "../lib/params";
import type { Patch } from "../lib/params";
import { libraryPath } from "../lib/paths";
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
import { dryShare, isEpiphyte, isLawn } from "../lib/plantStage";
import { displayName, plantShare } from "../lib/text";
import { useRecords } from "../lib/useRecords";
import { useVisibleIds } from "../lib/useVisibleIds";
import { anyOf, facet, order } from "../parts/filterParts";
import { Borrowed } from "../parts/Borrowed";
import { FitMark } from "../parts/FitMark";
import { IndexFrame } from "../parts/IndexFrame";
import type { Box } from "../parts/packRows";
import { useShown } from "../parts/ShowMore";
import { Afloat, Handful } from "../parts/Stand";
import { usePlantAspect } from "../parts/useShapes";
import { VirtualGrid } from "../parts/VirtualGrid";
import { whole } from "../parts/whole";

const copy = library.plantsIndex;
const { values } = library;

const NONE: readonly Plant[] = [];

/** Text under a plant, and the way down to the next row. */
const BELOW = 12.5;

const layout = (room: number) =>
  room < 700
    ? { gap: 16, least: (room - 16) / 2 - 1, most: 2, below: BELOW + 1 }
    : { gap: room < 1100 ? 36 : 56, least: 196, most: 6, below: BELOW };

/** What a plant that must not be buried is tied to. */
const PERCH = "seiryu-b";
/** Width of that stone as a share of the plant, and how much of its height the plant stands on. */
const PERCH_WIDE = 0.66;
const PERCH_STEP = 0.62;
/** Width of the substrate around the foot of a rooted plant, as a share of the plant. */
const FOOT = 0.56;

/** Height follows the plant, and the width follows from its shape. */
function pictureBox(plant: Plant, aspect: number, room: number): Box {
  const phone = room < 700;
  const share = plantShare(plant.heightCm[1]);
  const height = share * (phone ? 240 : 380);
  // Two in a row on a phone, or 229 plants are a very long way down.
  const width = Math.min(height * aspect, phone ? (room - 16) / 2 : 400);
  return { width, height: width / aspect };
}

export function PlantIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const filters = useMemo(() => readPlantFilters(params), [params]);
  const prefs = usePrefs();
  const design = useDesign();
  const { aspectOf, ready } = usePlantAspect();
  const perch = useAssetIndex("hardscape").get(PERCH)?.aspect;
  const known = useAssetStatus("hardscape") !== "loading";
  /** How far a plant is off the ground on its stone. */
  const liftOf = useCallback(
    (plant: Plant, width: number) =>
      perch && isEpiphyte(plant) ? ((width * PERCH_WIDE) / perch) * PERCH_STEP : 0,
    [perch],
  );
  const sizeOf = useCallback(
    (plant: Plant, room: number) => {
      const { width, height } = pictureBox(plant, aspectOf(plant), room);
      return { width, height: height + liftOf(plant, width) };
    },
    [aspectOf, liftOf],
  );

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
        items={ready && known ? shown : NONE}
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
      <p className="mt-10 max-w-[68ch] text-silt">{copy.pictures}</p>
    </IndexFrame>
  );
}

function PlantCell({
  plant,
  size: { width, height },
  lift,
  fit,
  prefs,
  scientific,
}: {
  plant: Plant;
  /** With the stone. */
  size: Box;
  lift: number;
  fit: Fit | undefined;
  prefs: Preferences;
  /** Whoever searches may have typed it. */
  scientific: boolean;
}) {
  const [params] = useSearchParams();
  const picture = useCarried<HTMLSpanElement>(`plant ${plant.id}`);
  return (
    <Link
      to={libraryPath("plants", plant.id)}
      state={{ from: params.toString() }}
      className="group block rounded-sm outline-offset-8"
    >
      <span className="relative isolate block" style={{ width, height }}>
        {/* Rooted, so it leans instead of moving away. */}
        <span
          ref={picture}
          className="block origin-bottom transition-transform duration-700 ease-float group-hover:-skew-x-4"
          style={{ width, height: height - lift }}
        >
          <PlantFigure plant={plant} decorative className="size-full" />
        </span>
        {lift > 0 && (
          <img
            src={`${import.meta.env.BASE_URL}assets/hardscape/${PERCH}.webp`}
            alt=""
            loading="lazy"
            className="absolute bottom-0 left-1/2 z-[-1] -translate-x-1/2"
            style={{ width: width * PERCH_WIDE }}
          />
        )}
        {plant.form === "floating" ? (
          <Afloat width={width} top={height * dryShare(plant)} />
        ) : (
          <Handful width={width * (isLawn(plant) ? 1 : lift ? PERCH_WIDE : FOOT)} />
        )}
      </span>
      <span className="title mt-4 -mb-1 line-clamp-2 pb-1 text-lg leading-6 max-md:line-clamp-3 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
        {displayName(plant.name)}
      </span>
      {scientific && <span className="block truncate text-sm italic">{plant.scientific}</span>}
      <span className="mt-1 block text-sm">
        {copy.line(whole(fmtLength(plant.heightCm[1], prefs)), values.light[plant.light])}
      </span>
      <FitMark fit={fit} className="mt-1" />
      <Borrowed subject={plant} />
    </Link>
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

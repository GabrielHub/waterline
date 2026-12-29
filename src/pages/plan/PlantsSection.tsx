import clsx from "clsx";
import { Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef } from "react";
import type { CSSProperties } from "react";
import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import type { Plant } from "../../data/schema";
import { lowerName } from "../../domain/names";
import { useApp } from "../../domain/store";
import { DIRT_ID } from "../../domain/substrate";
import type { Preferences, TankDesign } from "../../domain/types";
import { fmtLength, fmtRange } from "../../domain/units";
import {
  Button,
  Combobox,
  IconButton,
  PlantFigure,
  Stepper,
  TextLink,
  isCalm,
  useIsPhone,
  flatUrl,
  useAssetIndex,
  useNear,
  usePlantExtent,
} from "../../ui";
import { displayName } from "../stock/logic/text";
import { applyWithUndo } from "../stock/shared/undo";
import { plantingPlan } from "./logic/planting";
import type { PlantRow, Zone } from "./logic/planting";
import { BANK_PX, bankAt, bankShape } from "./shared/bank";
import { stirGrains } from "./shared/stir";
import { usePlaces } from "./shared/usePlaces";
import type { Place } from "./shared/usePlaces";
import { Section, Status } from "./shared/Section";
import "./plan.css";

const copy = planCopy.plants;

/** From the front glass to the back glass, as the section is seen. What floats comes last, over the deep end. */
const FROM_FRONT: readonly Zone[] = ["front", "attached", "middle", "back", "surface"];
/** More of one kind stand behind these. */
const MOST = 6;
/** Where the plants of a group stand: share of its width, size and whether it is turned round. */
const STANDS = [
  { x: 50, size: 1, flip: false },
  { x: 28, size: 0.86, flip: true },
  { x: 73, size: 0.9, flip: true },
  { x: 12, size: 0.76, flip: false },
  { x: 90, size: 0.72, flip: false },
  { x: 61, size: 0.68, flip: true },
] as const;
/** How deep the feet go into the bed, px. */
const ROOTED = 14;

/** Height on screen for a height in the tank. Carpets are drawn taller than they are, or nobody would see them. */
const shownHeight = (cm: number, most: number): number =>
  Math.round(Math.min(most, Math.max(72, 46 + cm * 4.6)));

/** Until a plant that was pulled out is out of sight, ms. The way out in plan.css is as long. */
const PULL_MS = 420;

/** As many of a plant as there are, up to a few. Another one is pressed into the bed, and one that goes is pulled out. */
function Group({
  plant,
  count,
  planted,
  tint,
  height,
  clear,
}: {
  plant: Plant;
  count: number;
  planted: boolean;
  tint: string;
  height: number;
  /** Height up to which the leaves of its neighbours reach, so that no words are set there. */
  clear: number;
}) {
  const extent = usePlantExtent()(plant);
  const root = useRef<HTMLDivElement>(null);
  const before = useRef(planted ? 0 : count);
  const width = height * (extent.widthCm / extent.heightCm);
  useEffect(() => {
    const had = before.current;
    before.current = count;
    if (count === had || !root.current) return;
    // More than are drawn still go in somewhere.
    const { x } = STANDS[(Math.max(count, had) - 1) % MOST];
    stirGrains(root.current, x, tint, count < had);
  }, [count, tint]);
  return (
    <div
      ref={root}
      className="plan-group relative w-full"
      style={{ height: Math.max(height, clear) }}
      aria-hidden
    >
      {STANDS.slice(0, MOST).map(({ x, size, flip }, i) => (
        <span
          key={i}
          className={clsx("plan-plant", i >= count && "plan-plant-gone")}
          style={
            {
              left: `${x}%`,
              width: Math.min(width, 320) * size,
              height: height * size,
              zIndex: Math.round(size * 10),
              "--flip": flip ? -1 : 1,
              filter: `brightness(${(0.55 + size * 0.45).toFixed(2)})`,
            } as CSSProperties
          }
        >
          <PlantFigure
            plant={plant}
            decorative
            className="block size-full object-contain object-bottom"
          />
        </span>
      ))}
    </div>
  );
}

function PlantItem({
  place: { row, planted, gone },
  onGone,
  prefs,
  lift,
  tint,
  height,
  clear,
}: {
  place: Place;
  /** It has left the picture. */
  onGone: () => void;
  prefs: Preferences;
  height: number;
  clear: number;
  /** Height of the bed under it, px. */
  lift: number;
  tint: string;
}) {
  const { plant, count, zone, spacingCm, remarks } = row;
  const setPlantCount = useApp((s) => s.setPlantCount);
  const name = displayName(plant.name);
  const floats = zone === "surface";
  const leave = useEffectEvent(onGone);
  useEffect(() => {
    if (!gone) return undefined;
    const timer = setTimeout(leave, isCalm() ? 0 : PULL_MS);
    return () => clearTimeout(timer);
  }, [gone]);
  const remove = () => {
    const { plants } = useApp.getState().active();
    applyWithUndo(
      { plants: plants.filter((p) => p.plantId !== plant.id) },
      copy.removed(lowerName(plant.name)),
    );
  };
  return (
    <li
      className={clsx(
        "plan-place flex shrink-0 grow flex-col",
        floats && "self-start flex-col-reverse justify-end",
        planted && "plan-planted",
        gone && "plan-place-gone",
      )}
      inert={gone}
      style={{ translate: `0 ${floats ? 0 : ROOTED - Math.round(lift)}px` }}
    >
      <div className={clsx("plan-label relative z-10", floats ? "pt-3" : "pb-4")}>
        <h3 className="text-lg">
          <TextLink to={`/library/plants/${plant.id}`} className="decoration-transparent">
            {name}
          </TextLink>
        </h3>
        <p className="mt-0.5 text-sm text-silt">
          {[
            copy.zones[zone],
            copy.height(fmtRange("length", plant.heightCm, prefs)),
            ...(spacingCm === null ? [] : [copy.spacing(fmtLength(spacingCm, prefs))]),
          ].join(", ")}
        </p>
        {remarks.map(({ health, text }) => (
          <Status key={text} health={health} className="mt-1 text-sm">
            {text}
          </Status>
        ))}
        <div className="mt-1.5 -ml-2 flex items-center">
          <Stepper
            what={lowerName(plant.name)}
            value={count}
            size="sm"
            onChange={(n) => (n === 0 ? remove() : setPlantCount(plant.id, n))}
          />
          <IconButton
            icon={Trash2}
            size="sm"
            label={copy.remove(lowerName(plant.name))}
            onClick={remove}
            className="ml-1"
          />
        </div>
      </div>
      <Group
        plant={plant}
        count={count}
        planted={planted}
        tint={tint}
        height={height}
        clear={clear}
      />
    </li>
  );
}

/** The planting list as the tank will look from the side: every plant in its place on the bed it grows in. */
export function PlantsSection({
  design,
  kb,
  prefs,
}: {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
}) {
  const setPlantCount = useApp((s) => s.setPlantCount);
  const plan = useMemo(() => plantingPlan(design, kb, prefs), [design, kb, prefs]);
  const { substrate } = design.scene;
  const [bed, near] = useNear<HTMLSpanElement>();
  const tint = useAssetIndex("materials").get(substrate.asset)?.swatch ?? "#8d7b62";
  const rows = useMemo(
    () => plan.rows.toSorted((a, b) => FROM_FRONT.indexOf(a.zone) - FROM_FRONT.indexOf(b.zone)),
    [plan],
  );
  const { places, forget } = usePlaces(rows);
  const extentOf = usePlantExtent();
  const most = useIsPhone() ? 190 : 300;
  const heightOf = ({ plant, zone }: PlantRow) =>
    shownHeight(zone === "surface" ? extentOf(plant).heightCm : plant.heightCm[1], most);
  /** Height of the plants beside a place, or 0 at the ends. */
  const beside = (at: number) =>
    Math.max(...[rows[at - 1], rows[at + 1]].map((row) => (row ? heightOf(row) : 0)));
  const unknown = design.plants.filter((p) => !kb.plantsById.has(p.plantId));
  const matches = plan.level === design.plantLevel;
  const add = (plant: Plant) => {
    const has = design.plants.find((p) => p.plantId === plant.id)?.count ?? 0;
    // Small plants are bought by the pot and look lost on their own.
    setPlantCount(plant.id, has + (plant.widthCm[1] <= 12 ? 3 : 1));
  };
  return (
    <Section
      id="plants"
      headline={plan.total ? copy.headline(plan.total) : copy.none}
      detail={
        plan.total > 0 ? (
          <>
            <p>
              {copy.cover(Math.round(plan.cover / 5) * 5)}{" "}
              {matches
                ? copy.matches(copy.levels[design.plantLevel])
                : copy.differs(copy.levels[design.plantLevel], copy.levels[plan.level])}
            </p>
            {!matches && (
              <Button
                size="sm"
                className="mt-2"
                onClick={() => applyWithUndo({ plantLevel: plan.level }, copy.used)}
              >
                {copy.useReal(copy.levels[plan.level])}
              </Button>
            )}
          </>
        ) : (
          <p>{copy.noneDetail}</p>
        )
      }
      aside={
        <Combobox<Plant>
          label={copy.add}
          placeholder={copy.addPlaceholder}
          search={(query) => kb.search(query, ["plants"], 8).map((hit) => hit.item)}
          getKey={(p) => p.id}
          getLabel={(p) => displayName(p.name)}
          onSelect={add}
          clearOnSelect
          className="w-full max-w-md"
        />
      }
    >
      {unknown.length > 0 && (
        <ul className="mt-6">
          {unknown.map(({ plantId }) => (
            <li key={plantId} className="flex items-center gap-3 py-1">
              <span>{copy.unknown}</span>
              <IconButton
                icon={Trash2}
                size="sm"
                label={copy.remove(plantId.replaceAll("-", " "))}
                onClick={() => setPlantCount(plantId, 0)}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="plan-bank" style={{ "--ground": tint } as CSSProperties}>
        <div className="relative flex w-max min-w-full flex-col justify-end">
          <ul
            className="gutter flex items-end"
            // Room for the lift on to the bed. It is the same for every depth, so that nothing moves while one is set.
            style={{ paddingTop: 128, minHeight: BANK_PX + 40 }}
          >
            {places.map((place, i) => {
              const at = place.gone ? i : rows.indexOf(place.row);
              return (
                <PlantItem
                  key={place.row.plant.id}
                  place={place}
                  onGone={() => forget(place.row.plant.id)}
                  prefs={prefs}
                  lift={bankAt(substrate, Math.min(1, (at + 0.5) / rows.length))}
                  tint={tint}
                  height={heightOf(place.row)}
                  clear={place.gone || place.row.zone === "surface" ? 0 : 0.8 * beside(at)}
                />
              );
            })}
          </ul>
          <span
            ref={bed}
            aria-hidden
            className="plan-bed"
            style={{
              height: BANK_PX,
              clipPath: bankShape(substrate),
              backgroundColor: tint,
              backgroundImage: `linear-gradient(rgb(6 41 49 / 0.18), rgb(20 14 10 / 0.12) 30%, rgb(20 14 10 / 0.5)), ${near ? `url(${flatUrl(substrate.asset)})` : "none"}`,
            }}
          />
          {design.substrateId === DIRT_ID && (
            <span
              aria-hidden
              className="plan-bed"
              style={{
                height: BANK_PX,
                clipPath: bankShape(substrate, true),
                backgroundImage: `linear-gradient(rgb(20 14 10 / 0.36), rgb(20 14 10 / 0.5)), ${near ? `url(${flatUrl("aqua-soil")})` : "none"}`,
              }}
            />
          )}
        </div>
      </div>
    </Section>
  );
}

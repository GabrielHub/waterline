import clsx from "clsx";
import { Sprout } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import type { Plant } from "../../../data";
import type { Preferences } from "../../../domain/types";
import { fmtLength } from "../../../domain/units";
import { PlantFigure, SEVERITY, TONE_TEXT, useCarried } from "../../../ui";
import type { Fit } from "../lib/fit";
import { libraryPath } from "../lib/paths";
import { dryShare, isLawn } from "../lib/plantStage";
import { displayName } from "../lib/text";
import { Borrowed } from "../parts/Borrowed";
import { FitMark } from "../parts/FitMark";
import type { Box } from "../parts/packRows";
import { Afloat, Handful } from "../parts/Stand";
import { whole } from "../parts/whole";
import { PERCH, PERCH_WIDE } from "./usePlantBox";

const copy = library.plantsIndex;
const { values } = library;

/** Width of the substrate around the foot of a rooted plant, as a share of the plant. */
const FOOT = 0.56;

const HOUSE_MARK = { no: SEVERITY.stop, "roots-only": SEVERITY.warn };

/** Says that a plant does not live under water, where the others say whether they suit the tank. */
export function HouseMark({ underwater }: { underwater: NonNullable<Plant["underwater"]> }) {
  const { icon: Icon, tone } = HOUSE_MARK[underwater];
  return (
    <span className="mt-1 flex items-start gap-1.5 text-sm">
      <Icon className={clsx("mt-0.5 size-4 shrink-0", TONE_TEXT[tone])} aria-hidden />
      <span className="min-w-0">{living.housePlant.mark[underwater]}</span>
    </span>
  );
}

const NAME =
  "title mt-4 -mb-1 line-clamp-2 pb-1 text-lg leading-6 max-md:line-clamp-3 decoration-rim decoration-1 underline-offset-4 group-hover:underline";

/** A house plant among the water plants: its name and what becomes of it. */
function HousePlantCell({
  plant,
  size,
  scientific,
}: {
  plant: Plant;
  size: Box;
  scientific: boolean;
}) {
  const [params] = useSearchParams();
  return (
    <Link
      to={libraryPath("plants", plant.id)}
      state={{ from: params.toString() }}
      className="group block rounded-sm outline-offset-8"
    >
      <span className="flex items-end" style={size}>
        <Sprout className="size-14 text-silt max-md:size-10" strokeWidth={1} aria-hidden />
      </span>
      <span className={NAME}>{displayName(plant.name)}</span>
      {scientific && <span className="block truncate text-sm italic">{plant.scientific}</span>}
      <span className="mt-1 block text-sm">{living.housePlant.kind}</span>
      {plant.underwater && <HouseMark underwater={plant.underwater} />}
    </Link>
  );
}

interface PlantCellProps {
  plant: Plant;
  /** With the stone. */
  size: Box;
  lift: number;
  fit: Fit | undefined;
  prefs: Preferences;
  /** Whoever searches may have typed it. */
  scientific: boolean;
}

/** A plant in a list: its picture, its name and whether it suits the tank. */
export const PlantCell = (props: PlantCellProps) =>
  props.plant.underwater ? <HousePlantCell {...props} /> : <WaterPlantCell {...props} />;

function WaterPlantCell({
  plant,
  size: { width, height },
  lift,
  fit,
  prefs,
  scientific,
}: PlantCellProps) {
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
      <span className={NAME}>{displayName(plant.name)}</span>
      {scientific && <span className="block truncate text-sm italic">{plant.scientific}</span>}
      <span className="mt-1 block text-sm">
        {copy.line(whole(fmtLength(plant.heightCm[1], prefs)), values.light[plant.light])}
      </span>
      <FitMark fit={fit} className="mt-1" />
      <Borrowed subject={plant} />
    </Link>
  );
}

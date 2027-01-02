import { useMemo } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { mixCopy } from "../../copy/compatibility";
import { shared } from "../../copy/shared";
import type { Kb } from "../../data";
import { substrateOf } from "../../domain/chemistry";
import { waterLitres } from "../../domain/geometry";
import { usePrefs } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { tankSizeName } from "../../domain/tankSize";
import { fmt, fmtLength, fmtTemp, fmtWater } from "../../domain/units";
import { Cutaway, PlantFigure, SpeciesFigure, useIsPhone } from "../../ui";
import { libraryPath } from "../library/lib/paths";
import { countOf, displayName } from "../library/lib/text";
import { beside } from "../library/lib/water";
import { Findings } from "../library/parts/InYourTank";
import { StopMark } from "../stock/shared/StopMark";
import { Rows } from "../tools/parts/Rows";
import { contentsOf } from "./contents";

const percent = (value: number): string => `${Math.round(value)}%`;

/** Width of the largest animal, px. The others follow from it, down to a size at which one still sees what it is. */
const LARGEST = 340;
const SMALLEST = 84;

/** The tank afloat, what to know about it, then everything that is in it. */
export function TankReport({ design, kb }: { design: TankDesign; kb: Kb }) {
  const prefs = usePrefs();
  const phone = useIsPhone();
  const { level, fix, plants, missing } = useMemo(
    () => contentsOf(design, kb, prefs),
    [design, kb, prefs],
  );
  const soil = substrateOf(design, kb);
  const { tank, water, equipment } = design;
  const length = (cm: number): string => fmtLength(cm, prefs);
  const animals = level.perSpecies.flatMap((row) => {
    const species = kb.speciesById.get(row.speciesId);
    return species ? [{ row, species }] : [];
  });
  const longest = Math.max(1, ...animals.map(({ species }) => species.sizeCm));
  const widthOf = (sizeCm: number): number =>
    Math.max(SMALLEST, (sizeCm / longest) * (phone ? LARGEST / 2 : LARGEST));

  return (
    <div className="space-y-24 max-md:space-y-16">
      <Cutaway design={design} kb={kb} afloat maxHeight={phone ? 420 : 620} />
      <div className="grid gap-x-20 gap-y-14 lg:grid-cols-2">
        <div>
          {level.perSpecies.length ? (
            <StopMark size="large" percent={level.percent} band={level.band} issues={fix.items}>
              {shared.level}
            </StopMark>
          ) : (
            <p className="title text-2xl">{shared.noLevel}</p>
          )}
          <p className="mt-6 text-lg">{mixCopy.count(fix.count)}</p>
          <Findings issues={[...fix.items, ...fix.notes]} className="mt-8 max-w-[60ch]" />
        </div>
        <div className="space-y-10">
          <Rows
            rows={[
              {
                label: shared.size,
                hint: shared.dimensions(
                  length(tank.lengthCm),
                  length(tank.widthCm),
                  length(tank.heightCm),
                ),
                value: tankSizeName(tank, prefs),
                strong: true,
              },
              { label: shared.water, value: fmtWater(waterLitres(design), prefs) },
              { label: shared.temperature, value: fmtTemp(water.tempC, prefs) },
              { label: shared.acidity, value: beside(fmt("ph", water.ph, prefs)) },
              { label: shared.hardness, value: fmt("gh", water.gh, prefs) },
            ]}
          />
          <dl className="space-y-4">
            {soil && <Word label={shared.soil}>{displayName(soil.name)}</Word>}
            <Word label={shared.filter}>{shared.filters[equipment.filterType]}</Word>
            <Word label={shared.light}>
              {shared.lightHours(equipment.lightLevel, equipment.lightHours)}
            </Word>
          </dl>
        </div>
      </div>
      <Contents title={shared.animals} empty={shared.noAnimals}>
        {animals.map(({ row, species }) => (
          <Item
            key={species.id}
            to={libraryPath("species", species.id)}
            figure={
              <span className="block max-w-full" style={{ width: widthOf(species.sizeCm) }}>
                <SpeciesFigure species={species} decorative className="w-full" />
              </span>
            }
            name={countOf(species, row.count)}
            note={shared.share(percent(row.percent))}
          />
        ))}
      </Contents>
      <Contents title={shared.plants} empty={shared.noPlants}>
        {plants.map(({ plant, count: n }) => (
          <Item
            key={plant.id}
            to={libraryPath("plants", plant.id)}
            figure={
              <PlantFigure
                plant={plant}
                decorative
                className="h-40 w-auto max-w-full object-contain object-left-bottom max-md:h-28"
              />
            }
            name={displayName(plant.name)}
            note={shared.plantCount(n)}
          />
        ))}
      </Contents>
      {missing > 0 && <p>{shared.missing(missing)}</p>}
    </div>
  );
}

function Word({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-silt">{label}</dt>
      <dd className="title text-lg">{children}</dd>
    </div>
  );
}

interface ContentsProps {
  title: string;
  /** Said when there is nothing of the kind. */
  empty: string;
  children: readonly ReactNode[];
}

function Contents({ title, empty, children }: ContentsProps) {
  return (
    <section>
      <h2 className="title text-2xl">{title}</h2>
      {children.length ? (
        <ul className="mt-8 flex flex-wrap items-end gap-x-14 gap-y-12 max-md:grid max-md:grid-cols-2 max-md:gap-x-6 max-md:gap-y-10">
          {children}
        </ul>
      ) : (
        <p className="mt-3">{empty}</p>
      )}
    </section>
  );
}

interface ItemProps {
  to: string;
  figure: ReactNode;
  name: string;
  note: string;
}

function Item({ to, figure, name, note }: ItemProps) {
  return (
    <li className="max-w-full">
      <Link to={to} className="group block rounded-md outline-offset-8">
        {figure}
        <span className="mt-4 block underline decoration-rim underline-offset-4 group-hover:decoration-ink">
          {name}
        </span>
        <span className="mt-0.5 block text-sm text-silt">{note}</span>
      </Link>
    </li>
  );
}

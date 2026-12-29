import clsx from "clsx";
import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Plant } from "../../../data/schema";
import { lowerName, sentence } from "../../../domain/names";
import type { LightLevel, PlantLevel, TankDesign } from "../../../domain/types";
import { Combobox, PlantFigure, Switch } from "../../../ui";
import { samplePlants } from "../design";
import { MARKS } from "../form";
import { CountedRow } from "../parts/CountedRow";
import { Layer } from "../parts/Ground";
import { Lines, Pictures, Words } from "../parts/Options";
import type { StepProps } from "../parts/step";

const LEVELS: readonly PlantLevel[] = ["none", "light", "moderate", "heavy"];
const LIGHTS: readonly LightLevel[] = ["low", "medium", "high"];
/** How many plants stand for an amount, and how much of the height they take. */
const DRAWN: Record<PlantLevel, { count: number; tall: number }> = {
  none: { count: 0, tall: 0 },
  light: { count: 2, tall: 0.62 },
  moderate: { count: 5, tall: 0.78 },
  heavy: { count: 12, tall: 1 },
};
/** Spreads the plants without a pattern the eye can find. */
const GOLDEN = 0.618;

interface PatchProps {
  dirted?: boolean;
  plants: readonly Plant[];
  level: PlantLevel;
  bed: string;
  on: boolean;
}

/** A stretch of the tank bottom with as much growing on it as the answer means. */
function Growth({ plants, level, bed, on, dirted }: PatchProps) {
  const { count, tall } = DRAWN[level];
  const drawn = Array.from({ length: plants.length ? count : 0 }, (_, i) => {
    const plant = plants[i % plants.length];
    const height =
      Math.min(1, Math.max(0.34, plant.heightCm[1] / 42)) * (1 - (i % 3) * 0.08) * tall;
    return { plant, height, x: 22 + ((i * GOLDEN + 0.3) % 1) * 56 };
  }).toSorted((a, b) => b.height - a.height);
  return (
    <span className="relative block h-38 max-sm:h-28" aria-hidden>
      <span
        className={clsx(
          "absolute inset-x-0 top-0 bottom-3 origin-bottom transition-transform duration-900 ease-float",
          !on && "scale-y-[0.86]",
        )}
      >
        {drawn.map(({ plant, height, x }, i) => (
          <span
            key={i}
            className="absolute bottom-0 flex -translate-x-1/2 items-end"
            style={{ height: `${height * 100}%`, left: `${x}%` }}
          >
            <PlantFigure plant={plant} decorative className="h-full w-auto max-w-none" />
          </span>
        ))}
      </span>
      <span className="absolute inset-x-0 bottom-0 h-7">
        <Layer material={bed} top={34} shift={LEVELS.indexOf(level) * 2.1} />
        {dirted && <Layer material="aqua-soil" top={67} shift={LEVELS.indexOf(level) * 2.1} />}
      </span>
    </span>
  );
}

/** Easy plants that show each amount and each kind of light. */
function useExamples(design: TankDesign, kb: StepProps["kb"], light: LightLevel) {
  const { tank } = design;
  const size = `${tank.lengthCm}x${tank.widthCm}x${tank.heightCm}`;
  return useMemo(() => {
    const of = (level: PlantLevel, by: LightLevel): Plant[] =>
      kb ? samplePlants(level, by, tank, kb).map(({ plant }) => plant) : [];
    return {
      amount: of("heavy", light),
      byLight: new Map(
        LIGHTS.map((by) => {
          const all = of("heavy", by);
          const own = all.filter((p) => p.light === by);
          return [by, (own.length ? own : all).slice(0, 2)];
        }),
      ),
    };
    // Only the size of the tank matters here, and `size` stands for it.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [kb, size, light]);
}

/** A plan: how much planting, and how much light and work that may take. */
export function Plants({ form, patch, design, kb }: StepProps) {
  const copy = setupCopy.plants;
  const { plants, light } = MARKS.plants(form);
  const examples = useExamples(design, kb, light);
  const walstad = form.bed === "walstad";
  return (
    <>
      {walstad ? (
        <Growth
          plants={examples.amount}
          level="heavy"
          bed={design.scene.substrate.asset}
          on
          dirted
        />
      ) : (
        <Pictures
          legend={copy.amount}
          grid="grid-cols-2 sm:grid-cols-4"
          value={plants}
          onChange={(value) => patch({ plants: value })}
          options={LEVELS.map((value) => ({
            value,
            title: copy.levels[value],
            figure: (
              <Growth
                plants={examples.amount}
                level={value}
                bed={design.scene.substrate.asset}
                on={value === plants}
              />
            ),
          }))}
        />
      )}
      {plants !== "none" && (
        <Lines
          legend={copy.effort}
          named
          value={light}
          onChange={(value) => patch({ light: value })}
          options={LIGHTS.filter((value) => !walstad || value !== "high").map((value) => ({
            value,
            title: copy.efforts[value],
            hint: walstad && value !== "high" ? copy.walstad[value] : copy.effortHint[value],
            figure: (
              <span className="flex h-full items-end justify-end gap-1">
                {examples.byLight.get(value)?.map((plant) => (
                  <PlantFigure
                    key={plant.id}
                    plant={plant}
                    decorative
                    className="max-h-full w-auto max-w-14"
                  />
                ))}
              </span>
            ),
          }))}
        />
      )}
    </>
  );
}

/** A tank that exists: what grows in it. */
export function Planted({ form, patch, kb }: StepProps) {
  const copy = setupCopy.planted;
  const setCount = (plantId: string, count: number) =>
    patch({
      planted:
        count > 0
          ? form.planted.map((p) => (p.plantId === plantId ? { plantId, count } : p))
          : form.planted.filter((p) => p.plantId !== plantId),
    });
  const rows = form.planted.flatMap(({ plantId, count }) => {
    const plant = kb?.plantsById.get(plantId);
    return plant ? [{ plant, count }] : [];
  });
  const { plants, light } = MARKS.planted(form);
  return (
    <>
      <div>
        {kb && (
          <Combobox
            className="max-w-lg"
            label={copy.add}
            hideLabel
            size="lg"
            placeholder={copy.placeholder}
            clearOnSelect
            search={(query) => kb.search(query, ["plants"], 12).map((hit) => hit.item)}
            getKey={(p) => p.id}
            getLabel={(p) => p.name}
            renderItem={(p) => (
              <span className="flex items-center gap-4">
                <PlantFigure plant={p} decorative className="h-11 w-12" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-sm text-silt">{p.scientific}</span>
                </span>
              </span>
            )}
            onSelect={(p) => {
              if (!form.planted.some((o) => o.plantId === p.id))
                patch({ planted: [...form.planted, { plantId: p.id, count: 3 }] });
            }}
          />
        )}
        {rows.length > 0 && (
          <ul className="mt-4">
            {rows.map(({ plant, count }) => (
              <CountedRow
                key={plant.id}
                name={sentence(lowerName(plant.name))}
                what={copy.what(lowerName(plant.name))}
                figure={<PlantFigure plant={plant} decorative className="h-16 w-20" />}
                count={count}
                onCount={(n) => setCount(plant.id, n)}
              />
            ))}
          </ul>
        )}
      </div>
      <Words
        legend={copy.amount}
        value={plants}
        onChange={(value) => patch({ plants: value })}
        options={LEVELS.map((value) => ({ value, title: copy.levels[value] }))}
        hint={plants !== "none" && !rows.length && copy.unnamed}
      />
      {plants !== "none" && (
        <>
          <Words
            legend={copy.light}
            value={light}
            onChange={(value) => patch({ light: value })}
            options={LIGHTS.map((value) => ({ value, title: copy.lights[value] }))}
          />
          <Switch
            className="max-w-sm"
            label={copy.co2}
            checked={form.co2}
            onChange={(co2) => patch({ co2 })}
          />
        </>
      )}
    </>
  );
}

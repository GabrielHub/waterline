import { planCopy } from "../../copy/plan";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import type { WaterChange } from "../../domain/chemistry";
import { lowerName } from "../../domain/names";
import { useApp } from "../../domain/store";
import type { FilterStrength, PlantLevel, Preferences, TankDesign } from "../../domain/types";
import { Button, ChoicePhrase, Combobox, Phrase, Slider, SpeciesFigure, Stepper } from "../../ui";
import type { SelectOption } from "../../ui";
import { displayName } from "../stock/logic/text";
import { applyWithUndo } from "../stock/shared/undo";
import { partOfWater } from "./logic/water";
import { applyTrial, isTrying, NO_TRIAL } from "./logic/whatIf";
import type { Trial } from "./logic/whatIf";

const copy = planCopy.forecast;
const options = <T extends string>(labels: Record<T, string>): SelectOption<T>[] =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
type FilterChoice = FilterStrength | "none";
const FILTERS = options<FilterChoice>(copy.filters);
const PLANTS = options<PlantLevel>(copy.plantLevels);

type Interval = keyof typeof copy.intervals;
const INTERVALS = (Object.keys(copy.intervals) as Interval[])
  // Number-like keys come first in an object whatever their order, which would put "3.5" last.
  .sort((a, b) => Number(a) - Number(b))
  .map((value): SelectOption<Interval> => ({ value, label: copy.intervals[value] }));
const intervalOf = (days: number): Interval =>
  INTERVALS.reduce((best, { value }) =>
    Math.abs(Number(value) - days) < Math.abs(Number(best.value) - days)
      ? { value, label: copy.intervals[value] }
      : best,
  ).value;

interface TrialControlsProps {
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  trial: Trial;
  /** The routine that the plan counts on. */
  planned: WaterChange;
  onChange: (trial: Trial) => void;
}

/** Everything that can be tried on the forecast without touching the plan. */
export function TrialControls({ design, kb, prefs, trial, planned, onChange }: TrialControlsProps) {
  const active = useApp((s) => s.active);
  const change = trial.waterChange ?? planned;
  const { filterType, filterStrength } = design.equipment;
  const plannedFilter: FilterChoice = filterType === "none" ? "none" : filterStrength;
  const set = (patch: Partial<Trial>) => onChange({ ...trial, ...patch });
  // A control that is back where the plan has it is no longer a change.
  const setWater = (next: WaterChange) =>
    set({
      waterChange:
        next.percent === planned.percent && next.everyDays === planned.everyDays ? undefined : next,
    });
  const setAnimals = (speciesId: string, count: number) => {
    const others = trial.animals.filter((a) => a.speciesId !== speciesId);
    const known = trial.animals.some((a) => a.speciesId === speciesId);
    set({
      animals:
        count === 0
          ? others
          : known
            ? trial.animals.map((a) => (a.speciesId === speciesId ? { speciesId, count } : a))
            : [...others, { speciesId, count }],
    });
  };
  const lasting =
    trial.animals.length > 0 || trial.plantLevel !== undefined || trial.filter !== undefined;

  const { sentence } = copy;
  const share = partOfWater(design, change.percent, prefs);
  const often = copy.intervalsNow[intervalOf(change.everyDays)];
  const food = Math.round((trial.feeding ?? 1) * 100);
  const plants = copy.plantLevelsNow[trial.plantLevel ?? design.plantLevel];
  const filter = copy.filtersNow[trial.filter ?? plannedFilter];

  return (
    <section>
      <h3 className="text-xl">{copy.change}</h3>
      {/* Under the chart, so that what opens below a part of it leaves the lines in view. */}
      <div
        role="group"
        aria-label={copy.change}
        className="title mt-3 max-w-[27em] sentence text-xl max-md:text-lg"
      >
        {sentence.change}{" "}
        <Phrase
          label={copy.changeLabel(copy.changePercent, share)}
          className="w-88 px-5 pt-4 pb-2"
          panel={() => (
            <Slider
              label={copy.changePercent}
              value={change.percent}
              min={0}
              max={80}
              step={5}
              format={(n) => partOfWater(design, n, prefs)}
              onChange={(percent) => setWater({ ...change, percent })}
            />
          )}
        >
          {share}
        </Phrase>{" "}
        {sentence.water}{" "}
        <ChoicePhrase
          label={copy.changeLabel(copy.interval, often)}
          options={INTERVALS}
          value={intervalOf(change.everyDays)}
          onChange={(value) => setWater({ ...change, everyDays: Number(value) })}
        >
          {often}
        </ChoicePhrase>
        , {sentence.food}{" "}
        <Phrase
          label={copy.changeLabel(copy.feeding, copy.feedingNow(food))}
          className="w-88 px-5 pt-4 pb-2"
          panel={() => (
            <Slider
              label={copy.feeding}
              value={food}
              min={0}
              max={250}
              step={25}
              format={copy.feedingValue}
              onChange={(percent) => set({ feeding: percent === 100 ? undefined : percent / 100 })}
            />
          )}
        >
          {copy.feedingNow(food)}
        </Phrase>
        , {sentence.plants}{" "}
        <ChoicePhrase
          label={copy.changeLabel(copy.plants, plants)}
          options={PLANTS}
          value={trial.plantLevel ?? design.plantLevel}
          onChange={(level) => set({ plantLevel: level === design.plantLevel ? undefined : level })}
        >
          {plants}
        </ChoicePhrase>{" "}
        {sentence.filter}{" "}
        <span className="whitespace-nowrap">
          <ChoicePhrase
            label={copy.changeLabel(copy.filter, filter)}
            options={FILTERS}
            value={trial.filter ?? plannedFilter}
            onChange={(next) => set({ filter: next === plannedFilter ? undefined : next })}
          >
            {filter}
          </ChoicePhrase>
          ?
        </span>
      </div>
      <Combobox<Species>
        className="mt-5 max-w-md"
        label={copy.animals}
        placeholder={copy.animalsPlaceholder}
        search={(query) => kb.search(query, ["species"], 8).map((hit) => hit.item)}
        getKey={(s) => s.id}
        getLabel={(s) => displayName(s.name)}
        onSelect={(s) => setAnimals(s.id, s.minGroup)}
        clearOnSelect
      />
      {trial.animals.length > 0 && (
        <ul className="mt-3 max-w-lg">
          {trial.animals.map(({ speciesId, count }) => {
            const species = kb.speciesById.get(speciesId);
            if (!species) return null;
            return (
              <li
                key={speciesId}
                className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-4 py-2.5"
              >
                <SpeciesFigure species={species} decorative className="mx-auto max-h-14 w-full" />
                <span className="title text-lg">{displayName(species.name)}</span>
                <Stepper
                  what={lowerName(species.name)}
                  value={count}
                  size="sm"
                  onChange={(n) => setAnimals(speciesId, n)}
                />
              </li>
            );
          })}
        </ul>
      )}
      {isTrying(trial) && (
        <div className="mt-6">
          <div className="flex flex-wrap gap-2.5">
            {lasting && (
              <Button
                variant="primary"
                onClick={() => {
                  const { livestock, plantLevel, equipment } = applyTrial(active(), trial);
                  applyWithUndo({ livestock, plantLevel, equipment }, copy.kept);
                  // Water changes and feeding are not saved, so they stay on trial.
                  onChange({
                    animals: [],
                    waterChange: trial.waterChange,
                    feeding: trial.feeding,
                  });
                }}
              >
                {copy.keep}
              </Button>
            )}
            <Button onClick={() => onChange(NO_TRIAL)}>{copy.reset}</Button>
          </div>
          {lasting && <p className="mt-3 max-w-[54ch] text-silt">{copy.keepDetail}</p>}
        </div>
      )}
    </section>
  );
}

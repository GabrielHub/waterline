import { Pause, Play } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Species } from "../../../data/schema";
import { listNames, pluralName } from "../../../domain/names";
import { Button, Marker, modelFor, useReducedMotion } from "../../../ui";
import { bestOf, showcase } from "../design";
import { MARKS } from "../form";
import { Lane } from "../parts/Lane";
import { Name } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.activity;
const LEVELS = [1, 2, 3, 4, 5] as const;

/** One well-known fish per level, read from the library, preferring those with a photograph. */
function examplesOf(species: readonly Species[]): (Species | undefined)[] {
  const used = new Set<string>();
  return LEVELS.map((level) => {
    const score = (s: Species): number =>
      showcase(s) +
      (modelFor(s)?.exact ? 1 : 0) -
      Math.abs(s.activity - level) * 2 +
      // The calmest fish are loners, the liveliest ones live in groups.
      (level === 1 ? (s.minGroup === 1 ? 2 : 0) : s.minGroup >= 6 ? 1 : 0) -
      Math.max(0, s.sizeCm - 8) * 0.3;
    const best = bestOf(
      species.filter(
        (s) => s.kind === "fish" && !used.has(s.id) && Math.abs(s.activity - level) <= 1,
      ),
      score,
    );
    if (best) used.add(best.id);
    return best;
  });
}

/** Five layers of water with fish that swim as fast as each answer means. */
export function Activity({ form, patch, kb }: StepProps) {
  const name = useId();
  const still = useReducedMotion();
  const [stopped, setStopped] = useState(false);
  const examples = useMemo(() => examplesOf(kb?.species ?? []), [kb]);
  const moving = !still && !stopped;
  const { activity } = MARKS.activity(form);
  return (
    <div>
      <fieldset className="min-w-0">
        <legend className="sr-only">{copy.legend}</legend>
        <div className="relative -mx-4">
          <Marker shape="behind" />
          {LEVELS.map((level, i) => (
            <label
              key={level}
              className="relative grid h-20 origin-left cursor-pointer grid-cols-[12.5rem_minmax(0,1fr)] items-center gap-x-6 rounded-lg px-4 outline-offset-2 transition-[scale,background-color] duration-420 ease-press hover:bg-water has-focus-visible:outline-2 has-focus-visible:outline-ink active:scale-[0.975] active:duration-60 max-sm:grid-cols-[8.5rem_minmax(0,1fr)] max-sm:gap-x-3"
            >
              {/* As large as the row, so that all of it comes into view with the focus. */}
              <input
                type="radio"
                name={name}
                checked={activity === level}
                onChange={() => patch({ activity: level })}
                className="absolute inset-0 cursor-[inherit] appearance-none outline-none"
              />
              <span>
                <Name
                  on={activity === level}
                  className="text-xl tracking-[-0.025em] sm:text-[1.75rem] sm:leading-8"
                >
                  {copy.levels[i]}
                </Name>
                <span className="block text-sm">{copy.hints[i]}</span>
              </span>
              <Lane
                species={examples[i]}
                level={level}
                selected={activity === level}
                moving={moving}
              />
            </label>
          ))}
        </div>
      </fieldset>
      {!still && (
        <Button
          size="sm"
          variant="quiet"
          icon={stopped ? Play : Pause}
          onClick={() => setStopped(!stopped)}
          className="mt-3 -ml-4"
        >
          {stopped ? copy.play : copy.pause}
        </Button>
      )}
      {examples.some(Boolean) && (
        <p className="sr-only">
          {copy.such(
            listNames(
              examples.flatMap((s) => (s ? pluralName(s.name) : [])),
              LEVELS.length,
            ),
          )}
        </p>
      )}
    </div>
  );
}

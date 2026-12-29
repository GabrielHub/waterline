import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import { schedule, scheduleSummary } from "../../../domain/schedule";
import type { Experience } from "../../../domain/types";
import { Rolling, Slider } from "../../../ui";
import { MARKS } from "../form";
import { Lines } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.you;
const LEVELS: readonly Experience[] = ["new", "some", "seasoned"];

export function You({ form, patch, design, kb, prefs }: StepProps) {
  const { experience, minutes } = MARKS.you(form);
  const needs = useMemo(
    () => kb && scheduleSummary(design, schedule(design, kb, { prefs })).minutesPerWeek,
    [design, kb, prefs],
  );
  return (
    <>
      <div className="max-w-xl">
        <p className="title text-3xl max-md:text-2xl" aria-hidden>
          <Rolling amount={minutes}>{copy.minutesValue(minutes)}</Rolling>
          <span className="ml-3 font-sans text-base font-normal tracking-normal">
            {copy.perWeek}
          </span>
        </p>
        <Slider
          className="mt-2"
          label={copy.minutes}
          hideLabel
          min={15}
          max={180}
          step={15}
          value={minutes}
          onChange={(value) => patch({ minutes: value })}
          format={copy.minutesValue}
        />
        {needs !== null && (
          <p className="mt-2" role="status">
            {copy.estimate(Math.round(needs / 5) * 5)}
          </p>
        )}
      </div>
      <Lines
        legend={copy.experience}
        named
        value={experience}
        onChange={(value) => patch({ experience: value })}
        options={LEVELS.map((value) => ({
          value,
          title: copy.levels[value],
          hint: form.start === "existing" ? undefined : copy.levelHint[value],
        }))}
      />
    </>
  );
}

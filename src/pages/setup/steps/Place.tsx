import { TriangleAlert } from "lucide-react";
import { setupCopy } from "../../../copy/setup";
import type { Goals } from "../../../domain/types";
import { fmtWeight, KG_PER_LB } from "../../../domain/units";
import { NumberField } from "../../../ui";
import { weightNote } from "../finish";
import { FURNITURE_KG, furnitureLimit, MARKS } from "../form";
import type { Daylight, Support } from "../form";
import { Lines, Words } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.place;
const ROOMS: readonly Goals["room"][] = ["living", "bedroom", "office", "kids", "other"];
const SUPPORTS: readonly Support[] = ["floor", "upstairs", "furniture", "unsure"];
const DAYLIGHTS: readonly Daylight[] = ["none", "indirect", "direct"];

export function Place({ form, patch, design, kb, prefs }: StepProps) {
  const existing = form.start === "existing";
  const pounds = prefs.length === "in";
  const factor = pounds ? KG_PER_LB : 1;
  const note = existing ? null : weightNote(form, design, kb, prefs);
  const limit = furnitureLimit(form);
  const { room, daylight, support } = MARKS.place(form);
  return (
    <>
      <Words
        legend={copy.room}
        value={room}
        onChange={(value) => patch({ room: value })}
        options={ROOMS.map((value) => ({ value, title: copy.rooms[value] }))}
      />
      <Words
        legend={copy.daylight}
        value={daylight}
        onChange={(value) => patch({ daylight: value })}
        options={DAYLIGHTS.map((value) => ({ value, title: copy.daylights[value] }))}
        hint={copy.daylightHint[daylight]}
      />
      {!existing && (
        <div>
          <Lines
            legend={copy.support}
            named
            value={support}
            onChange={(value) => patch({ support: value })}
            options={SUPPORTS.map((value) => ({ value, title: copy.supports[value] }))}
          />
          {support === "furniture" && (
            <NumberField
              className="mt-4 max-w-72"
              label={copy.furnitureLimit}
              unit={pounds ? "lb" : "kg"}
              optional
              min={10}
              max={1500}
              value={form.furnitureKg === null ? null : form.furnitureKg / factor}
              onChange={(v) => patch({ furnitureKg: v * factor })}
              onClear={() => patch({ furnitureKg: null })}
              hint={copy.furnitureHint(fmtWeight(FURNITURE_KG, prefs))}
            />
          )}
          {note ? (
            <p className="mt-4 flex max-w-[60ch] gap-3" role="status">
              <TriangleAlert className="mt-0.5 size-5.5 shrink-0 text-amber" aria-hidden />
              {note}
            </p>
          ) : (
            limit !== null &&
            form.sizeMode === "space" && (
              <p className="mt-4">{copy.kept(fmtWeight(limit, prefs))}</p>
            )
          )}
        </div>
      )}
    </>
  );
}

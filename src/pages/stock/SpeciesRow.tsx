import clsx from "clsx";
import { CircleCheck, OctagonX, Plus, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { FocusEvent } from "react";
import { memo, useId, useLayoutEffect, useRef, useState } from "react";
import { stockCopy } from "../../copy/stock";
import type { Species } from "../../data/schema";
import { countName, lowerName } from "../../domain/names";
import type { Preferences } from "../../domain/types";
import { Button, PictureRow, SpeciesFigure, Stepper, TONE_TEXT } from "../../ui";
import type { Tone } from "../../ui";
import type { Fit } from "./logic/assess";
import type { PreviewHandlers } from "./hooks";
import { displayName, sizeAndGroup } from "./logic/text";
import { RowName } from "./shared/RowName";
import { SpeciesAdvice } from "./SpeciesAdvice";

const copy = stockCopy.finder;

const FIT: Record<Fit, { icon: LucideIcon; tone: Tone }> = {
  fits: { icon: CircleCheck, tone: "fern" },
  care: { icon: TriangleAlert, tone: "amber" },
  no: { icon: OctagonX, tone: "cardinal" },
};

interface SpeciesRowProps {
  species: Species;
  fit: Fit;
  reason: string;
  /** The line under the reason. Size and group size unless something matters more here. */
  detail?: string;
  /** How many the button adds. */
  group: number;
  /** How many are in the tank now. */
  count: number;
  prefs: Preferences;
  preview: (speciesId: string, count: number) => PreviewHandlers;
  onAdd: (species: Species, count: number) => void;
  onCount: (species: Species, count: number) => void;
}

/**
 * The add button turns into a counter and back, which would leave people who use a keyboard with the focus
 * nowhere. This hands it on to whatever took the place of the control they pressed.
 */
function useKeptFocus(kept: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);
  const before = useRef(kept);
  useLayoutEffect(() => {
    if (before.current === kept) return;
    before.current = kept;
    if (byKeyboard.current) ref.current?.querySelector<HTMLElement>("button:last-of-type")?.focus();
  }, [kept]);
  return {
    ref,
    onFocus: (event: FocusEvent<HTMLElement>) => {
      byKeyboard.current = event.target.matches(":focus-visible");
    },
    onBlur: () => {
      byKeyboard.current = false;
    },
  };
}

/** The counter comes to where the button was, so the second press of a double click would take an animal out again. */
const DOUBLE_CLICK_MS = 500;

/** A species that could be added. Pointing at it shows it in the tank. */
export const SpeciesRow = memo(function SpeciesRow({
  species,
  fit,
  reason,
  detail,
  group,
  count,
  prefs,
  preview,
  onAdd,
  onCount,
}: SpeciesRowProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { icon: Icon, tone } = FIT[fit];
  const kept = count > 0;
  const control = useKeptFocus(kept);
  const addedAt = useRef(-DOUBLE_CLICK_MS);
  const add = () => {
    addedAt.current = performance.now();
    onAdd(species, group);
  };
  return (
    <li data-animal={species.id} className="py-3" {...preview(species.id, group)}>
      <PictureRow
        picture={<SpeciesFigure species={species} decorative className="mx-auto max-h-14 w-full" />}
        name={
          <RowName
            name={displayName(species.name)}
            controls={id}
            open={open}
            onToggle={() => setOpen(!open)}
          />
        }
        detail={
          <>
            <p className="flex gap-1.5 text-ink">
              <Icon className={clsx("mt-0.5 size-4 shrink-0", TONE_TEXT[tone])} aria-hidden />
              {reason}
            </p>
            {/* What it would do to the tank goes once it is in. The row keeps its height. */}
            <p className={clsx("mt-0.5 text-balance", detail && "min-h-[2lh]")}>
              {detail ?? sizeAndGroup(species, prefs)}
            </p>
          </>
        }
        control={
          <div {...control}>
            {kept ? (
              <Stepper
                what={lowerName(species.name)}
                value={count}
                size="sm"
                onChange={(n) =>
                  performance.now() - addedAt.current > DOUBLE_CLICK_MS && onCount(species, n)
                }
              />
            ) : fit === "no" ? (
              // Still possible, for people who already own the animal, but it must not look like a recommendation.
              <Button
                variant="quiet"
                size="sm"
                className="-mx-2.5"
                aria-label={copy.addAnywayLabel(group, lowerName(species.name))}
                onClick={add}
              >
                {copy.addAnyway(group)}
              </Button>
            ) : (
              <Button
                size="sm"
                icon={Plus}
                aria-label={copy.addLabel(countName(species, group))}
                onClick={add}
              >
                {copy.add(group)}
              </Button>
            )}
          </div>
        }
      >
        {open && (
          <div id={id} className="mt-3 pb-3">
            <SpeciesAdvice species={species} prefs={prefs} />
          </div>
        )}
      </PictureRow>
    </li>
  );
});

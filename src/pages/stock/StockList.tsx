import clsx from "clsx";
import { Trash2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { stockCopy } from "../../copy/stock";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import { keepsHarem, pairsThatFit } from "../../domain/compatibility";
import { countName, lowerName, pluralName, sentence } from "../../domain/names";
import type { SpeciesShare, StockingResult } from "../../domain/stocking";
import { useApp } from "../../domain/store";
import type { Issue, Livestock, Preferences, TankDesign } from "../../domain/types";
import {
  Button,
  Field,
  IconButton,
  PictureRow,
  Select,
  SEVERITY,
  SpeciesFigure,
  Stepper,
  TONE_TEXT,
} from "../../ui";
import type { PointedHandlers } from "../../ui";
import { fightsItsOwn } from "./logic/assess";
import { displayName, percentText } from "./logic/text";
import { MovingRows } from "./shared/MovingRows";
import { RowName } from "./shared/RowName";
import { applyWithUndo } from "./shared/undo";
import { SpeciesAdvice } from "./SpeciesAdvice";

const copy = stockCopy.list;

function roomText(
  share: SpeciesShare,
  species: Species,
  alone: boolean,
  pairs: number | null,
  stopped: boolean,
): string {
  if (!share.fits) return copy.tooSmall;
  if (share.count < species.minGroup) return copy.belowGroup(species.minGroup);
  if (alone) return keepsHarem(species) ? copy.aloneMale : copy.alone;
  if (pairs === 1) return copy.pair;
  const ground = pairs === null ? Infinity : Math.max(0, pairs * 2 - share.count);
  const room = Math.min(share.headroom, ground);
  if (!room) return copy.noMore;
  return stopped ? copy.fixFirst : copy.more(room);
}

function removeSpecies(row: Livestock, name: string): void {
  const { livestock } = useApp.getState().active();
  applyWithUndo(
    { livestock: livestock.filter((l) => l.speciesId !== row.speciesId) },
    copy.removed(name),
  );
}

/** Brings the animals of a row forward in the drawing while it is pointed at. */
type PointAt = (key: string, speciesIds: readonly string[]) => PointedHandlers;

interface RowProps {
  row: Livestock;
  species: Species;
  share: SpeciesShare | undefined;
  /** It fights its own kind, so room for more is no reason to add one. */
  alone: boolean;
  /** How many pairs of it have ground of their own. Null for animals that do not live in pairs. */
  pairs: number | null;
  /** The most serious problem this species is part of. */
  issue: Issue | undefined;
  prefs: Preferences;
  open: boolean;
  onToggle: () => void;
  pointAt: PointAt;
}

function StockRow({
  row,
  species,
  share,
  alone,
  pairs,
  issue,
  prefs,
  open,
  onToggle,
  pointAt,
}: RowProps) {
  const id = useId();
  const ref = useRef<HTMLLIElement>(null);
  const setCount = useApp((s) => s.setCount);
  const mark = issue && SEVERITY[issue.severity];

  // Rows are also opened by picking an animal in the drawing, which may be far from its row.
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  return (
    <li
      ref={ref}
      data-animal={species.id}
      className="scroll-mb-4 py-2.5 transition-[translate,opacity] duration-420 ease-settle starting:translate-y-3 starting:opacity-0"
      {...pointAt(species.id, [species.id])}
    >
      <PictureRow
        picture={
          <SpeciesFigure
            species={species}
            variety={row.variety}
            decorative
            className="mx-auto max-h-14 w-full"
          />
        }
        name={
          <RowName
            name={displayName(species.name)}
            controls={id}
            open={open}
            onToggle={onToggle}
            mark={
              mark && (
                <mark.icon
                  className={clsx("inline size-4 align-[-0.15em]", TONE_TEXT[mark.tone])}
                  role="img"
                  aria-label={issue.title}
                />
              )
            }
          />
        }
        detail={
          share && (
            // Two lines, so that the row keeps its height while the counts change.
            <>
              <p>{copy.share(share.percent < 1 ? "<1%" : percentText(share.percent))}</p>
              <p className="first-letter:uppercase">
                {roomText(share, species, alone, pairs, issue?.severity === "stop")}
              </p>
            </>
          )
        }
        control={
          <Stepper
            what={lowerName(species.name)}
            value={row.count}
            size="sm"
            onChange={(count) =>
              count === 0
                ? removeSpecies(row, countName(species, row.count))
                : setCount(species.id, count)
            }
          />
        }
      >
        {open && (
          <div id={id} className="mt-3 space-y-4 pb-3">
            <SpeciesAdvice species={species} prefs={prefs} />
            {species.varieties.length > 0 && (
              <Field label={stockCopy.species.variety} className="max-w-64">
                {(control) => (
                  <Select
                    {...control}
                    value={row.variety ?? ""}
                    options={[
                      { value: "", label: stockCopy.species.anyVariety },
                      ...species.varieties.map((v) => ({ value: v, label: sentence(v) })),
                    ]}
                    onChange={(variety) =>
                      setCount(species.id, row.count, { variety: variety || undefined })
                    }
                  />
                )}
              </Field>
            )}
            <Button
              size="sm"
              icon={Trash2}
              onClick={() => removeSpecies(row, countName(species, row.count))}
            >
              {copy.remove(pluralName(species.name))}
            </Button>
          </div>
        )}
      </PictureRow>
    </li>
  );
}

interface StockListProps {
  kb: Kb;
  design: TankDesign;
  result: StockingResult;
  issues: readonly Issue[];
  prefs: Preferences;
  /** The species whose advice is unfolded. */
  picked: string | null;
  onPick: (speciesId: string | null) => void;
  pointAt: PointAt;
}

export function StockList({
  kb,
  design,
  result,
  issues,
  prefs,
  picked,
  onPick,
  pointAt,
}: StockListProps) {
  const { livestock } = design;
  const total = livestock.reduce((sum, l) => sum + l.count, 0);
  const shares = new Map(result.perSpecies.map((s) => [s.speciesId, s]));
  // The level says that there are none, and the suggestions below say what to do about it.
  if (!livestock.length) return null;
  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-x-4">
        <div>
          <h2 className="text-xl">{copy.title}</h2>
          <p className="text-silt">{copy.summary(total, livestock.length)}</p>
        </div>
        <Button
          variant="quiet"
          size="sm"
          className="-mr-2.5 ml-auto"
          onClick={() => applyWithUndo({ livestock: [] }, copy.cleared(total))}
        >
          {copy.clear}
        </Button>
      </div>
      <MovingRows>
        <ul className="mt-3">
          {livestock.map((row) => {
            const species = kb.speciesById.get(row.speciesId);
            if (!species)
              return (
                <li key={row.speciesId} className="flex items-center justify-between gap-4 py-3">
                  <p className="text-sm text-silt">{copy.unknown}</p>
                  <IconButton
                    icon={Trash2}
                    size="sm"
                    label={copy.remove(row.speciesId.replaceAll("-", " "))}
                    onClick={() => removeSpecies(row, row.speciesId.replaceAll("-", " "))}
                  />
                </li>
              );
            return (
              <StockRow
                key={row.speciesId}
                row={row}
                species={species}
                share={shares.get(row.speciesId)}
                alone={fightsItsOwn(species, design, kb, prefs)}
                pairs={pairsThatFit(species, design.tank)}
                issue={issues.find(
                  (i) => i.severity !== "note" && i.speciesIds.includes(row.speciesId),
                )}
                prefs={prefs}
                open={picked === row.speciesId}
                onToggle={() => onPick(picked === row.speciesId ? null : row.speciesId)}
                pointAt={pointAt}
              />
            );
          })}
        </ul>
      </MovingRows>
    </section>
  );
}

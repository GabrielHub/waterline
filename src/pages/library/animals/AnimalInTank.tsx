import clsx from "clsx";
import { useState } from "react";
import { library } from "../../../copy/library";
import { levelChange } from "../../../copy/stocking";
import type { Kb, Species } from "../../../data";
import { livesAlone } from "../../../domain/answer";
import { useApp, useDesign } from "../../../domain/store";
import { ANSWER, Button, Rolling, Stepper, TextLink } from "../../../ui";
import { askUrl } from "../../../ui/asking";
import { countOf, someOf } from "../lib/text";
import { AddButton, Answer } from "../parts/Answer";
import { Checked, Findings, InYourTank } from "../parts/InYourTank";
import type { AnimalCheck } from "./useAnimalInTank";

const copy = library.yours;

/** A sentence whose percentages roll to their new values. A figure never breaks from its sign. */
const Figures = ({ children }: { children: string }) =>
  children.split(/(\d[\d,]*%)/).map((part, i) =>
    i % 2 ? (
      <Rolling key={i} prose className="whitespace-nowrap">
        {part}
      </Rolling>
    ) : (
      part
    ),
  );

interface AnimalInTankProps {
  species: Species;
  check: AnimalCheck;
}

/** What only stands in the way for now, and what the number does to the stocking level. */
export function AnimalDetail({ check: { answer } }: { check: AnimalCheck }) {
  const own = useApp((s) => s.hasOwnTank);
  const text = [
    answer.reason && answer.forNow,
    answer.kind !== "kept" && levelChange(answer.before, answer.after),
  ]
    .filter(Boolean)
    .join(" ");
  if (!text && own) return null;
  return (
    <>
      <Figures>{text}</Figures> {!own && <Checked />}
    </>
  );
}

/** Whether this many suit the tank, how many to add, and the button that adds them. */
export function AnimalAnswer({ species, check }: AnimalInTankProps) {
  const { answer, against, count, setCount, kept, add } = check;
  const design = useDesign();
  const [sample] = useState(!useApp((s) => s.hasOwnTank));
  const what = countOf(species, answer.add);
  const label = against ? copy.addAnyway(what) : copy.add(what);
  return (
    <Answer
      mark={ANSWER[answer.kind]}
      headline={[answer.headline, answer.reason ?? answer.forNow].filter(Boolean).join(" ")}
      detail={
        // It says less once the reader has a tank of their own, and the page keeps its place then.
        <div className={clsx(sample && "min-h-[2lh]")}>
          <AnimalDetail check={check} />
        </div>
      }
      action={
        answer.add > 0 && (
          <Button
            size="sm"
            variant={against ? "secondary" : "primary"}
            onClick={add}
            aria-label={label}
          >
            {copy.addShort(answer.add)}
          </Button>
        )
      }
    >
      {/* Nobody is invited to count up a second one of a fish that lives alone. */}
      {!(kept > 0 && livesAlone(species, design)) && (
        <Stepper
          what={species.name}
          value={count}
          min={kept > 0 ? 0 : 1}
          max={500}
          onChange={setCount}
        />
      )}
      {answer.add > 0 && (
        <AddButton
          label={label}
          short={against ? copy.addAnywayShort(answer.add) : copy.addShort(answer.add)}
          against={against}
          onClick={add}
        />
      )}
    </Answer>
  );
}

/** The same animals drawn into the tank at their true size, and every reason behind the answer. */
export function AnimalInTank({ kb, species, check }: AnimalInTankProps & { kb: Kb }) {
  const { answer, kept, count } = check;
  const planned = useDesign().status === "planning";
  return (
    <InYourTank kb={kb} preview={{ speciesId: species.id, count }}>
      {kept > 0 && (
        <p className="title mt-5 text-lg">{copy.kept(countOf(species, kept), planned)}</p>
      )}
      <Findings issues={answer.issues} />
      <p className="mt-7 flex flex-wrap gap-x-6 gap-y-3">
        <TextLink to={askUrl(copy.askQuestion(someOf(species, Math.max(1, count))))}>
          {copy.ask}
        </TextLink>
        <TextLink to="/stock">{copy.openStock}</TextLink>
      </p>
    </InYourTank>
  );
}

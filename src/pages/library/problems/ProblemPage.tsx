import { useMemo } from "react";
import { Link } from "react-router";
import { library } from "../../../copy/library";
import { useKb } from "../../../data";
import type { Kb, Problem, Species } from "../../../data";
import { listNames, pluralName, sentence } from "../../../domain/names";
import { useDesign } from "../../../domain/store";
import { markOf, SpeciesFigure, TextLink, TONE_TEXT } from "../../../ui";
import { askUrl } from "../../../ui/asking";
import { keptWhere } from "../lib/fit";
import { guidesForProblem, useGuides } from "../lib/guides";
import { libraryPath } from "../lib/paths";
import { DetailFrame } from "../parts/DetailFrame";
import { DetailFoot } from "../parts/Foot";
import { Checked } from "../parts/InYourTank";
import { READING } from "../parts/Prose";
import { MedicinesFor } from "../parts/SoldAs";
import { Chapter } from "../parts/Section";
import { Urgency } from "../parts/Urgency";

const copy = library.problem;
const SIMILAR = 5;

/** Problems that are treated with something in the water, which not every animal survives. */
const MEDICATED: ReadonlySet<Problem["category"]> = new Set([
  "disease",
  "parasite",
  "algae",
  "pest",
]);
/** Problems of the animals themselves, where a vet can help. */
const FOR_A_VET: ReadonlySet<Problem["category"]> = new Set(["disease", "parasite", "behaviour"]);
const sensitive = (s: Species): boolean =>
  s.kind !== "fish" || s.flags.some((f) => f === "scaleless" || f === "medication-sensitive");

/** Somebody opens this with a sick fish in the tank: what to do now stands first and largest, and nothing decorates it. */
export function ProblemPage({ kb, problem: p }: { kb: Kb; problem: Problem }) {
  const guides = useGuides(guidesForProblem, p);
  const similar = useMemo(
    () =>
      kb
        .search(p.signs.join(" "), ["problems"], SIMILAR + 1)
        .map((hit) => hit.item)
        .filter((other) => other.id !== p.id)
        .slice(0, SIMILAR),
    [kb, p],
  );

  return (
    <DetailFrame
      kind="problems"
      title={p.name}
      subtitle={
        <>
          <p className="text-silt">{copy.categories[p.category]}</p>
          {p.aliases.length > 0 && (
            <p className="mt-1 max-w-[60ch] text-sm text-silt">
              {copy.alsoSold(p.aliases.join(", "))}
            </p>
          )}
        </>
      }
      doubt={
        p.confidence !== "low"
          ? null
          : p.urgency === "act-today"
            ? copy.lowConfidenceUrgent
            : copy.lowConfidence
      }
      answer={
        <p>
          <Urgency urgency={p.urgency} size="lg" />
        </p>
      }
      after={
        <DetailFoot
          guides={guides}
          guidesTitle={copy.guides}
          more={{
            to: `${libraryPath("problems")}?category=${p.category}`,
            label: library.animal.more(copy.categories[p.category]),
          }}
          sources={p.sources}
          confidence={p.confidence}
        />
      }
    >
      <div className="grid gap-x-20 gap-y-14 pt-24 max-md:pt-18 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <section aria-labelledby="first">
          <h2 id="first" className="text-xl">
            {copy.first}
          </h2>
          <ol className="mt-5 space-y-7 max-md:mt-4 max-md:space-y-5">
            {p.firstSteps.map((step, i) => (
              <li
                key={step}
                className="title grid grid-cols-[3rem_minmax(0,1fr)] text-2xl max-md:grid-cols-[2rem_minmax(0,1fr)] max-md:text-xl"
              >
                <span aria-hidden>{i + 1}</span>
                <span className="max-w-[27em]">{step}</span>
              </li>
            ))}
          </ol>
        </section>
        <div className="space-y-12">
          <section aria-labelledby="signs">
            <h2 id="signs" className="text-xl">
              {copy.signs}
            </h2>
            <ul className="mt-5 list-disc space-y-2.5 pl-5 text-lg marker:text-silt">
              {p.signs.map((sign) => (
                <li key={sign} className="pl-1">
                  {sentence(sign)}
                </li>
              ))}
            </ul>
          </section>
          {MEDICATED.has(p.category) && <SensitiveAnimals />}
        </div>
      </div>

      <div className="mt-20 space-y-20 max-md:mt-14 max-md:space-y-14">
        <Chapter title={copy.treatment}>
          <p className={READING}>{p.treatment}</p>
          {FOR_A_VET.has(p.category) && <p className={`mt-5 ${READING}`}>{copy.vet}</p>}
          <p className="mt-5">
            <TextLink to={askUrl(copy.question(p.name))}>{copy.ask}</TextLink>
          </p>
        </Chapter>
        <MedicinesFor problemId={p.id} />
        {p.cautions.length > 0 && (
          <Chapter title={copy.cautions}>
            <ul className={`${READING} list-disc space-y-3 pl-5 marker:text-silt`}>
              {p.cautions.map((caution) => (
                <li key={caution} className="pl-1">
                  {caution}
                </li>
              ))}
            </ul>
          </Chapter>
        )}
        <Chapter title={copy.cause}>
          <p className={READING}>{p.cause}</p>
        </Chapter>
        <Chapter title={copy.prevention}>
          <p className={READING}>{p.prevention}</p>
        </Chapter>
        {similar.length > 0 && (
          <Chapter title={copy.similar}>
            <ul className="grid gap-x-12 gap-y-8 sm:grid-cols-2">
              {similar.map((other) => (
                <li key={other.id}>
                  <Link
                    to={libraryPath("problems", other.id)}
                    className="group give block origin-left outline-offset-6"
                  >
                    <span className="title block text-lg text-balance underline decoration-rim underline-offset-4 group-hover:decoration-ink">
                      {other.name}
                    </span>
                    <span className="mt-1.5 block text-silt">
                      {sentence(other.signs.slice(0, 2).join(", "))}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Chapter>
        )}
      </div>
    </DetailFrame>
  );
}

/** The reader's animals that tolerate medicines badly. They are shown, because a name alone is easily overlooked. */
function SensitiveAnimals() {
  const design = useDesign();
  // The advice of the page is there before this. It is what somebody with a sick fish needs first.
  const kb = useKb();
  if (!kb) return null;
  const animals = keptWhere(design, kb, sensitive);
  const { icon: Icon, tone, label } = markOf(animals.length ? "maybe" : "info");
  return (
    <section>
      <p className="flex gap-3">
        <Icon
          className={`mt-0.5 size-6 shrink-0 ${TONE_TEXT[tone]}`}
          role="img"
          aria-label={label}
        />
        <span className="title text-lg">
          {animals.length
            ? copy.sensitive(sentence(listNames(animals.map((s) => pluralName(s.name)))))
            : copy.sensitiveNone}
        </span>
      </p>
      <div className="pl-9">
        {animals.length > 0 && (
          <>
            <p className="mt-2 text-silt">{copy.sensitiveNote}</p>
            <ul aria-hidden className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3">
              {animals.map((s) => (
                <li key={s.id}>
                  <SpeciesFigure species={s} decorative className="w-24" />
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-3 text-sm text-silt">
          <Checked />
        </p>
      </div>
    </section>
  );
}

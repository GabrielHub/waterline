import { library } from "../../../copy/library";
import type { Kb, Problem, Product } from "../../../data";
import { listNames, lowerName, pluralName } from "../../../domain/names";
import {
  harmsOf,
  sensitiveBeside,
  toldBeside,
  unlistedIn,
  worstOf,
} from "../../../domain/productRisks";
import type { Harm } from "../../../domain/productRisks";
import { useDesign } from "../../../domain/store";
import { markOf, SpeciesFigure, TextLink, TONE_TEXT } from "../../../ui";
import { keptWhere } from "../lib/fit";
import { libraryPath } from "../lib/paths";
import { problemList } from "../lib/products";
import { harmLine, wantsVet } from "../lib/risks";
import { Answer } from "../parts/Answer";
import { Checked } from "../parts/InYourTank";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";

const copy = library.products;
const say = copy.medicinePage;

interface MedicineProps {
  kb: Kb;
  item: Product;
}

/** Whom it may harm in the open tank comes before anything it is good for. */
export function MedicineAnswer({ kb, item }: MedicineProps) {
  const design = useDesign();
  const harms = harmsOf(item, design, kb);
  const level = worstOf(harms);
  const line = harmLine(harms);
  const { risks = [] } = item;
  return (
    <Answer
      mark={markOf(level)}
      headline={`${line ?? (risks.length || harms.length ? say.clear : say.unknown)}.`}
      detail={<MedicineDetail kb={kb} item={item} />}
    />
  );
}

/** What the answer leaves open: animals that no warning names, and what nobody has written about. */
export function MedicineDetail({ kb, item }: MedicineProps) {
  const design = useDesign();
  const harms = harmsOf(item, design, kb);
  const told = toldBeside(harms);
  const sensitive = sensitiveBeside(harms, design, kb);
  const empty = keptWhere(design, kb, () => true).length === 0;
  const calm = worstOf(harms) === "info";
  return (
    <>
      {/* The answer names those with a warning first. These must not be lost behind them. */}
      {told.length > 0 && `${say.mentioned(listNames(told.map((s) => pluralName(s.name))))} `}
      {empty
        ? `${say.emptyNote} `
        : sensitive.length > 0
          ? `${say.sensitive(listNames(sensitive.map((s) => pluralName(s.name))))} `
          : ""}
      {calm && !empty && harms.length > 0 && say.clearNote}
      <span className="mt-2 block">
        <Checked />
      </span>
    </>
  );
}

const unlistedNames = (unlisted: ReturnType<typeof unlistedIn>): string[] =>
  unlisted.map((risk) => copy.unlisted[risk]);

const textOf = ({ risk, animals, plants, mentioned }: Harm): string => {
  const words = copy.risks[risk];
  const names = animals.length
    ? listNames(animals.map((s) => pluralName(s.name)))
    : listNames(plants.map((p) => lowerName(p.name)));
  if (mentioned) return say.mentioned(names || (risk === "filter-bacteria" ? say.filterWord : ""));
  return (names && words.here(names)) || words.none;
};

/** Every warning on record with who it is about here, and then what is not on record. */
export function Harms({ kb, item }: MedicineProps) {
  const design = useDesign();
  const harms = harmsOf(item, design, kb);
  const unlisted = item.kind === "medicine" ? unlistedIn(item) : [];
  return (
    <Chapter title={say.risks} note={say.risksNote}>
      <ul className="space-y-8">
        {harms.map((harm) => {
          const { icon: Icon, tone, label } = markOf(harm.level);
          return (
            <li key={harm.risk} className="flex gap-3.5">
              <Icon
                className={`mt-0.5 size-6 shrink-0 ${TONE_TEXT[tone]}`}
                role="img"
                aria-label={label}
              />
              <div className="min-w-0">
                <h3 className="title text-lg">{copy.risks[harm.risk].title}</h3>
                <p className="mt-1 max-w-[60ch]">{textOf(harm)}</p>
                {harm.animals.length > 0 && (
                  <ul aria-hidden className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
                    {harm.animals.map((s) => (
                      <li key={s.id}>
                        <SpeciesFigure species={s} decorative className="w-24" />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {unlisted.length > 0 && (
        <div className={harms.length ? "mt-10" : undefined}>
          <h3 className="title text-lg">{say.unlisted}</h3>
          <p className="mt-1 max-w-[60ch]">
            {say.unlistedNote(listNames(unlistedNames(unlisted), 5))}
          </p>
        </div>
      )}
    </Chapter>
  );
}

/** What has to be right before the bottle is opened. The app gives no dose: the label does. */
export function BeforeUse({ item }: { item: Product }) {
  const { removeCarbon } = item;
  const carbon =
    removeCarbon === undefined ? say.carbonUnknown : removeCarbon ? say.carbonOut : say.carbonStays;
  const steps = [...(wantsVet(item) ? [say.vet] : []), say.hospital, carbon, say.label];
  return (
    <Chapter title={say.before}>
      <ul className={`${READING} list-disc space-y-3 pl-5 marker:text-silt`}>
        {steps.map((step) => (
          <li key={step} className="pl-1">
            {step}
          </li>
        ))}
      </ul>
    </Chapter>
  );
}

const ProblemLinks = ({ problems }: { problems: readonly Problem[] }) => (
  <ul className="grid gap-x-12 gap-y-4 sm:grid-cols-2">
    {problems.map((p) => (
      <li key={p.id} className="title text-lg">
        <TextLink to={libraryPath("problems", p.id)}>{p.name}</TextLink>
      </li>
    ))}
  </ul>
);

/** The problems it is sold for, and those that people buy it for in vain. */
export function Uses({ kb, item }: MedicineProps) {
  const treats = problemList(item.treats, kb);
  const notFor = problemList(item.notFor, kb);
  return (
    <>
      <Chapter title={say.treats}>
        {treats.length ? (
          <ProblemLinks problems={treats} />
        ) : (
          <p className={READING}>{say.treatsNone}</p>
        )}
      </Chapter>
      {notFor.length > 0 && (
        <Chapter title={say.notFor}>
          <ProblemLinks problems={notFor} />
        </Chapter>
      )}
    </>
  );
}

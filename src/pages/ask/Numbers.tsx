import clsx from "clsx";
import { OctagonX } from "lucide-react";
import { useMemo } from "react";
import type { Answer } from "../../advisor";
import { ask as copy } from "../../copy/ask";
import type { Kb } from "../../data";
import { pluralName } from "../../domain/names";
import { usePrefs } from "../../domain/store";
import { Disclosure, TONE_TEXT } from "../../ui";
import { compareTanks, worthComparing } from "./compare";
import type { Entry } from "./history";
import { proposedTank, withLabel } from "./proposals";

/** On paper nobody can open what is folded away. */
export const PRINTED =
  "print:[&::details-content]:h-auto print:[&::details-content]:opacity-100 print:[&::details-content]:[content-visibility:visible]";

interface NumbersProps {
  entry: Entry;
  answer: Answer;
  kb: Kb;
}

/** The tank in figures before and after what the answer is about, then the facts behind it. */
export function Numbers({ entry, answer, kb }: NumbersProps) {
  const prefs = usePrefs();
  const { rows, heading } = useMemo(() => {
    const after = proposedTank(entry.tank, answer);
    const changed = after ? compareTanks(entry.tank, after, kb, prefs) : [];
    return {
      rows: worthComparing(changed, answer.verdict) ? changed : [],
      heading: after && withLabel(entry.tank, after, kb),
    };
  }, [entry.tank, answer, kb, prefs]);
  const about = answer.preview && kb.speciesById.get(answer.preview.speciesId);

  return (
    <>
      {rows.length > 0 && (
        <Disclosure look="heading" summary={copy.answer.numbers} className={PRINTED}>
          <table className="w-full max-w-[40rem] table-fixed">
            <caption className="sr-only">{copy.answer.numbers}</caption>
            <thead>
              <tr className="text-left align-bottom">
                <td className="w-[38%]" />
                <th scope="col" className="w-[24%] py-1.5 pr-4 font-normal text-silt">
                  {copy.numbers.before}
                </th>
                <th scope="col" className="py-1.5 font-normal text-silt">
                  {heading ?? copy.numbers.after}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="align-baseline">
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-silt">
                    {row.label}
                  </th>
                  <td className="py-1.5 pr-4">{row.before}</td>
                  <td className="py-1.5 font-semibold">
                    {row.tone && (
                      <OctagonX
                        className={clsx("mr-1 inline size-4 align-[-3px]", TONE_TEXT[row.tone])}
                        aria-hidden
                      />
                    )}
                    {row.after}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Disclosure>
      )}
      {answer.facts.length > 0 && (
        <Disclosure
          look="heading"
          summary={about ? copy.answer.about(pluralName(about.name)) : copy.answer.facts}
          className={PRINTED}
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-2">
            {answer.facts.map((fact) => (
              <div key={fact.label}>
                <dt className="text-sm text-silt">{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        </Disclosure>
      )}
    </>
  );
}

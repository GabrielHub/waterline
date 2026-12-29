import { useMemo } from "react";
import { library } from "../../../copy/library";
import { useKb } from "../../../data";
import type { GlossaryTerm, Kb } from "../../../data";
import { TextLink } from "../../../ui";
import { askUrl } from "../../../ui/asking";
import { libraryPath } from "../lib/paths";
import { guidesUsing } from "../lib/terms";
import { DetailFrame } from "../parts/DetailFrame";
import { DetailFoot } from "../parts/Foot";
import { Section } from "../parts/Section";

const copy = library.term;
const GUIDES = ["articles-texts"] as const;

export function GlossaryPage({ kb, term }: { kb: Kb; term: GlossaryTerm }) {
  const related = term.related.flatMap((id) => kb.glossaryById.get(id) ?? []);
  // The guides are read through for the word, so they come after the page.
  const reading = useKb(GUIDES);
  const guides = useMemo(() => (reading ? guidesUsing(reading, term, 4) : []), [reading, term]);
  return (
    <DetailFrame
      kind="glossary"
      title={term.term}
      after={<DetailFoot guides={guides} guidesTitle={copy.guides} />}
    >
      <div className="pt-24 max-md:pt-20">
        <p className="title max-w-[30em] text-2xl font-normal max-md:text-xl">{term.definition}</p>
        <p className="mt-6">
          <TextLink to={askUrl(copy.question(term.term))}>{copy.ask}</TextLink>
        </p>
        {related.length > 0 && (
          <Section title={copy.related} className="mt-20 max-md:mt-14">
            <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((other) => (
                <div key={other.id}>
                  <dt className="title text-lg">
                    <TextLink to={libraryPath("glossary", other.id)}>{other.term}</TextLink>
                  </dt>
                  <dd className="mt-1.5 text-silt">{other.definition}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}
      </div>
    </DetailFrame>
  );
}

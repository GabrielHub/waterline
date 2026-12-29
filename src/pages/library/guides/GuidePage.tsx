import { useEffect, useMemo } from "react";
import { library } from "../../../copy/library";
import type { Article, Kb } from "../../../data";
import { PageBar, SectionLinks, TextLink, useCurrentSection, useMedia } from "../../../ui";
import { askUrl } from "../../../ui/asking";
import { libraryPath } from "../lib/paths";
import { termsIn } from "../lib/terms";
import { DetailFrame } from "../parts/DetailFrame";
import { DetailFoot } from "../parts/Foot";
import { Prose } from "../parts/Prose";
import { Chapter } from "../parts/Section";

const copy = library.guide;
const WORDS = 10;

const anchor = (heading: string): string =>
  heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function GuidePage({ kb, guide }: { kb: Kb; guide: Article }) {
  const text = guide.sections.map((s) => s.body).join("\n\n");
  const words = useMemo(() => termsIn(text, kb.glossary, WORDS), [text, kb]);
  const related = guide.related.flatMap((id) => kb.articlesById.get(id) ?? []);

  return (
    <DetailFrame
      kind="articles"
      title={guide.title}
      subtitle={
        <p className="text-silt">
          {copy.byline(copy.categories[guide.category], copy.minutes(guide.minutes))}
        </p>
      }
      doubt={guide.confidence === "low" ? copy.lowConfidence : null}
      answer={<p className="title max-w-[34em] text-xl max-md:text-lg">{guide.summary}</p>}
      after={
        <DetailFoot
          guides={related}
          guidesTitle={copy.related}
          sources={guide.sources}
          confidence={guide.confidence}
        >
          <Chapter title={copy.questions} note={copy.questionsNote}>
            <ul className="space-y-4">
              {guide.questions.map((question) => (
                <li key={question}>
                  <TextLink to={askUrl(question)} className="text-lg">
                    {question}
                  </TextLink>
                </li>
              ))}
            </ul>
          </Chapter>
          {words.length > 0 && (
            <Chapter title={copy.words}>
              <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2">
                {words.map((term) => (
                  <div key={term.id}>
                    <dt className="title text-lg">
                      <TextLink to={libraryPath("glossary", term.id)}>{term.term}</TextLink>
                    </dt>
                    <dd className="mt-1.5 text-silt">{term.definition}</dd>
                  </div>
                ))}
              </dl>
            </Chapter>
          )}
        </DetailFoot>
      }
    >
      <div className="grid gap-x-16 gap-y-12 pt-24 max-md:pt-18 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,68ch)_minmax(0,1fr)]">
        <Contents guide={guide} />
        <section
          aria-labelledby="key-facts"
          className="lg:col-start-2 xl:col-start-3 xl:row-span-2 xl:row-start-1"
        >
          <h2 id="key-facts" className="text-xl">
            {copy.keyFacts}
          </h2>
          <dl className="mt-4 grid gap-x-12 gap-y-5 sm:grid-cols-2 xl:grid-cols-1">
            {guide.keyFacts.map((fact) => (
              <div key={fact.label}>
                <dt className="text-sm text-ink">{fact.label}</dt>
                <dd className="title mt-0.5 text-lg text-balance">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="space-y-16 max-md:space-y-12 lg:col-start-2 xl:row-start-1">
          {guide.sections.map((s) => (
            <section key={s.heading} id={anchor(s.heading)}>
              <h2 className="max-w-[24em] text-2xl text-balance max-md:text-xl">{s.heading}</h2>
              <Prose text={s.body} className="mt-4" />
            </section>
          ))}
        </div>
      </div>
    </DetailFrame>
  );
}

/** What the guide covers and which part is being read: beside the text, or in the bar of the page on small screens. */
function Contents({ guide }: { guide: Article }) {
  const links = useMemo(
    () => guide.sections.map(({ heading }) => ({ id: anchor(heading), label: heading })),
    [guide],
  );
  const ids = useMemo(() => links.map((link) => link.id), [links]);
  const [here, aim] = useCurrentSection(ids);
  const narrow = useMedia("(width < 64rem)");
  // An address with a part in it was opened before the library had loaded, so there was nothing to scroll to yet.
  useEffect(() => {
    const part = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (part && window.scrollY === 0) part.scrollIntoView();
  }, []);
  const contents = (
    <SectionLinks
      label={copy.contents}
      links={links}
      here={here}
      onAim={aim}
      column={!narrow}
      // Headings of a guide are whole sentences at times.
      className={
        narrow
          ? undefined
          : "sticky top-[calc(var(--bar-top)+2rem)] row-span-2 self-start [&_a]:leading-snug [&_a]:whitespace-normal [&_ul]:w-auto"
      }
    />
  );
  return narrow ? <PageBar>{contents}</PageBar> : contents;
}

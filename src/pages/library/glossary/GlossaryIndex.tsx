import clsx from "clsx";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Link, useLocation } from "react-router";
import { library } from "../../../copy/library";
import type { GlossaryTerm, Kb } from "../../../data";
import { ButtonLink, TextLink, useIsPhone } from "../../../ui";
import { byLetter, letterId } from "../lib/letters";
import { useFilterParams } from "../lib/params";
import { libraryPath } from "../lib/paths";
import { TERM_PLATES } from "../lib/plates";
import { splitName } from "../lib/title";
import { useRecords } from "../lib/useRecords";
import { IndexFrame } from "../parts/IndexFrame";
import { Plate } from "../parts/Plate";
import { Letters } from "./Letters";

const copy = library.term;

export function GlossaryIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const query = params.get("q")?.trim() ?? "";
  const items = useRecords(kb, "glossary", query);
  const letters = useMemo(() => byLetter(items), [items]);
  const names = useMemo(() => [...letters.keys()], [letters]);
  const phone = useIsPhone();
  const { hash } = useLocation();
  /** All of them are seventy screens of a phone. It shows the letter in the address, and else the first. */
  const only =
    phone && !query ? (names.find((letter) => `#${letterId(letter)}` === hash) ?? names[0]) : null;
  const heading = useRef<HTMLHeadingElement>(null);
  const seen = useRef(only);
  useLayoutEffect(() => {
    if (seen.current === only) return;
    seen.current = only;
    heading.current?.scrollIntoView({ block: "nearest" });
    // The link at the foot has gone with its letter.
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [only]);
  // An address with a letter in it was opened before the library had loaded, so there was nothing to scroll to yet.
  useEffect(() => {
    const section = document.getElementById(window.location.hash.slice(1));
    if (section && window.scrollY === 0) section.scrollIntoView();
  }, []);

  return (
    <IndexFrame
      kb={kb}
      kind="glossary"
      count={items.length}
      query={query}
      searchPlaceholder={copy.placeholder}
      onChange={change}
      clear={{ q: null }}
      jump={!query && <Letters letters={names} only={only} />}
      table={() => ({
        heads: [copy.table.term, copy.table.meaning],
        rows: items.map((t) => [t.term, t.definition]),
      })}
    >
      {query ? (
        <Terms kb={kb} terms={items} />
      ) : (
        [...letters].map(([letter, terms], i) =>
          only && letter !== only ? null : (
            <section
              key={letter}
              id={letterId(letter)}
              aria-label={library.home.letter(letter)}
              className={clsx(
                "gap-x-16 not-first:mt-20 max-md:not-first:mt-14 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]",
                only && "wl-arrive",
              )}
            >
              <div className="max-lg:mb-6">
                <div className="lg:sticky lg:top-[calc(var(--bar-top)+var(--cover-top)+2rem)] max-lg:flex max-lg:items-end max-lg:justify-between">
                  <h2
                    ref={only ? heading : undefined}
                    tabIndex={only ? -1 : undefined}
                    className="text-4xl leading-none"
                  >
                    {letter}
                  </h2>
                  <Shown terms={terms} />
                </div>
              </div>
              <Terms kb={kb} terms={terms} />
              {only && i + 1 < names.length && (
                <ButtonLink
                  to={{ hash: letterId(names[i + 1]) }}
                  replace
                  preventScrollReset
                  className="mt-10"
                >
                  {copy.nextLetter(names[i + 1])}
                </ButtonLink>
              )}
            </section>
          ),
        )
      )}
    </IndexFrame>
  );
}

/** The first letter of an alphabet book: something that begins with it, where there is a picture of one. */
function Shown({ terms }: { terms: readonly GlossaryTerm[] }) {
  const term = terms.find(({ id }) => id in TERM_PLATES);
  return (
    term && (
      <Link
        to={libraryPath("glossary", term.id)}
        className="group block w-fit rounded-sm outline-offset-6 lg:mt-7"
      >
        <Plate file={TERM_PLATES[term.id]} />
        <span className="mt-2 block text-sm decoration-rim underline-offset-4 group-hover:underline max-lg:text-right">
          {splitName(term.term).title}
        </span>
      </Link>
    )
  );
}

function Terms({ kb, terms }: { kb: Kb; terms: readonly GlossaryTerm[] }) {
  return (
    <dl className="grid gap-x-16 gap-y-8 xl:grid-cols-2">
      {terms.map((term) => (
        <div key={term.id} className="max-w-[62ch]">
          <dt>
            <Link
              to={libraryPath("glossary", term.id)}
              className="title text-lg decoration-rim decoration-1 underline-offset-4 hover:underline"
            >
              {term.term}
            </Link>
          </dt>
          <dd className="mt-1">
            {term.definition}
            <RelatedTerms kb={kb} term={term} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function RelatedTerms({ kb, term }: { kb: Kb; term: GlossaryTerm }) {
  const related = term.related.flatMap((id) => kb.glossaryById.get(id) ?? []);
  if (!related.length) return null;
  return (
    // A finger apart from line to line, because the links wrap. Phones have them on the page of the term.
    <span className="mt-1 block text-silt max-md:hidden pointer-coarse:leading-11">
      {copy.see}{" "}
      {related.map((other, i) => (
        <Fragment key={other.id}>
          {i > 0 && ", "}
          <TextLink to={libraryPath("glossary", other.id)}>{other.term}</TextLink>
        </Fragment>
      ))}
    </span>
  );
}

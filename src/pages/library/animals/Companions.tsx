import clsx from "clsx";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { library } from "../../../copy/library";
import type { Kb, Species } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import type { TankDesign } from "../../../domain/types";
import { fmtLength } from "../../../domain/units";
import { SpeciesFigure } from "../../../ui";
import { findCompany } from "../lib/companions";
import type { Company } from "../lib/companions";
import { libraryPath } from "../lib/paths";
import { displayName, pictureShare } from "../lib/text";
import { Borrowed } from "../parts/Borrowed";
import { Section } from "../parts/Section";

const copy = library.animal;

/** Null while the library is being compared. */
function useCompany(species: Species, design: TankDesign, kb: Kb): Company | null {
  const [found, setFound] = useState<{ for: TankDesign; company: Company } | null>(null);
  useEffect(() => {
    const work = new AbortController();
    void findCompany(species, design, kb, work.signal).then((company) => {
      if (company) setFound({ for: design, company });
    });
    return () => work.abort();
  }, [species, design, kb]);
  // Results for the tank as it was a moment ago are still better than an empty space.
  return found?.company ?? null;
}

/** Animals from the whole library that pass every compatibility rule with this one. */
export function Companions({ kb, species }: { kb: Kb; species: Species }) {
  const design = useDesign();
  const prefs = usePrefs();
  const company = useCompany(species, design, kb);
  const note = !company
    ? copy.companionsBusy
    : company.total
      ? copy.companionsNote(company.total, kb.species.length - 1)
      : copy.companionsNone(species.flags.includes("species-only"), species.minGroup);

  return (
    <Section title={copy.companions} note={note}>
      {(!company || company.picks.length > 0) && (
        <ul
          className={clsx(
            "grid grid-cols-2 gap-x-6 gap-y-10 sm:gap-x-12 lg:grid-cols-4",
            // Room for the pictures while they are being chosen, so that the page below does not jump.
            !company && "min-h-104 max-lg:min-h-160",
          )}
        >
          {company?.picks.map((other) => (
            <li key={other.id}>
              <Link
                to={libraryPath("species", other.id)}
                className="group give block origin-bottom-left outline-offset-6"
              >
                <span className="flex h-32 items-end pb-3 max-md:h-24">
                  <span style={{ width: `${pictureShare(other.sizeCm) * 100}%` }}>
                    <SpeciesFigure
                      species={other}
                      decorative
                      className="max-h-28 w-full object-left-bottom max-md:max-h-20"
                    />
                  </span>
                </span>
                <span className="title block text-lg text-balance decoration-rim underline-offset-4 group-hover:underline max-md:text-base">
                  {displayName(other.name)}
                </span>
                <span className="mt-0.5 block text-sm text-silt">
                  {copy.companionLine(
                    fmtLength(other.sizeCm, prefs),
                    library.values.levelNow[other.levels[0]],
                  )}
                </span>
                <Borrowed subject={other} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

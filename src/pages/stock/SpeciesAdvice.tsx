import { stockCopy } from "../../copy/stock";
import type { Species } from "../../data";
import { listNames } from "../../domain/names";
import type { Preferences } from "../../domain/types";
import { fmtLength, fmtRange, fmtVolume } from "../../domain/units";
import { KbGate, TextLink } from "../../ui";

const copy = stockCopy.species;
const TEXTS = ["species-texts"] as const;

type Fact =
  | "adultSize"
  | "groupSize"
  | "lives"
  | "temperature"
  | "ph"
  | "gh"
  | "tank"
  | "lifespan"
  | "care"
  | "company";

/** What to know before buying: needs in numbers, then care and company in a few sentences. */
export function SpeciesAdvice({ species, prefs }: { species: Species; prefs: Preferences }) {
  const facts: [Fact, string][] = [
    ["adultSize", fmtLength(species.sizeCm, prefs)],
    ["groupSize", String(species.minGroup)],
    ["lives", listNames(species.levels.map((l) => copy.levels[l]))],
    ["temperature", fmtRange("temp", species.tempC, prefs)],
    ["ph", fmtRange("ph", species.ph, prefs).replace(/^pH /, "")],
    ["gh", fmtRange("gh", species.gh, prefs)],
    ["tank", `${fmtVolume(species.minTankL, prefs)}, ${fmtLength(species.minTankLengthCm, prefs)}`],
    ["lifespan", copy.years(...species.lifespanYears)],
  ];
  const texts = ({ care, compatibility }: Species): [Fact, string][] => [
    ["care", care],
    ["company", compatibility],
  ];
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-4 gap-y-2">
        {facts.map(([fact, value]) => (
          <div key={fact}>
            <dt className="text-xs text-silt">{copy[fact]}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <KbGate needs={TEXTS}>
        {(kb) => (
          <dl className="max-w-[68ch] space-y-3">
            {texts(kb.speciesById.get(species.id) ?? species)
              .filter(([, value]) => value)
              .map(([fact, value]) => (
                <div key={fact}>
                  <dt className="text-xs text-silt">{copy[fact]}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>
        )}
      </KbGate>
      <TextLink to={`/library/species/${species.id}`} className="inline-block max-md:py-2.5">
        {copy.readMore}
      </TextLink>
    </div>
  );
}

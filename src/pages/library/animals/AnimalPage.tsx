import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import type { Kb, Species } from "../../../data";
import { listNames, sentence } from "../../../domain/names";
import { litresEach } from "../../../domain/stocking";
import { usePrefs } from "../../../domain/store";
import { fmtLength, fmtVolume } from "../../../domain/units";
import { SpeciesFigure } from "../../../ui";
import { guidesForSpecies, useGuides } from "../lib/guides";
import { libraryPath } from "../lib/paths";
import { usePicturedVarieties, usePictureNote } from "../lib/pictures";
import { displayName, moneyRange, varietyName } from "../lib/text";
import { AnswerDetail } from "../parts/Answer";
import { DetailFrame } from "../parts/DetailFrame";
import { Fact, Facts } from "../parts/Facts";
import { DetailFoot } from "../parts/Foot";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";
import { WaterRanges } from "../parts/WaterRanges";
import { AnimalAnswer, AnimalDetail, AnimalInTank } from "./AnimalInTank";
import { AnimalStage } from "./AnimalStage";
import { Breeding } from "./Breeding";
import { CareText } from "./CareText";
import { Companions } from "./Companions";
import { useAnimalInTank } from "./useAnimalInTank";

const copy = library.animal;
const { values } = library;

/** Traits that decide whether to buy one at all. They stand above the picture and not in the list of traits. */
const DECISIVE = [
  { flag: "not-recommended", kind: "unsuitable", text: copy.unsuitable },
  { flag: "invasive-regulated", kind: "law", text: copy.law },
] as const;
const isDecisive = (flag: Species["flags"][number]): boolean =>
  DECISIVE.some((d) => d.flag === flag);

/** Sand that suits most burrowing animals. The care advice of the others names its own depth. */
const BURROW_CM = 5;

const wasteOf = (s: Species): keyof typeof values.waste =>
  s.wasteFactor < 0.85 ? "low" : s.wasteFactor > 1.2 ? "high" : "typical";

/** From here on an animal is several times as long as the young ones that shops sell. */
const LARGE_CM = 15;

/** Where it is sold, and how large it gets where the fish in the shop does not show that. */
const soldLine = ({ soldAt, kind, sizeCm }: Species, size: string): string =>
  [
    soldAt && living.animal.soldAt[soldAt],
    (kind === "fish" || kind === "turtle") && sizeCm >= LARGE_CM && living.animal.grows(size),
  ]
    .filter(Boolean)
    .join(" ");

/** Shells are measured across, turtles along the shell, everything else from nose to tail. */
const measureOf = ({ kind }: Species): string =>
  kind === "turtle"
    ? copy.adultShell
    : kind === "crab" || kind === "snail" || kind === "clam"
      ? copy.adultWide
      : copy.adult;

export function AnimalPage({ kb, species: s }: { kb: Kb; species: Species }) {
  const prefs = usePrefs();
  const check = useAnimalInTank(kb, s);
  const guides = useGuides(guidesForSpecies, s);
  const note = usePictureNote(s);
  const traits = s.flags.filter((flag) => !isDecisive(flag));
  const tank = fmtVolume(s.minTankL, prefs);
  const decisive = DECISIVE.filter(({ flag }) => s.flags.includes(flag));

  return (
    <DetailFrame
      kind="species"
      title={displayName(s.name)}
      subtitle={<p className="text-silt italic">{s.scientific}</p>}
      notices={decisive}
      doubt={s.confidence === "low" ? copy.lowConfidence : null}
      answer={<AnimalAnswer species={s} check={check} />}
      after={
        <DetailFoot
          guides={guides}
          more={{
            to: `${libraryPath("species")}?group=${s.group}`,
            label: copy.more(library.animals.groups[s.group]),
          }}
          sources={s.sources}
          confidence={s.confidence}
        />
      }
    >
      <AnimalStage species={s} kept={check.kept} note={note}>
        <AnswerDetail>
          <AnimalDetail check={check} />
        </AnswerDetail>
        <p className="title text-xl text-balance">{copy.needs(s.minGroup, tank)}</p>
        <p className={`mt-4 ${READING}`}>
          <CareText species={s} />
        </p>
        {s.soldAt && <p className="mt-4">{soldLine(s, fmtLength(s.sizeCm, prefs))}</p>}
        {s.aliases.length > 0 && (
          <p className="mt-4 text-sm">{copy.alsoSold(s.aliases.join(", "))}</p>
        )}
      </AnimalStage>

      <div className="mt-20 space-y-24 max-md:mt-14 max-md:space-y-16">
        <AnimalInTank kb={kb} species={s} check={check} />

        <Chapter title={copy.care} note={s.groupNote}>
          <Facts>
            <Fact label={copy.group} large>
              {copy.groupValue(s.minGroup)}
            </Fact>
            <Fact
              label={copy.tank}
              note={copy.tankLength(fmtLength(s.minTankLengthCm, prefs))}
              large
            >
              {tank}
            </Fact>
            <Fact label={measureOf(s)} large>
              {fmtLength(s.sizeCm, prefs)}
            </Fact>
            <Fact label={copy.difficulty}>{values.difficulty[s.difficulty]}</Fact>
            <Fact label={copy.lifespan}>{copy.years(s.lifespanYears[0], s.lifespanYears[1])}</Fact>
            <Fact label={copy.price} note={copy.priceNote}>
              {moneyRange(s.priceUsd)}
            </Fact>
            <Fact label={copy.share} note={copy.shareNote}>
              {copy.shareValue(fmtVolume(litresEach(s, "bioload"), prefs))}
            </Fact>
            <Fact label={copy.origin}>{s.origin}</Fact>
          </Facts>
        </Chapter>

        <Companions kb={kb} species={s} />

        <Chapter title={copy.behaviour} note={s.compatibility}>
          <Facts>
            <Fact label={copy.temperament}>{values.temperament[s.temperament]}</Fact>
            <Fact label={copy.level}>
              {sentence(listNames(s.levels.map((l) => values.levelNow[l])))}
            </Fact>
            <Fact label={copy.activity}>{values.activity[s.activity - 1]}</Fact>
            <Fact label={copy.flow}>{values.flow[s.flow]}</Fact>
            <Fact label={copy.plants}>{values.plantSafe[s.plantSafe]}</Fact>
            <Fact label={copy.shrimp}>{values.shrimpSafe[s.shrimpSafe]}</Fact>
          </Facts>
        </Chapter>

        <Chapter title={copy.water}>
          <WaterRanges needs={s} />
        </Chapter>

        {traits.length > 0 && (
          <Chapter title={copy.traits}>
            <dl className="grid gap-x-12 gap-y-7 sm:grid-cols-2">
              {traits.map((flag) => {
                const { label, detail } = values.flags[flag];
                return (
                  <div key={flag}>
                    <dt className="title text-lg">{label}</dt>
                    <dd className="mt-1 text-silt">
                      {typeof detail === "string" ? detail : detail(fmtLength(BURROW_CM, prefs))}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </Chapter>
        )}

        <Chapter title={copy.food}>
          <Facts>
            <Fact label={copy.diet}>{values.diet[s.diet]}</Fact>
            <Fact label={copy.waste}>{values.waste[wasteOf(s)]}</Fact>
            <Fact label={copy.foods} wide>
              {sentence(s.foods.join(", "))}
            </Fact>
          </Facts>
        </Chapter>

        <Breeding species={s} />

        {s.varieties.length > 0 && <Varieties species={s} />}
      </div>
    </DetailFrame>
  );
}

function Varieties({ species: s }: { species: Species }) {
  const pictured = usePicturedVarieties(s);
  return (
    <Chapter title={copy.varieties} note={copy.varietiesNote}>
      {pictured.length > 0 && (
        <ul className="mb-10 grid grid-cols-2 items-end gap-x-8 gap-y-8 sm:grid-cols-3">
          {pictured.map((variety) => (
            <li key={variety}>
              <SpeciesFigure species={s} variety={variety} decorative className="mb-3 w-full" />
              <span className="title text-lg">{varietyName(variety, s.name)}</span>
            </li>
          ))}
        </ul>
      )}
      <ul className="columns-2 gap-x-8 leading-7 sm:columns-3">
        {s.varieties.map((variety) => (
          <li key={variety} className="break-inside-avoid pl-4 -indent-4">
            {varietyName(variety, s.name)}
          </li>
        ))}
      </ul>
    </Chapter>
  );
}

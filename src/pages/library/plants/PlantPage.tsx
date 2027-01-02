import { library } from "../../../copy/library";
import type { Kb, Plant } from "../../../data";
import { sentence } from "../../../domain/names";
import { usePrefs } from "../../../domain/store";
import { fmtRange } from "../../../domain/units";
import { useMedia } from "../../../ui";
import { guidesForPlant, useGuides } from "../lib/guides";
import { libraryPath } from "../lib/paths";
import { displayName, moneyRange } from "../lib/text";
import { AnswerDetail } from "../parts/Answer";
import { DetailFrame } from "../parts/DetailFrame";
import { Fact, Facts } from "../parts/Facts";
import { DetailFoot } from "../parts/Foot";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";
import { usePlantNote } from "../lib/pictures";
import { WaterRanges } from "../parts/WaterRanges";
import { isHousePlant } from "./house";
import { HousePlantPage } from "./HousePlant";
import { PlantAnswer, PlantDetail, PlantInTank } from "./PlantInTank";
import { PlantStage, ROOMY } from "./PlantStage";
import { usePlantInTank } from "./usePlantInTank";

const copy = library.plant;
const { values } = library;

export const PlantPage = ({ kb, plant }: { kb: Kb; plant: Plant }) =>
  isHousePlant(plant) ? (
    <HousePlantPage kb={kb} plant={plant} />
  ) : (
    <WaterPlantPage kb={kb} plant={plant} />
  );

function WaterPlantPage({ kb, plant: p }: { kb: Kb; plant: Plant }) {
  const prefs = usePrefs();
  const check = usePlantInTank(kb, p);
  const beside = useMedia("(width >= 1024px)");
  const roomy = useMedia(ROOMY);
  const note = usePlantNote(p);
  const guides = useGuides(guidesForPlant, p);

  const care = (
    <>
      <AnswerDetail>
        <PlantDetail plant={p} check={check} />
      </AnswerDetail>
      <p className="title text-xl">
        <span className="block">{copy.needsLight[p.light]}</span>
        <span className="block">{copy.needsCo2[p.co2]}</span>
      </p>
      <p className={`mt-4 ${READING}`}>{p.care}</p>
      {p.aliases.length > 0 && (
        <p className="mt-4 text-sm">{copy.alsoSold(p.aliases.join(", "))}</p>
      )}
      {!roomy && note && <p className="mt-2 text-sm">{note}</p>}
    </>
  );

  return (
    <DetailFrame
      kind="plants"
      title={displayName(p.name)}
      subtitle={<p className="text-silt italic">{p.scientific}</p>}
      doubt={p.confidence === "low" ? copy.lowConfidence : null}
      answer={<PlantAnswer plant={p} check={check} />}
      className="pb-0!"
      after={
        <DetailFoot
          guides={guides}
          more={{
            to: `${libraryPath("plants")}?form=${p.form}`,
            label: library.animal.more(library.plantsIndex.now.form[p.form]),
          }}
          sources={p.sources}
          confidence={p.confidence}
        >
          {!beside && <div>{care}</div>}
          <Chapter title={copy.growing}>
            <Facts>
              <Fact
                label={copy.light}
                note={copy.par(library.span(String(p.par[0]), String(p.par[1])))}
                large
              >
                {values.light[p.light]}
              </Fact>
              <Fact label={copy.co2} large>
                {values.co2[p.co2]}
              </Fact>
              <Fact label={copy.growth} large>
                {values.growth[p.growth]}
              </Fact>
              <Fact label={copy.difficulty}>{values.difficulty[p.difficulty]}</Fact>
              <Fact label={copy.feeding}>{values.feeding[p.feeding]}</Fact>
              <Fact label={copy.soil}>{p.richSubstrate ? copy.soilRich : copy.soilAny}</Fact>
              <Fact label={copy.nitrate}>{values.uptake[p.nutrientUptake - 1]}</Fact>
              <Fact label={copy.fish}>{p.toughAgainstFish ? copy.fishTough : copy.fishSoft}</Fact>
            </Facts>
          </Chapter>

          <PlantInTank plant={p} check={check} />

          <Chapter title={copy.water}>
            <WaterRanges needs={p} />
          </Chapter>

          <Chapter title={copy.shape}>
            <Facts>
              <Fact label={copy.form}>{values.form[p.form]}</Fact>
              <Fact label={copy.place}>
                {sentence(
                  p.placement.map((place) => values.placement[place].toLowerCase()).join(", "),
                )}
              </Fact>
              <Fact label={copy.height}>{fmtRange("length", p.heightCm, prefs)}</Fact>
              <Fact label={copy.width}>{fmtRange("length", p.widthCm, prefs)}</Fact>
              <Fact label={copy.colour}>{values.colour[p.colour]}</Fact>
              <Fact label={copy.price} note={copy.priceNote}>
                {moneyRange(p.priceUsd)}
              </Fact>
            </Facts>
          </Chapter>

          <Chapter title={copy.problems}>
            <p className={READING}>{p.problems}</p>
          </Chapter>
          <Chapter title={copy.propagation}>
            <p className={READING}>{p.propagation}</p>
          </Chapter>
        </DetailFoot>
      }
    >
      <PlantStage plant={p} planted={check.planted}>
        {care}
      </PlantStage>
    </DetailFrame>
  );
}

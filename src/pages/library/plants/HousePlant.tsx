import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import type { Kb } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtRange } from "../../../domain/units";
import { markOf, TextLink, useWidth } from "../../../ui";
import { plantedCount } from "../lib/fit";
import { useFits } from "../lib/fitQueue";
import { useGuides } from "../lib/guides";
import { libraryPath } from "../lib/paths";
import { countOf, displayName, moneyRange } from "../lib/text";
import { Answer, AnswerDetail } from "../parts/Answer";
import { DetailFrame } from "../parts/DetailFrame";
import { Fact, Facts } from "../parts/Facts";
import { DetailFoot } from "../parts/Foot";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";
import { WaterRanges } from "../parts/WaterRanges";
import { housePlantGuide } from "./house";
import type { HousePlant } from "./house";
import { PlantCell } from "./PlantCell";
import { usePlantBox } from "./usePlantBox";

const copy = library.plant;
const say = living.housePlant;
const { values } = library;

/** Why not, and where to take out the ones that a plan from elsewhere brought along. */
function Detail({ plant }: { plant: HousePlant }) {
  const planted = plantedCount(useDesign(), plant.id);
  return (
    <>
      {say.detail[plant.underwater]}
      {planted > 0 && (
        <>
          {" "}
          {say.planted(countOf(plant, planted))} <TextLink to="/stock">{say.openStock}</TextLink>
        </>
      )}
    </>
  );
}

/** Room between two look-alikes on a wide screen, and the least that the words under one need, px. */
const GAP = 40;
const LEAST = 190;

/** Water plants with much the same look, as they stand in the list of plants. */
function Instead({ kb, plant }: { kb: Kb; plant: HousePlant }) {
  const design = useDesign();
  const prefs = usePrefs();
  const [list, room] = useWidth<HTMLUListElement>();
  const { sizeOf, liftOf, ready } = usePlantBox();
  const ids = plant.instead ?? [];
  const fits = useFits("plants", kb, design, ids);
  const plants = ids.flatMap((id) => kb.plantsById.get(id) ?? []);
  if (!plants.length) return null;
  const phone = room < 700;
  const sizes = plants.map((other) => sizeOf(other, room));
  const wide = sizes.reduce((sum, { width }) => sum + Math.max(width, LEAST), 0);
  /** Beside each other on wide screens, and two in a row on a phone. */
  const scale = phone ? 1 : Math.min(1, (room - GAP * (plants.length - 1)) / wide);
  const tallest = Math.max(...sizes.map(({ height }) => height)) * scale;
  return (
    <section aria-labelledby="instead">
      <h2 id="instead" className="title text-xl text-balance">
        {say.instead}
      </h2>
      <p className="mt-1 text-silt">{say.insteadNote}</p>
      <ul
        ref={list}
        className="mt-6 flex min-h-80 flex-wrap items-start gap-y-10"
        style={{ columnGap: phone ? 16 : GAP }}
      >
        {ready &&
          room > 0 &&
          plants.map((other, i) => {
            const size = { width: sizes[i].width * scale, height: sizes[i].height * scale };
            return (
              <li
                key={other.id}
                style={{
                  width: phone ? (room - 16) / 2 : Math.max(size.width, LEAST * scale),
                  // All of them stand on one line.
                  paddingTop: phone ? 0 : tallest - size.height,
                }}
              >
                <PlantCell
                  plant={other}
                  size={size}
                  lift={liftOf(other, size.width)}
                  fit={fits.get(other.id)}
                  prefs={prefs}
                  scientific={false}
                />
              </li>
            );
          })}
      </ul>
    </section>
  );
}

/** The page of a house plant: that it drowns, what to buy in its place, and how it lives out of the water. */
export function HousePlantPage({ kb, plant: p }: { kb: Kb; plant: HousePlant }) {
  const prefs = usePrefs();
  const guides = useGuides(housePlantGuide, p);
  const roots = p.underwater === "roots-only";
  return (
    <DetailFrame
      kind="plants"
      title={displayName(p.name)}
      subtitle={<p className="text-silt italic">{p.scientific}</p>}
      doubt={p.confidence === "low" ? copy.lowConfidence : null}
      answer={
        <Answer
          mark={markOf(roots ? "maybe" : "no")}
          headline={say.answer[p.underwater]}
          detail={<Detail plant={p} />}
        />
      }
      after={
        <DetailFoot
          guides={guides}
          more={{ to: `${libraryPath("plants")}?house=yes`, label: say.more }}
          sources={p.sources}
          confidence={p.confidence}
        >
          <Chapter title={say.underwater}>
            <p className={READING}>{p.problems}</p>
          </Chapter>
          <Chapter title={say.growing}>
            <Facts>
              <Fact label={copy.light}>{values.light[p.light]}</Fact>
              <Fact label={copy.growth}>{values.growth[p.growth]}</Fact>
              <Fact label={copy.difficulty}>{values.difficulty[p.difficulty]}</Fact>
              <Fact label={copy.height}>{fmtRange("length", p.heightCm, prefs)}</Fact>
              <Fact label={copy.width}>{fmtRange("length", p.widthCm, prefs)}</Fact>
              <Fact label={copy.colour}>{values.colour[p.colour]}</Fact>
              {roots && <Fact label={copy.nitrate}>{values.uptake[p.nutrientUptake - 1]}</Fact>}
              <Fact label={copy.price} note={copy.priceNote}>
                {moneyRange(p.priceUsd)}
              </Fact>
            </Facts>
          </Chapter>
          {roots && (
            <Chapter title={say.rootsWater}>
              <WaterRanges needs={p} />
            </Chapter>
          )}
          <Chapter title={copy.propagation}>
            <p className={READING}>{p.propagation}</p>
          </Chapter>
        </DetailFoot>
      }
    >
      <div className="grid gap-x-16 gap-y-14 pt-24 max-md:pt-16 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div>
          <AnswerDetail>
            <Detail plant={p} />
          </AnswerDetail>
          <p className={READING}>{p.care}</p>
          {p.aliases.length > 0 && (
            <p className="mt-4 text-sm">{copy.alsoSold(p.aliases.join(", "))}</p>
          )}
        </div>
        <Instead kb={kb} plant={p} />
      </div>
    </DetailFrame>
  );
}

import { library } from "../../../copy/library";
import type { Plant } from "../../../data";
import { plantAsset } from "../../../domain/layout";
import { useApp, useDesign } from "../../../domain/store";
import { Button, markOf, Stepper, TextLink } from "../../../ui";
import { askUrl } from "../../../ui/asking";
import { decorateUrl } from "../../tank/address";
import { countOf, someOf } from "../lib/text";
import { AddButton, Answer } from "../parts/Answer";
import { Findings, WhichTank } from "../parts/InYourTank";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";
import type { PlantCheck } from "./usePlantInTank";

const copy = library.yours;

interface PlantInTankProps {
  plant: Plant;
  check: PlantCheck;
}

/** How many grow there already, or which tank it is about. */
export function PlantDetail({ plant, check: { planted } }: PlantInTankProps) {
  const design = useDesign();
  const model = plantAsset(plant).asset;
  if (planted === 0) return <WhichTank />;
  const inScene = design.scene.items.some((i) => i.kind === "plant" && i.asset === model);
  return (
    <>
      {copy.planted(countOf(plant, planted))}
      {!inScene && (
        <>
          {" "}
          <TextLink to={decorateUrl("plants")}>{copy.place}</TextLink>
        </>
      )}
    </>
  );
}

/** Whether the plant would grow in the tank, how many to add, and the button that adds them. */
export function PlantAnswer({ plant, check }: PlantInTankProps) {
  const { verdict, count, setCount, add } = check;
  const what = countOf(plant, count);
  const against = verdict === "no";
  const label = against ? copy.addAnyway(what) : copy.add(what);
  return (
    <Answer
      mark={markOf(verdict)}
      headline={check.headline}
      detail={<PlantDetail plant={plant} check={check} />}
      action={
        <Button
          size="sm"
          variant={against ? "secondary" : "primary"}
          onClick={add}
          aria-label={label}
        >
          {copy.addShort(count)}
        </Button>
      }
    >
      <Stepper what={plant.name} value={count} min={1} max={200} onChange={setCount} />
      <AddButton
        label={label}
        short={against ? copy.addAnywayShort(count) : copy.addShort(count)}
        against={against}
        onClick={add}
      />
    </Answer>
  );
}

/** Every reason behind the answer. */
export function PlantInTank({ plant, check }: PlantInTankProps) {
  const own = useApp((s) => s.hasOwnTank);
  return (
    <Chapter title={own ? copy.title : copy.titleSample} note={<WhichTank />}>
      {check.issues.length > 0 ? (
        <Findings issues={check.issues} className="" />
      ) : (
        <p className={READING}>{copy.plantClear}</p>
      )}
      <p className="mt-7 flex flex-wrap gap-x-6 gap-y-3">
        <TextLink to={askUrl(copy.askQuestion(someOf(plant, check.count)))}>{copy.ask}</TextLink>
        <TextLink to="/stock">{copy.openStock}</TextLink>
      </p>
    </Chapter>
  );
}

import clsx from "clsx";
import { Link } from "react-router";
import type { Answer } from "../../advisor";
import type { Kb } from "../../data";
import type { Material, Plant, Species } from "../../data/schema";
import { sentence } from "../../domain/names";
import { pictureOf, PlantFigure, SpeciesFigure } from "../../ui";
import { useAssetIndex } from "../../ui/figures/assetIndex";
import { pieceOf } from "../library/lib/materialPictures";
import { libraryPath, offeredCount } from "./proposals";

type Subject =
  | { kind: "species"; of: Species; count: number }
  | { kind: "plants"; of: Plant }
  | { kind: "materials"; of: Material };

/** More than this and none of them would be large. */
const MOST = 3;
/** From here on the animals are shown as the group they live in. */
const GROUP = 3;

/** What an answer is about, in its own order: what it suggests, or else what was asked for. */
function subjectsOf({ topic, preview, actions, sources }: Answer, kb: Kb): Subject[] {
  const suggests = topic.intent === "suggest" || topic.intent === "suggest-plants";
  const animals = new Map<string, number>();
  const plants = new Set<string>();
  for (const action of suggests ? actions : []) {
    if (action.type === "add-species") animals.set(action.speciesId, action.count);
    if (action.type === "add-plant") plants.add(action.plantId);
  }
  if (animals.size + plants.size === 0) {
    if (preview) animals.set(preview.speciesId, offeredCount(actions, preview));
    for (const { id, count } of topic.animals) if (!animals.has(id)) animals.set(id, count ?? 1);
    for (const { id } of topic.plants) plants.add(id);
  }
  const found: Subject[] = [
    ...[...animals].flatMap(([id, count]) => {
      const of = kb.speciesById.get(id);
      return of ? [{ kind: "species" as const, of, count }] : [];
    }),
    ...[...plants].flatMap((id) => {
      const of = kb.plantsById.get(id);
      return of ? [{ kind: "plants" as const, of }] : [];
    }),
    ...topic.materials.flatMap((id) => {
      const of = kb.materialsById.get(id);
      return of ? [{ kind: "materials" as const, of }] : [];
    }),
  ];
  // The topic also remembers what the question before was about. An answer that found nothing to say about that
  // names no source for it, and its picture would look like the answer.
  const vague = topic.intent === "general" || topic.intent === "medicine";
  return found.filter(({ of }) => !vague || sources.some(({ id }) => id === of.id)).slice(0, MOST);
}

/** Where the animals of a group swim, in percent of the picture. The one in front comes last. */
const PLACES = [
  { left: 21, top: 57, width: 14, roll: 3, far: 0.36 },
  { left: 86, top: 52, width: 14, roll: -4, far: 0.38 },
  { left: 65, top: 46, width: 15, roll: 3, far: 0.42 },
  { left: 37, top: 59, width: 18, roll: -2, far: 0.46 },
  { left: 35, top: 78, width: 22, roll: 4, far: 0.5 },
  { left: 5, top: 67, width: 28, roll: -4, far: 0.6 },
  { left: 75, top: 32, width: 25, roll: -3, far: 0.65 },
  { left: 62, top: -2, width: 29, roll: 5, far: 0.75 },
  { left: 57, top: 61, width: 37, roll: 2, far: 0.9 },
  { left: 0, top: 3, width: 63, roll: -1, far: 1 },
] as const;

function Group({ species, count }: { species: Species; count: number }) {
  return (
    <div className="relative aspect-[2.15]">
      {PLACES.slice(-count).map(({ left, top, width, roll, far }) => (
        <span
          key={left}
          className="absolute"
          // What is farther away takes on the colour of the water.
          style={{
            left: `${left}%`,
            top: `${top}%`,
            width: `${width}%`,
            rotate: `${roll}deg`,
            opacity: far,
          }}
        >
          <SpeciesFigure species={species} decorative className="w-full" />
        </span>
      ))}
    </div>
  );
}

function Piece({ material }: { material: Material }) {
  const piece = pieceOf(material, {
    hardscape: useAssetIndex("hardscape"),
    decor: useAssetIndex("decor"),
  });
  if (!piece) return null;
  return (
    <img
      src={piece.url}
      alt=""
      width={Math.round(480 * piece.aspect)}
      height={480}
      className="h-auto max-h-60 w-auto max-w-full lg:max-h-72"
    />
  );
}

/** Says when the picture shows something close to the animal and not the animal itself. */
const noteOf = (species: Species): string | null => pictureOf(species).note;

function Picture({ subject, alone }: { subject: Subject; alone: boolean }) {
  if (subject.kind === "plants")
    return (
      <PlantFigure
        plant={subject.of}
        decorative
        className={clsx(
          "w-auto max-w-full object-left",
          alone ? "h-60 lg:h-72" : "max-h-36 sm:h-full sm:max-h-none",
        )}
      />
    );
  if (subject.kind === "materials") return <Piece material={subject.of} />;
  if (alone && subject.count >= GROUP) return <Group species={subject.of} count={subject.count} />;
  return (
    <SpeciesFigure
      species={subject.of}
      decorative
      className={clsx("w-full object-left", alone ? "max-h-80" : "max-h-full")}
    />
  );
}

/** The animals, plants or stones an answer is about, large in the water. Each leads to its page. */
export function Subjects({ answer, kb }: { answer: Answer; kb: Kb }) {
  const subjects = subjectsOf(answer, kb);
  if (subjects.length === 0) return null;
  const alone = subjects.length === 1;
  return (
    <div className={clsx(!alone && "gap-x-6 max-sm:space-y-4 sm:flex")}>
      {subjects.map((subject) => {
        const note = subject.kind === "species" ? noteOf(subject.of) : null;
        return (
          <Link
            key={subject.of.id}
            to={libraryPath(subject.kind, subject.of.id)}
            className={clsx(
              "give group block origin-left",
              // Side by side they would be small on a phone.
              !alone &&
                "min-w-0 flex-1 max-sm:grid max-sm:grid-cols-[1.2fr_1fr] max-sm:items-center max-sm:gap-x-5",
            )}
          >
            <span className={clsx("block", !alone && "sm:flex sm:h-36 sm:items-end xl:h-40")}>
              <Picture subject={subject} alone={alone} />
            </span>
            <span className={clsx("block", alone ? "mt-3" : "sm:mt-3")}>
              <span className="title block text-lg underline decoration-transparent underline-offset-4 group-hover:decoration-current">
                {sentence(subject.of.name)}
              </span>
              {note && <span className="block text-sm text-silt">{note}</span>}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

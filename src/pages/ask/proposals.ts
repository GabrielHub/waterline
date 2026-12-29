import type { AdvisorAction, Answer, DesignChange, LibraryKind, Topic } from "../../advisor";
import { applyAction } from "../../advisor/apply";
import { ask as copy } from "../../copy/ask";
import type { Kb } from "../../data";
import { withAdditions } from "../../domain/compatibility";
import { countName, listNames, lowerName, pluralName } from "../../domain/names";
import type { Livestock, Preferences, TankDesign } from "../../domain/types";
import { fmtTemp } from "../../domain/units";
import { previewOf } from "./changes";

export type ChangeAction = { label: string } & DesignChange;

export function changesDesign(action: AdvisorAction): action is ChangeAction {
  return action.type !== "water-change" && action.type !== "open" && action.type !== "open-page";
}

export const withAction = (design: TankDesign, action: ChangeAction): TankDesign => ({
  ...design,
  ...applyAction(design, action),
});

/**
 * The animals in a question besides the one in the preview. "Can I add guppies and mollies" is about both of
 * them, and "do bettas get along with neon tetras" about whichever of the two are not in the tank yet.
 */
function askedAlongside(design: TankDesign, preview: Livestock, topic: Topic): Livestock[] {
  const kept = new Set(design.livestock.flatMap((row) => (row.count > 0 ? row.speciesId : [])));
  const isNew = (id: string): boolean =>
    topic.intent === "add" || (topic.intent === "together" && !kept.has(id));
  return topic.animals.flatMap(({ id, count }) =>
    count && id !== preview.speciesId && isNew(id) ? [{ speciesId: id, count }] : [],
  );
}

/** How many of the animals asked for the buttons of the answer add. Where none does, as many as were asked for. */
export const offeredCount = (actions: Answer["actions"], asked: Livestock): number =>
  actions.flatMap((a) =>
    a.type === "add-species" && a.speciesId === asked.speciesId ? [a.count] : [],
  )[0] ?? asked.count;

/**
 * The tank an answer is about: with the animals that were asked for, in the numbers in which its buttons add them,
 * else with the first change it offers. Null for answers that leave the tank as it is.
 */
export function proposedTank(design: TankDesign, answer: Answer): TankDesign | null {
  const { preview, topic, actions } = answer;
  if (preview)
    return withAdditions(
      design,
      [preview, ...askedAlongside(design, preview, topic)].map((row) => ({
        ...row,
        count: offeredCount(actions, row),
      })),
    );
  const first = actions.find(changesDesign);
  return first && first.type !== "record-test" ? withAction(design, first) : null;
}

/** "6 cardinal tetras and 1 betta". Always all of them: "and 2 others" after counts would read as 2 animals. */
export const nameAnimals = (rows: readonly Livestock[], kb: Kb): string =>
  listNames(
    rows.flatMap(({ speciesId, count }) => {
      const species = kb.speciesById.get(speciesId);
      return species ? countName(species, count) : [];
    }),
    rows.length,
  );

/** "6 cardinal tetras", or "6 more cardinal tetras" when the tank already has some. */
function withAnimals(tank: TankDesign, { speciesId, count }: Livestock, kb: Kb): string {
  const species = kb.speciesById.get(speciesId);
  const has = tank.livestock.some((row) => row.speciesId === speciesId && row.count > 0);
  if (!has || !species) return nameAnimals([{ speciesId, count }], kb);
  return copy.numbers.more(count, count === 1 ? lowerName(species.name) : pluralName(species.name));
}

/** As much as fits the switch under the drawing on a phone. */
const LONGEST_LABEL = 34;

/**
 * What a change adds, as the name for how things look with it: "With 6 more cardinal tetras". Null when it adds
 * no animals, or when the names are too long for a label.
 */
export function withLabel(before: TankDesign, after: TankDesign, kb: Kb): string | null {
  const { added } = previewOf(before, after);
  if (added.length === 0) return null;
  const label = copy.numbers.with(listNames(added.map((row) => withAnimals(before, row, kb))));
  return label.length > LONGEST_LABEL ? null : label;
}

export const libraryPath = (kind: LibraryKind, id: string): string => `/library/${kind}/${id}`;

/**
 * What the button did, in the past tense. It stands where the button was and stays there, so it names every
 * animal and number even when that makes it longer than a passing message may be.
 */
export function doneText(action: ChangeAction, kb: Kb, prefs: Preferences): string {
  const species = (id: string, count: number) => nameAnimals([{ speciesId: id, count }], kb);
  const plants = (id: string, count: number) => {
    const plant = kb.plantsById.get(id);
    return plant ? countName(plant, count) : id;
  };
  switch (action.type) {
    case "add-species":
      return copy.done.added(species(action.speciesId, action.count));
    case "remove-species":
      return copy.done.removed(species(action.speciesId, action.count));
    case "swap-species": {
      const from = kb.speciesById.get(action.from);
      return copy.done.swapped(
        from ? pluralName(from.name) : action.from,
        species(action.to, action.count),
      );
    }
    case "add-plant":
      return copy.done.added(plants(action.plantId, action.count));
    case "remove-plant":
      return copy.done.removed(plants(action.plantId, action.count));
    case "set-temperature":
      return copy.done.temperature(fmtTemp(action.tempC, prefs));
    case "set-substrate": {
      const material = kb.materialsById.get(action.materialId);
      return copy.done.substrate(material ? lowerName(material.name) : action.materialId);
    }
    case "set-equipment":
      return copy.done.equipment;
    case "set-lid":
      return action.lid ? copy.done.lidOn : copy.done.lidOff;
    case "set-tap-nitrate":
      return copy.done.tapNitrate;
    case "record-test":
      return copy.done.test;
  }
}

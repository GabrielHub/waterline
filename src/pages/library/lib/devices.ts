import { library } from "../../../copy/library";
import type { Equipment } from "../../../data";
import { sentence } from "../../../domain/names";
import { devicePicture } from "../../../ui";

const { kinds } = library.equipment;

/** Records that share a picture. */
export interface Family {
  /** Any of them: what the picture is found by. */
  id: string;
  /** What they are together. Null where they only look alike and each speaks for itself. */
  about: { title: string; text: string } | null;
  items: readonly Equipment[];
}

const looks = ({ id, category }: Equipment): string =>
  `${category} ${devicePicture(id)?.url ?? id}`;

/** What a picture carries from the list to the page of one record. Tanks have one each. */
export const deviceKey = (item: Equipment): string =>
  `device ${item.category === "tank" ? item.id : looks(item)}`;

/** Groups records by how they look. `all` are those of the whole library, which decide what a family is called. */
export function familiesOf(items: readonly Equipment[], all: readonly Equipment[]): Family[] {
  return [...new Set(items.map(looks))].map((look) => {
    const own = items.filter((e) => looks(e) === look);
    const known = all.find(
      (e): e is Equipment & { id: keyof typeof kinds } => looks(e) === look && e.id in kinds,
    );
    return { id: own[0].id, about: known ? kinds[known.id] : null, items: own };
  });
}

/** What one is called under the title of its family: "Medium (40 to 90 gal)" under "Canister filters". */
export function nameUnder(title: string, name: string): string {
  const [kind, ...rest] = name.split(", ");
  const said = rest.length > 0 && title.toLowerCase().includes(kind.toLowerCase());
  return said ? sentence(rest.join(", ")) : name;
}

/**
 * Typical length of a tank by its volume, cm. A fit to what shops sell: 40 cm for 20 L, 76 cm for 75 L and 183 cm for
 * 470 L. The records give a range of volumes and no sides.
 */
export function tankLength({ forTankL: [low, high] }: Pick<Equipment, "forTankL">): number {
  return 40 * (Math.sqrt(low * high) / 20) ** 0.48;
}

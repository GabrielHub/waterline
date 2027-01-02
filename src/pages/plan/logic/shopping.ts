import type { Kb, Product } from "../../../data";
import type { ShoppingItem, ShoppingList, ShoppingTrip } from "../../../domain/shopping";

/** The products of the library. Undefined until they are loaded. */
export type ShopProducts = Kb["productsById"] | undefined;

/** More names than this are a wall, and the page of the device has the others. */
const EXAMPLES = 2;

/** Real things with a brand on them that would do, the best first. */
export const examplesOf = (
  { products: ids }: Pick<ShoppingItem, "products">,
  products: ShopProducts,
): Product[] => ids.flatMap((id) => products?.get(id) ?? []).slice(0, EXAMPLES);

/** Nothing of it is still to be bought. */
export const isBought = ({ items }: Pick<ShoppingTrip, "items">): boolean =>
  items.every((item) => item.owned);

/** The trip that comes next, or null once everything is there. */
export const nextTrip = ({ trips }: Pick<ShoppingList, "trips">): ShoppingTrip | null =>
  trips.find((trip) => !isBought(trip)) ?? null;

/** USD left to pay before the tank can be filled. Animals and their food are bought later. */
export function toStart({ trips }: Pick<ShoppingList, "trips">): { low: number; high: number } {
  const first = trips.filter(({ kind }) => kind === "now" || kind === "planting");
  const sum = (end: "low" | "high") => first.reduce((all, trip) => all + trip[end], 0);
  return { low: sum("low"), high: sum("high") };
}

import type { Kb } from "../../../data/kb";
import type { PlacedItem, TankDesign } from "../../../domain/types";
import type { AssetEntry, AssetFolder } from "../../../ui/figures/assetIndex";
import { FOLDER_OF } from "./shelves";
import { offerForPieces } from "./planOffer";
import type { Piece, PlanOffer } from "./planOffer";

export type Placed = Pick<PlacedItem, "id" | "kind" | "asset" | "plantId">;
type Lookup = (folder: AssetFolder, id: string) => AssetEntry | undefined;

/** Pieces that do the same to the water share one question. Everything else is asked about by model. */
const topicOf = ({ asset, plantId, entry }: Piece): string =>
  entry?.affectsWater && entry.affectsWater !== "neutral" ? entry.affectsWater : (plantId ?? asset);

/** The offer to show now, about the newest thing placed that the plan should know about. */
export function currentOffer(
  design: TankDesign,
  kb: Kb,
  placed: readonly Placed[],
  lookup: Lookup,
): (PlanOffer & { about: ReadonlySet<string> }) | null {
  const inTank = new Set(design.scene.items.map(({ id }) => id));
  const pieces = placed
    // Things that were taken out again do not count.
    .filter(({ id }) => inTank.has(id))
    .map((item) => ({ ...item, entry: lookup(FOLDER_OF[item.kind], item.asset) }));
  for (const newest of pieces.toReversed()) {
    const alike = pieces.filter((piece) => topicOf(piece) === topicOf(newest));
    const offer = offerForPieces(design, kb, alike);
    if (offer) return { ...offer, about: new Set(alike.map(({ id }) => id)) };
  }
  return null;
}

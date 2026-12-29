import { tank as copy } from "../../../copy/tank";
import { useKb } from "../../../data";
import { useDesign } from "../../../domain/store";
import { Dialog } from "../../../ui";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import type { AssetEntry, AssetFolder } from "../../../ui/figures/assetIndex";
import { useTank } from "../store";
import { OfferCard } from "./OfferCard";
import { currentOffer } from "./offers";
import { offerForGround } from "./planOffer";
import type { PlanOffer } from "./planOffer";
import { offerForScape, SCAPES } from "./scapes";

/**
 * What the plan should hear about: a layout first, then the newest single piece. The substrate comes last and only
 * when decorating has ended, because its own section asks about it until then.
 */
function useOffer(ended: boolean): { offer: PlanOffer; answered: () => void } | null {
  const design = useDesign();
  const kb = useKb();
  const placed = useTank((s) => s.placed);
  const scapeId = useTank((s) => s.scape);
  const ground = useTank((s) => s.ground);
  const mine = useTank((s) => s.placedIn === design.id);
  const hardscape = useAssetIndex("hardscape");
  const decor = useAssetIndex("decor");
  const plants = useAssetIndex("plants");
  const equipment = useAssetIndex("equipment");

  if (!kb || !mine) return null;
  const scape = SCAPES.find(({ id }) => id === scapeId);
  const layoutOffer = scape && offerForScape(scape, design, kb);
  if (layoutOffer)
    return {
      offer: layoutOffer,
      answered: () => useTank.setState({ scape: null, ground: null }),
    };

  const folders: Partial<Record<AssetFolder, ReadonlyMap<string, AssetEntry>>> = {
    hardscape,
    decor,
    plants,
    equipment,
  };
  const offer = currentOffer(design, kb, placed, (folder, id) => folders[folder]?.get(id));
  if (offer)
    return {
      offer,
      answered: () =>
        useTank.setState((s) => ({ placed: s.placed.filter(({ id }) => !offer.about.has(id)) })),
    };
  const groundOffer =
    ended && ground === design.scene.substrate.asset ? offerForGround(design, kb) : null;
  return (
    groundOffer && {
      offer: groundOffer,
      answered: () => useTank.setState({ ground: null }),
    }
  );
}

/** The question while decorating, beside the shelf. On phones it comes first. */
export function Offers({ brief }: { brief: boolean }) {
  const open = useOffer(false);
  if (!open) return null;
  return (
    <div className="shrink-0 px-5 @max-3xl:pb-4 @3xl:w-84 @3xl:overflow-y-auto @3xl:px-6 @3xl:pt-1 @3xl:pb-5">
      <OfferCard key={open.offer.id} offer={open.offer} brief={brief} onDone={open.answered} />
    </div>
  );
}

/** Questions that were still open when decorating ended. Closed without an answer, they wait for the next time. */
export function OpenQuestion() {
  const asking = useTank((s) => s.asking && !s.decorating);
  const open = useOffer(true);
  return (
    <Dialog
      open={asking && open !== null}
      onClose={() => useTank.setState({ asking: false })}
      title={copy.decorate.offer.title}
    >
      {open && <OfferCard offer={open.offer} onDone={open.answered} />}
    </Dialog>
  );
}

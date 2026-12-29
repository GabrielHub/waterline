import clsx from "clsx";
import { tank as copy } from "../../../copy/tank";
import { Button, ButtonLink, withUndo } from "../../../ui";
import { followInPlan } from "../store";
import type { PlanOffer } from "./planOffer";

const words = copy.decorate.offer;

interface OfferCardProps {
  offer: PlanOffer;
  /** Called once the offer has been taken or turned down. Without it the offer cannot be turned down. */
  onDone?: () => void;
  /** Leaves an estimate out on phones, where the list needs the space. An instruction always stays. */
  brief?: boolean;
  className?: string;
}

/** One line on what a decoration means for the water or the plan, and the change it suggests. */
export function OfferCard({ offer, onDone, brief = false, className }: OfferCardProps) {
  const { apply } = offer;
  return (
    <div role="status" className={className}>
      <p className="font-semibold">{offer.text}</p>
      {offer.detail && (
        <p className={clsx("mt-1 text-sm text-silt", brief && apply && "@max-3xl:hidden")}>
          {offer.detail}
        </p>
      )}
      {offer.effect && <p className="mt-1 text-sm text-silt">{offer.effect}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {apply ? (
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              withUndo(() => followInPlan(apply), { text: words.updated, tone: "fern" });
              onDone?.();
            }}
          >
            {words.update}
          </Button>
        ) : (
          <ButtonLink to="/plan" size="sm">
            {words.openPlan}
          </ButtonLink>
        )}
        {onDone && (
          <Button size="sm" variant="quiet" onClick={onDone}>
            {apply ? words.dismiss : words.close}
          </Button>
        )}
      </div>
    </div>
  );
}

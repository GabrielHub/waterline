import type { ReactNode } from "react";
import { setupCopy } from "../../../copy/setup";
import { PictureRow, Stepper } from "../../../ui";
import { RemoveButton } from "./RemoveButton";

interface CountedRowProps {
  name: string;
  /** What the count is of, for screen readers. */
  what: string;
  figure: ReactNode;
  detail?: ReactNode;
  count: number;
  /** Called with 0 to remove the row. */
  onCount: (count: number) => void;
}

/** One kind of animal or plant with how many there are. */
export function CountedRow({ name, what, figure, detail, count, onCount }: CountedRowProps) {
  return (
    <li className="py-2">
      <PictureRow
        picture={figure}
        name={<span className="title block text-lg">{name}</span>}
        detail={detail}
        control={
          <div className="flex items-center">
            <Stepper what={what} size="sm" min={1} value={count} onChange={onCount} />
            <RemoveButton label={setupCopy.stock.remove(name)} onRemove={() => onCount(0)} />
          </div>
        }
      />
    </li>
  );
}

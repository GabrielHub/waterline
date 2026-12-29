import clsx from "clsx";
import { hideLost } from "../../../ui";
import { plateUrl } from "../lib/plates";

/** A small picture beside the title of a group. */
export const Plate = ({ file, className }: { file: string; className?: string }) => (
  <img
    src={plateUrl(file)}
    alt=""
    loading="lazy"
    decoding="async"
    onError={hideLost}
    className={clsx(
      "h-32 w-52 object-contain object-left max-lg:h-20 max-lg:w-32 max-lg:object-right",
      className,
    )}
  />
);

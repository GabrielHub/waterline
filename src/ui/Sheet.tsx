import clsx from "clsx";
import { Panel } from "./Panel";
import type { PanelProps } from "./Panel";

interface SheetProps extends PanelProps {
  /** False keeps the page behind usable, for panels that work together with the 3D view. */
  modal?: boolean;
}

/** A panel from the right on wide screens and from the bottom on phones, where it can be thrown away. */
export function Sheet({ modal = true, ...rest }: SheetProps) {
  return (
    <Panel
      {...rest}
      modal={modal}
      place="side"
      className={clsx(
        "max-md:max-h-[78dvh]",
        "md:right-3 md:bottom-3 md:h-auto md:max-h-none md:w-100 md:max-w-[calc(100vw-1.5rem)]",
        modal ? "md:top-3" : "max-md:bottom-(--bar-bottom) md:top-[calc(var(--bar-top)+1.5rem)]",
      )}
    />
  );
}

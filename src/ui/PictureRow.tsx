import clsx from "clsx";
import type { ReactNode } from "react";

interface PictureRowProps {
  picture: ReactNode;
  /** Text, or a button around it that opens `children`. */
  name: ReactNode;
  /** One short sentence in small type. */
  detail?: ReactNode;
  /** A `Stepper` or a small button. */
  control?: ReactNode;
  /** What the row opens. It stands under the name where there is room, and else over the full width. */
  children?: ReactNode;
  className?: string;
}

/**
 * One animal or plant of a list. It goes by its own width: from 26rem everything stands on one line, below that the
 * detail and the control get a second one, and with very large text each part has its own. Names break only between
 * words.
 */
export function PictureRow({
  picture,
  name,
  detail,
  control,
  children,
  className,
}: PictureRowProps) {
  return (
    <div className={clsx("@container", className)}>
      <div
        className={clsx(
          "grid items-center gap-x-4 gap-y-1.5",
          "@min-[16rem]:grid-cols-[4.75rem_minmax(0,1fr)_auto]",
          "@min-[26rem]:grid-cols-[6.5rem_minmax(0,1fr)_auto] @min-[26rem]:gap-x-5 @min-[26rem]:gap-y-0",
        )}
      >
        <div className="w-19 @min-[26rem]:row-span-2 @min-[26rem]:w-full">{picture}</div>
        <div
          className={clsx(
            "min-w-0 @min-[16rem]:col-span-2 @min-[16rem]:wrap-normal @min-[26rem]:col-span-1",
            detail ? "@min-[26rem]:self-end" : "@min-[26rem]:row-span-2",
          )}
        >
          {name}
        </div>
        {detail && (
          <div
            className={clsx(
              "min-w-0 text-sm text-balance text-silt @min-[26rem]:col-span-1 @min-[26rem]:col-start-2 @min-[26rem]:self-start",
              control ? "@min-[16rem]:col-span-2" : "@min-[16rem]:col-span-3",
            )}
          >
            {detail}
          </div>
        )}
        {control && (
          <div className="@min-[16rem]:col-start-3 @min-[26rem]:row-span-2 @min-[26rem]:row-start-1">
            {control}
          </div>
        )}
      </div>
      {children && <div className="@min-[26rem]:pl-31">{children}</div>}
    </div>
  );
}

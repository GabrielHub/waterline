import clsx from "clsx";
import type { ReactNode } from "react";
import { FootGround, useStickyBar } from "../../../ui";

/**
 * Actions that stay in reach: a drop of glass at the foot of the window, above the tab bar on phones. It is the last
 * thing in a column that is at least as high as the window, so it never moves from one question to the next.
 */
export function Footer({ children, className }: { children: ReactNode; className?: string }) {
  const bar = useStickyBar<HTMLDivElement>("bottom");
  return (
    <div className="sticky bottom-[calc(var(--bar-bottom)+0.75rem)] z-10 mt-auto md:bottom-5 md:max-w-full md:self-end low:static print:hidden">
      {/* In a large window nothing lies under it, see Aside. */}
      <FootGround className="md:-right-(--gutter) md:-bottom-5 md:left-auto md:transform-none [@media(width>=80rem)_and_(height>=850px)]:hidden" />
      <div
        ref={bar}
        className={clsx("pane rounded-lg p-2 shadow-float md:rounded-[34px]", className)}
      >
        {children}
      </div>
    </div>
  );
}

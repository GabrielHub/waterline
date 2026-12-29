import clsx from "clsx";
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { Marker } from "./Marker";
import { isCalm } from "./motion";

export interface SectionLink {
  /** Id of the part. Empty for the top of the page. */
  id: string;
  label: string;
}

interface SectionLinksProps {
  /** Read by screen readers: what these links are. */
  label: string;
  links: readonly SectionLink[];
  /** The part being read and how to go to one, both from useCurrentSection. */
  here: string | null;
  onAim: (id: string | null) => void;
  /** One under the other, beside the text, instead of in one line that scrolls sideways. */
  column?: boolean;
  className?: string;
}

/** The parts of a page with the red marker at the one being read. In a PageBar, or as a column beside the text. */
export function SectionLinks({
  label,
  links,
  here,
  onAim,
  column = false,
  className,
}: SectionLinksProps) {
  const row = useRef<HTMLElement>(null);

  // The line follows along. Not with scrollIntoView, which would move the page as well.
  useEffect(() => {
    const strip = row.current;
    const place = strip?.querySelector("[aria-current]")?.closest("li");
    if (!strip || !place || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({
      left: place.offsetLeft - (strip.clientWidth - place.offsetWidth) / 2,
      behavior: isCalm() ? "instant" : "smooth",
    });
  }, [here]);

  return (
    <nav
      ref={row}
      aria-label={label}
      className={clsx(
        !column && "wl-strip hide-scrollbar min-w-0 overflow-x-auto overscroll-x-contain",
        className,
      )}
    >
      <ul className={clsx("relative w-max", !column && "flex")}>
        <Marker active="[aria-current] > span" />
        {links.map(({ id, label: name }) => {
          const current = (here ?? "") === id;
          return (
            <li key={id} className="relative">
              <Link
                to={{ hash: id }}
                replace
                preventScrollReset
                onClick={() => onAim(id || null)}
                aria-current={current ? "location" : undefined}
                className={clsx(
                  "flex items-center font-medium whitespace-nowrap transition-colors duration-200 focus-visible:-outline-offset-2",
                  column ? "min-h-11 rounded-sm" : "h-(--page-bar) rounded-full px-3 md:px-4",
                  current ? "text-ink" : "text-silt hover:text-ink",
                )}
              >
                <span className={column ? "py-2" : "py-2.5"}>{name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

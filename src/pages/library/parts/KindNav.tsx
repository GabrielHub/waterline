import clsx from "clsx";
import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { library } from "../../../copy/library";
import { KB_COUNTS } from "../../../data";
import { Marker } from "../../../ui";
import { LIBRARY_KINDS, libraryPath } from "../lib/paths";
import type { LibraryKind } from "../lib/paths";

interface KindNavProps {
  /** Null on the front page. */
  current: LibraryKind | null;
}

/** The seven parts of the library with how much is in each. Stays while the page under it changes, so its mark can run. */
export function KindNav({ current }: KindNavProps) {
  const bar = useRef<HTMLElement>(null);
  // Seven names do not fit on a phone: bring the one the reader is in into view.
  useEffect(() => {
    const el = bar.current;
    const here = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && here) el.scrollLeft = here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2;
  }, [current]);

  return (
    <nav
      ref={bar}
      aria-label={library.kindsLabel}
      className="wl-strip hide-scrollbar overflow-x-auto overscroll-x-contain print:hidden"
    >
      <ul className="relative flex w-max lg:-mx-1">
        <Marker active="[aria-current=page] > span" />
        {LIBRARY_KINDS.map((kind) => (
          <li key={kind}>
            <Link
              to={libraryPath(kind)}
              aria-current={kind === current ? "page" : undefined}
              className={clsx(
                "relative flex h-12 items-center rounded-sm px-3 font-medium whitespace-nowrap -outline-offset-2 transition-colors duration-200 lg:px-4",
                kind === current ? "text-ink" : "text-silt hover:text-ink",
              )}
            >
              <span className="py-2.5">
                {library.kinds[kind]}
                <span className="ml-1.5 text-sm font-normal max-md:hidden">
                  {KB_COUNTS[kind].toLocaleString("en-US")}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Keeps the room of the row free at the top of a page. The row itself lies over the page: see LibraryPage. */
export const KindNavRoom = () => <div className="h-10 print:hidden" aria-hidden />;

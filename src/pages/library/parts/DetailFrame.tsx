import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { library } from "../../../copy/library";
import { ButtonLink, Page, useIsPhone } from "../../../ui";
import { libraryPath } from "../lib/paths";
import type { LibraryKind } from "../lib/paths";
import { splitName } from "../lib/title";
import { Notices } from "./Notices";
import type { Notice } from "./Notices";

interface DetailFrameProps {
  kind: LibraryKind;
  /** The whole name. What stands in brackets or gives a size moves beside the title. */
  title: string;
  /** What it is: a scientific name, a category. */
  subtitle?: ReactNode;
  /** Said before any figure on the page. */
  notices?: readonly Notice[];
  /** Set when little is known. Joins the notices. */
  doubt?: string | null;
  /** The answer for the reader's tank. */
  answer?: ReactNode;
  /** In the water, from the surface down. */
  children: ReactNode;
  /** Bands of their own below the water. */
  after?: ReactNode;
  className?: string;
}

const cameFrom = (state: unknown): string =>
  typeof state === "object" && state !== null && "from" in state && typeof state.from === "string"
    ? state.from
    : "";

/** Frame of every page about one thing: the way back, what it is and the answer in the air, its name on the water. */
export function DetailFrame({
  kind,
  title: name,
  subtitle,
  notices = [],
  doubt,
  answer,
  children,
  after,
  className,
}: DetailFrameProps) {
  const filters = cameFrom(useLocation().state);
  const { title, rest } = splitName(name);
  const phone = useIsPhone();
  return (
    <article className="flex grow flex-col">
      <Page
        title={title}
        spokenTitle={name}
        // Long names stand on two large lines on a phone rather than on one small one.
        titleMin={phone ? 46 : undefined}
        flush
        className={className}
        after={after}
        above={
          <div className="relative z-[4] grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            {/* On a phone the kind of thing stands beside the way back, so that the picture is in the first screen. */}
            <div className="flex flex-col items-start justify-between gap-y-5 max-md:grid max-md:grid-cols-[auto_minmax(0,1fr)] max-md:items-center max-md:gap-x-4 max-md:gap-y-2">
              <ButtonLink
                to={{ pathname: libraryPath(kind), search: filters }}
                variant="quiet"
                size="sm"
                icon={ChevronLeft}
                className="-ml-3.5 whitespace-nowrap print:hidden"
              >
                {library.kinds[kind]}
              </ButtonLink>
              <div className="flex flex-col gap-3 max-md:contents">
                {(rest || subtitle) && (
                  <div className="max-md:text-right print:text-left">
                    {rest && <p className="title text-lg">{rest}</p>}
                    {subtitle}
                  </div>
                )}
                <div className="empty:hidden max-md:col-span-full">
                  <Notices items={doubt ? [...notices, { kind: "doubt", text: doubt }] : notices} />
                </div>
              </div>
            </div>
            {answer && <div className="min-w-0">{answer}</div>}
          </div>
        }
      >
        {children}
      </Page>
    </article>
  );
}

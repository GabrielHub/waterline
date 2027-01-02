import clsx from "clsx";
import { SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router";
import { common } from "../../../copy/common";
import { library } from "../../../copy/library";
import type { Kb } from "../../../data";
import {
  Button,
  DockingBar,
  EmptyState,
  FilterSentence,
  IconButton,
  isCalm,
  Page,
  Rolling,
  SearchField,
  TextLink,
  useIsPhone,
} from "../../../ui";
import type { FilterPart } from "../../../ui";
import { countTitle } from "../lib/count";
import { patched } from "../lib/params";
import type { Patch } from "../lib/params";
import { searchPath } from "../lib/paths";
import type { LibraryKind } from "../lib/paths";
import { useQueryText } from "../lib/useQueryText";
import { KindNavRoom } from "./KindNav";
import { PrintTable } from "./PrintTable";
import type { PrintTableProps } from "./PrintTable";
import { usePrinting } from "./usePrinting";
import { useStir } from "./useStir";

const copy = library.index;

/** Small words where the light is at its brightest: the water is a little darker around them. */
const IN_LIGHT =
  "[--silt:var(--ink)] [text-shadow:0_0_4px_rgb(4_26_29/0.9),0_0_8px_rgb(4_26_29/0.9),0_0_14px_rgb(4_26_29/0.9)] [&_:is(.pane,dialog)]:[text-shadow:none]";

interface IndexFrameProps {
  kb: Kb;
  kind: LibraryKind;
  /** How many are in the list now. */
  count: number;
  /** Set while results are still coming in. */
  progress?: string | null;
  query: string;
  searchPlaceholder?: string;
  onChange: (patch: Patch) => void;
  /** The filters, as a sentence. */
  parts?: readonly FilterPart[];
  /** Links into a long list. They stay in view. */
  jump?: ReactNode;
  /** Turns every filter off. */
  clear: Patch;
  /** What an empty list says, where the filters have a reason that the reader has to know. */
  none?: { title: string; body: ReactNode };
  /** What is printed in place of the pictures. */
  table?: () => PrintTableProps;
  /** Stands in the air above the title. */
  above?: ReactNode;
  /** Bands of their own below the water. */
  after?: ReactNode;
  children: ReactNode;
}

/** Holds the last figure that was certain, so that the title keeps still while a check runs. */
function useCertain(count: number, busy: boolean, first: number): number {
  const [certain, setCertain] = useState(busy ? first : count);
  if (!busy && certain !== count) setCertain(count);
  return certain;
}

/**
 * Every list of the library: its count afloat, the search, which stays in reach while the list goes by, and the
 * filters as a sentence beside it.
 */
export function IndexFrame({
  kb,
  kind,
  count,
  progress,
  query,
  searchPlaceholder = copy.namePlaceholder,
  onChange,
  parts,
  jump,
  clear,
  none,
  table,
  above,
  after,
  children,
}: IndexFrameProps) {
  const phone = useIsPhone();
  const printing = usePrinting();
  const [text, setText] = useQueryText(query, (q) => onChange({ q }));
  const list = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const total = kb[kind].length;
  const certain = useCertain(count, !!progress, total);
  const [params] = useSearchParams();
  // A longer list is the same list.
  const address = patched(params, { show: null }).toString();
  const listed = useRef(address);

  // New filters start at the top of the new list. Coming back to a list must not move it.
  useEffect(() => {
    if (listed.current === address) return;
    listed.current = address;
    const { top = 0 } = results.current?.getBoundingClientRect() ?? {};
    if (top < 0) results.current?.scrollIntoView();
  }, [address]);

  const title = countTitle(kind, certain);
  useStir(title);

  if (!total)
    return (
      <Page title={library.kinds[kind]} above={<KindNavRoom />}>
        <EmptyState title={copy.emptyTitle} body={copy.emptyBody} />
      </Page>
    );

  const countText = countTitle(kind, count);
  const filtered = parts?.some((part) => part.set && !part.sorts) ?? false;
  const type = (next: string) => {
    // The first letter takes the title out of the way, so that what is found gets the room of a small screen.
    if (phone && next && !text) list.current?.scrollIntoView();
    setText(next);
  };
  const search = (
    <div className="relative min-w-0 max-md:grow md:w-84 md:shrink-0 print:hidden">
      <SearchField
        label={copy.name}
        placeholder={searchPlaceholder}
        value={text}
        onChange={type}
        className="bg-paper!"
      />
      {/* The filters are far above by then. */}
      {parts && !text && (
        <IconButton
          icon={SlidersHorizontal}
          label={common.filters.open}
          onClick={() => window.scrollTo({ top: 0, behavior: isCalm() ? "instant" : "smooth" })}
          className="pane absolute! top-1/2 right-0.5 -translate-y-1/2 transition-opacity not-in-data-docked:invisible not-in-data-docked:opacity-0"
        />
      )}
    </div>
  );

  return (
    <Page
      title={title}
      name={library.kinds[kind]}
      titleLike={countTitle(kind, total)}
      steady
      above={
        <>
          <KindNavRoom />
          {above}
        </>
      }
      flush
      // The table has it all.
      after={!(printing && table) && after}
      className="pt-22 max-md:pt-14"
    >
      {/* A jump to it brings the search right under the header. */}
      <div ref={list} className="-scroll-mt-4">
        <p role="status" className="sr-only">
          {progress ?? countText}
        </p>
        {phone && jump ? (
          <>
            {search}
            <DockingBar className="mt-3 print:hidden">{jump}</DockingBar>
          </>
        ) : (
          // The sentence lies beside the search, under the rest of the bar.
          <DockingBar className="pointer-events-none *:pointer-events-auto print:hidden">
            {search}
            {jump && <div className={clsx("min-w-0 grow", IN_LIGHT)}>{jump}</div>}
            {/* Takes over from the title once that is out of sight. */}
            <p
              aria-hidden
              className="ml-auto font-semibold whitespace-nowrap transition-opacity duration-300 not-in-data-docked:opacity-0 max-md:hidden"
            >
              <Rolling>{countText}</Rolling>
            </p>
          </DockingBar>
        )}
        {parts && (
          <div className={clsx("mt-3 lg:-mt-11 lg:ml-94 print:hidden", IN_LIGHT)}>
            <FilterSentence
              parts={parts}
              show={copy.showResults(countText)}
              onClear={() => onChange({ ...clear, q: query })}
            >
              {progress && <p className="text-sm">{progress}</p>}
            </FilterSentence>
          </div>
        )}

        <div ref={results} className="mt-10 max-md:mt-6">
          {count === 0 && !progress ? (
            <EmptyState
              title={
                none?.title ??
                (filtered || !query ? copy.noneTitle : library.search.noneTitle(query))
              }
              body={none?.body ?? (filtered || !query ? copy.noneBody : library.search.noneBody)}
              action={
                <>
                  <Button variant="primary" onClick={() => onChange(clear)}>
                    {filtered || !query ? copy.clear : copy.clearSearch}
                  </Button>
                  {query && (
                    <TextLink to={searchPath(query)} className="self-center">
                      {copy.searchAll(query)}
                    </TextLink>
                  )}
                </>
              }
            />
          ) : printing && table ? (
            <PrintTable {...table()} />
          ) : (
            children
          )}
        </div>
      </div>
    </Page>
  );
}

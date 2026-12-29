import clsx from "clsx";
import { TriangleAlert } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { stockCopy } from "../../copy/stock";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import { rankHits } from "../../domain/findAnimals";
import { notReady } from "../../domain/readings";
import type { Preferences, TankDesign } from "../../domain/types";
import { Button, EmptyState, SearchBox, TONE_TEXT } from "../../ui";
import { useSteadyList } from "./hooks";
import type { PreviewHandlers } from "./hooks";
import type { Assessment, Fit } from "./logic/assess";
import { activeFilters, groupByFit, namedBy, NO_FILTERS } from "./logic/filters";
import type { FitGroup } from "./logic/filters";
import { FinderFilters } from "./FinderFilters";
import { MovingRows } from "./shared/MovingRows";
import { SpeciesRow } from "./SpeciesRow";

const copy = stockCopy.finder;
/** Rows shown at first. What does not suit the tank is mostly there to answer "why not". */
const FIRST: Record<Fit, number> = { fits: 20, care: 10, no: 8 };
const STEP = 30;

interface FinderProps {
  kb: Kb;
  design: TankDesign;
  prefs: Preferences;
  assessments: ReadonlyMap<string, Assessment> | null;
  /** One column, where the page heading takes up the top of the screen. */
  narrow: boolean;
  finding: boolean;
  onFinding: (finding: boolean) => void;
  /** Other rows are on their way, so nothing is being pointed at any more. */
  onNewResults: () => void;
  preview: (speciesId: string, count: number) => PreviewHandlers;
  onAdd: (species: Species, count: number) => void;
  onCount: (species: Species, count: number) => void;
  /** What the column shows while nothing is being searched for. */
  children: ReactNode;
}

type RowProps = Pick<FinderProps, "design" | "prefs" | "preview" | "onAdd" | "onCount">;

function Rows({ items, row }: { items: readonly Assessment[]; row: RowProps }) {
  const counts = new Map(row.design.livestock.map((l) => [l.speciesId, l.count]));
  return (
    <ul className="mt-2">
      {items.map((a) => (
        <SpeciesRow
          key={a.species.id}
          species={a.species}
          fit={a.fit}
          reason={a.reason}
          group={a.group}
          count={counts.get(a.species.id) ?? 0}
          prefs={row.prefs}
          preview={row.preview}
          onAdd={row.onAdd}
          onCount={row.onCount}
        />
      ))}
    </ul>
  );
}

function Group({ group, row }: { group: FitGroup; row: RowProps }) {
  const [limit, setLimit] = useState(FIRST[group.fit]);
  const { title, note } = copy.groups[group.fit];
  const rest = group.items.length - limit;
  return (
    <section className="mt-10 first:mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-xl">{title}</h3>
        <span className="text-sm text-silt">{copy.count(group.items.length)}</span>
      </div>
      <p className="text-sm text-silt">{note}</p>
      <Rows items={group.items.slice(0, limit)} row={row} />
      {rest > 0 && (
        <Button size="sm" className="mt-3" onClick={() => setLimit(limit + STEP)}>
          {copy.more(Math.min(rest, STEP))}
        </Button>
      )}
    </section>
  );
}

/** Search over every animal. While it is in use the results take the place of the rest of the column. */
export function Finder({
  kb,
  assessments,
  narrow,
  finding,
  onFinding,
  onNewResults,
  children,
  ...row
}: FinderProps) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const root = useRef<HTMLDivElement>(null);
  const browse = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  // Whatever ends the search, the next one starts empty.
  const [was, setWas] = useState(finding);
  if (was !== finding) {
    setWas(finding);
    if (!finding) setQuery("");
  }
  const wanted = useDeferredValue(query.trim());

  const found = useMemo(
    () =>
      wanted ? rankHits(kb.search(wanted, ["species"], kb.species.length), wanted) : kb.species,
    [kb, wanted],
  );
  const newest = useMemo(
    () => (finding && assessments ? groupByFit(found, assessments, filters, wanted !== "") : null),
    [finding, assessments, found, filters, wanted],
  );
  // Which row stands where. What a row says about its animal is always the newest.
  const { list: groups, hold } = useSteadyList(newest, JSON.stringify([finding, wanted, filters]));
  const fresh = (items: readonly Assessment[]): Assessment[] =>
    items.map((a) => assessments?.get(a.species.id) ?? a);
  const total = groups?.reduce((sum, g) => sum + g.items.length, 0) ?? 0;
  // Whoever types a name wants that animal, so it comes before the groups, whether it suits the tank or not.
  const named = useMemo(() => namedBy(wanted, kb), [wanted, kb]);
  const first = groups?.flatMap((g) => g.items).find((a) => a.species === named);
  const others = groups
    ?.map((g) => ({ ...g, items: g.items.filter((a) => a !== first) }))
    .filter((g) => g.items.length > 0);
  const on = activeFilters(filters);
  const { design } = row;
  const wait = finding ? notReady(design, kb) : null;

  // A row that disappears from under a resting pointer never hears the pointer leave.
  useEffect(onNewResults, [finding, wanted, filters, onNewResults]);

  // Moves the heading out of the way on small screens, so the results get the room.
  useEffect(() => {
    if (finding && narrow) root.current?.scrollIntoView({ block: "start" });
  }, [finding, narrow]);

  const leave = () => onFinding(false);

  return (
    <div ref={root}>
      <SearchBox
        role="search"
        size="lg"
        onClear={
          query
            ? () => {
                setQuery("");
                input.current?.focus();
              }
            : undefined
        }
      >
        {(look) => (
          <input
            ref={input}
            type="search"
            aria-label={copy.label}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            placeholder={copy.label}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              if (event.target.value) onFinding(true);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && finding) leave();
              if (event.key === "Enter") onFinding(true);
            }}
            className={look}
          />
        )}
      </SearchBox>

      {!finding && (
        <>
          <Button
            ref={browse}
            variant="quiet"
            size="sm"
            className="mt-3 -ml-2"
            onClick={() => {
              flushSync(() => onFinding(true));
              close.current?.focus({ preventScroll: true });
            }}
          >
            {copy.browse(kb.species.length.toLocaleString("en-US"))}
          </Button>
          {children}
        </>
      )}

      {finding && (
        <>
          <div className="mt-4">
            <FinderFilters value={filters} onChange={setFilters} show={copy.show(total)}>
              <p role="status" className="text-sm text-silt">
                {groups ? copy.results(total) : copy.working}
              </p>
              {/* At the end of the line, after the button that clears the filters. */}
              <Button
                ref={close}
                size="sm"
                className="order-last ml-auto"
                onClick={() => {
                  flushSync(leave);
                  browse.current?.focus({ preventScroll: true });
                }}
              >
                {copy.done}
              </Button>
            </FinderFilters>
          </div>
          {wait && (
            <p className="mt-4 flex max-w-[60ch] gap-2 text-sm">
              <TriangleAlert
                className={clsx("mt-0.5 size-4 shrink-0", TONE_TEXT.amber)}
                aria-hidden
              />
              {stockCopy.suggest.none[wait]}
            </p>
          )}
          <MovingRows {...hold}>
            {first && <Rows items={fresh([first])} row={row} />}
            {others?.map((group) => (
              // A new search starts each group from the top again.
              <Group
                key={`${group.fit}:${wanted}`}
                group={{ ...group, items: fresh(group.items) }}
                row={row}
              />
            ))}
          </MovingRows>
          {groups && total === 0 && (
            <EmptyState
              title={copy.none.title}
              body={copy.none.body(wanted, on > 0)}
              action={
                on > 0 && <Button onClick={() => setFilters(NO_FILTERS)}>{copy.none.clear}</Button>
              }
            />
          )}
        </>
      )}
    </div>
  );
}

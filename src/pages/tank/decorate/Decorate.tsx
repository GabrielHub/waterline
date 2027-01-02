import clsx from "clsx";
import { Redo2, Search, Undo2 } from "lucide-react";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { tank as copy } from "../../../copy/tank";
import { useKb } from "../../../data";
import { useDesign } from "../../../domain/store";
import { Button, IconButton, Marker, SearchField, useIsPhone, useMedia } from "../../../ui";
import { isCalm } from "../../../ui/motion";
import { useAssetIndex } from "../../../ui/figures/assetIndex";
import { SECTIONS } from "../address";
import type { Section } from "../address";
import { useExit } from "../exit";
import { Panel } from "../Panel";
import { RaiseMessages } from "../RaiseMessages";
import {
  closeDecorate,
  openSection,
  redo,
  startPlacing,
  startSculpting,
  undo,
  useCanRedo,
  useCanUndo,
  useTank,
} from "../store";
import { Catalogue, Found } from "./Catalogue";
import { Handles } from "./Handles";
import { Inspector } from "./Inspector";
import { Offers } from "./PlanQuestions";
import { ScapeList } from "./ScapeList";
import { useSizeThatFits } from "./useSizeThatFits";
import { Ground, Light, RoomSection, Stand, TankLook, Water } from "./sections";
import { Fade } from "./Shelf";
import { FOLDER_OF, namedItem } from "./shelves";
import type { CatalogueSection } from "./shelves";

const words = copy.decorate;

const shelf =
  (section: CatalogueSection): ComponentType =>
  () => <Catalogue section={section} />;

const CONTENT: Record<Section, ComponentType> = {
  scapes: ScapeList,
  plants: shelf("plants"),
  rocks: shelf("rocks"),
  wood: shelf("wood"),
  ornaments: shelf("ornaments"),
  equipment: shelf("equipment"),
  ground: Ground,
  water: Water,
  tank: TankLook,
  light: Light,
  room: RoomSection,
  stand: Stand,
};

/** A phone held sideways has room beside the tank rather than under it. */
const BESIDE = "(height < 30rem) and (width >= 36rem)";

/** What a tap in the tank will do right now. */
function HintBar() {
  const placing = useTank((s) => s.placing);
  const sculpting = useTank((s) => s.sculpting);
  const item = useTank((s) => s.selection?.item);
  const again = useTank((s) => s.placing !== null && s.placed.at(-1)?.asset === s.placing.asset);
  const design = useDesign();
  const empty = design.scene.items.every(({ kind }) => kind === "equipment");
  const kb = useKb();
  const entry = useAssetIndex(FOLDER_OF[item?.kind ?? "plant"]).get(item?.asset ?? "");
  const touch = useMedia("(pointer: coarse)");
  const { hint } = words;
  const place = touch ? hint.place : hint.placeKeys;
  const placeAgain = touch ? hint.placeAgain : hint.placeAgainKeys;
  const text = placing
    ? (again ? placeAgain : place)(placing.name)
    : sculpting
      ? hint.sculpt
      : item
        ? touch
          ? hint.selected
          : hint.selectedKeys(namedItem(item, design, entry, kb).name)
        : empty
          ? hint.empty
          : touch
            ? hint.arrange
            : hint.arrangeKeys;
  return (
    // Only its button takes the pointer. What lies under the words can still be tapped and dragged.
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-4 pb-9 max-md:p-2.5 max-md:pb-8.5">
      <Panel
        className={clsx(
          "pointer-events-none! flex max-w-full items-center gap-4 py-1.5 pl-5",
          placing || sculpting ? "pr-1.5" : "pr-5",
          // A piece that was just let go is announced when it has landed. Until then there is nothing to say.
          !placing && !sculpting && !item && "wl-landing",
        )}
      >
        <p role="status" className="py-1 max-md:text-sm">
          {text}
        </p>
        {placing && (
          <Button size="sm" className="pointer-events-auto" onClick={() => startPlacing(null)}>
            {hint.stopPlacing}
          </Button>
        )}
        {sculpting && (
          <Button size="sm" className="pointer-events-auto" onClick={() => startSculpting(null)}>
            {hint.stopSculpt}
          </Button>
        )}
      </Panel>
    </div>
  );
}

function SectionList() {
  const section = useTank((s) => s.section);
  const scroller = useRef<HTMLElement>(null);
  const first = useRef(true);
  // The list may be longer than its place, and the chosen section past the edge.
  useEffect(() => {
    const el = scroller.current;
    const here = el?.querySelector("[aria-current]");
    if (!el || !here) return;
    const [box, item] = [el.getBoundingClientRect(), here.getBoundingClientRect()];
    el.scrollBy({
      left: item.left + item.width / 2 - box.left - box.width / 2,
      behavior: first.current || isCalm() ? "auto" : "smooth",
    });
    first.current = false;
  }, [section]);
  return (
    <div className="relative min-w-0 flex-1">
      <nav
        ref={scroller}
        aria-label={words.sections}
        className="hide-scrollbar flex h-12 items-center overflow-x-auto"
      >
        <ul className="relative flex w-max px-3 @max-3xl:px-2">
          <Marker active="[aria-current] > span" />
          {SECTIONS.map((id) => (
            <li key={id}>
              <button
                type="button"
                aria-current={id === section ? "true" : undefined}
                onClick={() => openSection(id)}
                className={clsx(
                  "relative flex h-11 items-center px-3 font-medium whitespace-nowrap outline-offset-[-3px] transition-colors duration-200",
                  id === section ? "text-ink" : "text-silt hover:text-ink",
                )}
              >
                <span className="py-1.5">{words.section[id]}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <Fade side="left" className="w-5" />
      <Fade side="right" className="w-5" />
    </div>
  );
}

/** Everything about how the tank looks, on a shelf under the tank so that each change can be seen at once. */
export function Decorate() {
  useSizeThatFits();
  const section = useTank((s) => s.section);
  const item = useTank((s) => s.selection?.item);
  const sim = useTank((s) => s.sim);
  const isPhone = useIsPhone();
  const beside = useMedia(BESIDE);
  /** The shelves are narrow, so everything on them stands in one column. */
  const narrow = isPhone || beside;
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  const [query, setQuery] = useState<string | null>(null);
  const looking = useDeferredValue(query ?? "");
  const find = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLDivElement>(null);
  /** The thing whose measures are open. Another one starts closed again. */
  const [tuned, setTuned] = useState<string | null>(null);
  // Where it is narrow the thing in the tank takes the place of the shelf. There is no room for both.
  const tuning = item !== undefined && (narrow || tuned === item.id);
  // The shelf comes first and what stands on it a moment later: some of that takes long to draw.
  const stocked = useDeferredValue<Section | null>(section, null);
  const Content = CONTENT[stocked ?? section];
  const tray = useRef<HTMLElement>(null);
  useExit(tray, { translate: beside ? "100% 0" : "0 100%" }, { duration: 520, spring: "settle" });

  // Where it is narrow it scrolls, and what comes next is read from its beginning.
  const body = useRef<HTMLDivElement>(null);
  const searching = query !== null;
  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [section, tuning, searching]);

  const search = () => {
    setQuery("");
    requestAnimationFrame(() => field.current?.querySelector("input")?.focus());
  };
  const endSearch = () => {
    setQuery(null);
    requestAnimationFrame(() => find.current?.focus());
  };

  const places =
    query === null ? (
      <SectionList />
    ) : (
      <div
        ref={field}
        className="flex h-12 min-w-0 flex-1 items-center gap-1 pl-4 @max-3xl:pr-1 @max-3xl:pl-3"
        onKeyDown={(event) => {
          if (event.key === "Escape" && query === "") {
            event.stopPropagation();
            endSearch();
          }
        }}
      >
        <SearchField
          label={words.catalogue.search}
          placeholder={words.catalogue.search}
          value={query}
          onChange={setQuery}
          className="w-full max-w-120"
        />
        <Button variant="quiet" className="@max-3xl:px-3" onClick={endSearch}>
          {words.catalogue.closeSearch}
        </Button>
      </div>
    );

  return (
    <>
      <RaiseMessages
        by={
          beside
            ? "0px"
            : isPhone
              ? "calc(44dvh + 3.25rem)"
              : "calc(clamp(17rem, 36dvh, 23rem) + 3.5rem)"
        }
      />
      <div
        className={clsx(
          "pointer-events-none absolute top-0 left-0 z-10",
          beside
            ? "right-88 bottom-0"
            : "right-0 bottom-[calc(var(--bar-bottom)+var(--tray)-1.5rem)]",
        )}
      >
        <HintBar />
        <Handles tuned={tuning} onTune={() => setTuned(tuning ? null : (item?.id ?? null))} />
      </div>
      <aside
        ref={tray}
        aria-label={words.title}
        data-covers={beside ? "right" : "bottom"}
        className={clsx(
          "pane @container absolute right-0 bottom-(--bar-bottom) z-10 flex h-(--tray) flex-col shadow-float transition-[translate] duration-700 ease-settle [--shelf:calc(var(--tray)-13.25rem)]",
          narrow && "[--shelf:max(3.25rem,calc(var(--tray)-16.5rem))]!",
          beside
            ? "w-88 rounded-tl-lg [--tray:calc(100dvh-3.75rem-var(--bar-bottom))] starting:translate-x-full"
            : "left-0 rounded-t-lg starting:translate-y-full",
        )}
      >
        <h1 className="sr-only">{words.title}</h1>
        <header className="shrink-0 pt-2">
          <div className="flex h-12 items-center pr-4 @max-3xl:px-3">
            {!narrow && places}
            <IconButton
              ref={find}
              icon={Search}
              label={words.catalogue.find}
              tooltip="top"
              aria-expanded={query !== null}
              className={clsx("ml-3 @max-3xl:ml-0", query !== null && "invisible @max-3xl:hidden")}
              onClick={search}
            />
            <IconButton
              icon={Undo2}
              label={words.undo}
              tooltip="top"
              aria-keyshortcuts="Control+Z"
              disabled={!canUndo}
              onClick={() => void undo()}
            />
            <IconButton
              icon={Redo2}
              label={words.redo}
              tooltip="top"
              aria-keyshortcuts="Control+Shift+Z"
              disabled={!canRedo}
              onClick={() => void redo()}
            />
            <Button variant="primary" className="ml-2 @max-3xl:ml-auto" onClick={closeDecorate}>
              {words.done}
            </Button>
          </div>
          {narrow && places}
        </header>
        <div
          ref={body}
          className="flex min-h-0 flex-1 pt-1.5 @max-3xl:flex-col @max-3xl:overflow-y-auto @max-3xl:overscroll-contain"
        >
          {narrow && !tuning && !searching && <Offers brief />}
          {tuning ? (
            <Inspector
              key={item.id}
              item={item}
              onBack={() => (narrow ? sim?.select(null) : setTuned(null))}
            />
          ) : query !== null && looking.trim() ? (
            <div className="min-w-0 flex-1">
              <Found query={looking} />
            </div>
          ) : (
            stocked && <Content key={stocked} />
          )}
          {/* The sliders need the room, and the question can wait for them. Where it is narrow it comes after them. */}
          {narrow === tuning && <Offers brief={false} />}
        </div>
      </aside>
    </>
  );
}

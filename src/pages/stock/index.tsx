import { useCallback, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { common } from "../../copy/common";
import { stockCopy } from "../../copy/stock";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import { answerFor } from "../../domain/answer";
import { withAdditions } from "../../domain/compatibility";
import { countName } from "../../domain/names";
import { stocking } from "../../domain/stocking";
import { useApp, usePrefs } from "../../domain/store";
import { mixLine, toFix } from "../../domain/toFix";
import { waterNow } from "../../domain/waterNow";
import { Cutaway, KbGate, Page, Split, TextLink, useMedia, usePointed } from "../../ui";
import type { TitleMark } from "../../ui";
import { Finder } from "./Finder";
import { useAssessments, useKeptPlace, usePreview } from "./hooks";
import { LevelBar, LevelBelow, LevelText } from "./Level";
import type { LevelPreview } from "./Level";
import { stopAbove } from "./logic/stop";
import { percentText } from "./logic/text";
import { Problems } from "./Problems";
import { applyWithUndo } from "./shared/undo";
import { usePlannedTank } from "./shared/usePlannedTank";
import { SharedWater } from "./SharedWater";
import { StockList } from "./StockList";
import { Suggestions } from "./Suggestions";
import { TankSentence } from "./TankControls";

const MARKS: readonly TitleMark[] = [
  { at: 70, label: "70" },
  { at: 90, label: "90" },
  { at: 100, label: stockCopy.level.fullMark },
];

function Stock({ kb }: { kb: Kb }) {
  /** One column: finding and counting animals comes first, the tank itself after them. */
  const narrow = useMedia("(width < 1024px)");
  /** So little height that the tank in words would push the search below the first screen. */
  const low = useMedia("(width < 1024px) and (height < 720px)");
  const design = usePlannedTank(kb);
  const prefs = usePrefs();
  const setCount = useApp((s) => s.setCount);
  const { preview: aimed, handlers, clear } = usePreview(design.livestock);
  // The row of an animal that is in the tank has a counter, and what counts then is the tank as it is.
  const considered = design.livestock.some((l) => l.speciesId === aimed?.speciesId) ? null : aimed;
  /** The animals of the row that is pointed at in "In your tank", or else of a problem. */
  const { pointed, row: pointAt } = usePointed<readonly string[]>(design.livestock);
  const [involved, setInvolved] = useState<readonly string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const problems = useRef<HTMLHeadingElement>(null);
  // Leaves room for the level under the drawing.
  const short = useMedia("(height < 850px)");
  const tall = useMedia("(height >= 1000px)");

  const result = useMemo(() => stocking(design, kb, prefs), [design, kb, prefs]);
  const fix = useMemo(() => toFix(design, kb, prefs), [design, kb, prefs]);
  const water = useMemo(() => waterNow(design, kb, prefs), [design, kb, prefs]);
  const judged = useAssessments(design, kb, prefs);
  const preview = useMemo<LevelPreview | null>(() => {
    const species = considered && kb.speciesById.get(considered.speciesId);
    if (!species) return null;
    return {
      animals: countName(species, considered.count),
      result: stocking(withAdditions(design, [considered]), kb, prefs),
      answer: answerFor(design, kb, species, considered.count, prefs),
    };
  }, [considered, design, kb, prefs]);

  const add = useCallback(
    (species: Species, count: number) => {
      clear();
      const { livestock } = useApp.getState().active();
      const kept = livestock.find((l) => l.speciesId === species.id);
      const row = document.activeElement?.closest("[data-animal]");
      const top = row?.getBoundingClientRect().top ?? 0;
      flushSync(() =>
        applyWithUndo(
          {
            livestock: kept
              ? livestock.map((l) => (l === kept ? { ...l, count: l.count + count } : l))
              : [...livestock, { speciesId: species.id, count }],
          },
          stockCopy.finder.added(countName(species, count)),
        ),
      );
      // "In your tank" above it has a row more now. This one stays under the pointer.
      if (row?.isConnected)
        window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: "instant" });
    },
    [clear],
  );
  const change = useCallback(
    (species: Species, count: number) => setCount(species.id, count),
    [setCount],
  );
  const empty = design.livestock.length === 0;
  /** The search results stand in the place of the list of problems, so they have to go first. */
  const showProblems = () => {
    flushSync(() => setFinding(false));
    problems.current?.scrollIntoView({ block: "start" });
    problems.current?.focus({ preventScroll: true });
  };
  const row = { preview: handlers, onAdd: add, onCount: change };
  const keptPlace = useKeptPlace();

  const shown = preview?.result ?? result;
  const level = percentText(shown.percent);
  const stop = preview ? null : stopAbove(fix.items);
  const levelProps = { result, preview, issues: fix.items, onProblems: showProblems };

  return (
    <Page
      title={level}
      name={common.pages.stock.title}
      spokenTitle={
        stop
          ? stockCopy.level.headlineStop(level, stop.title)
          : stockCopy.level.headline(level, stockCopy.level.bands[shown.band])
      }
      titleLike="100%"
      titleMax={236}
      sink={shown.percent / 100}
      marks={MARKS}
      flush
      beside={
        <>
          <LevelText
            {...levelProps}
            design={design}
            kb={kb}
            prefs={prefs}
            water={water}
            mix={mixLine(design, fix)}
            narrow={narrow}
          />
          {/* On a phone its lines are a finger apart, which is room enough around them. */}
          {!low && (
            <div className="mt-4 max-lg:-mb-4 max-lg:mt-0">
              <TankSentence short={narrow} />
            </div>
          )}
        </>
      }
    >
      {narrow && <LevelBar {...levelProps} />}
      <div className="contents" {...keptPlace}>
        <Split
          aside={
            <>
              <Cutaway
                design={design}
                kb={kb}
                preview={considered}
                highlight={pointed ?? involved}
                reserveNote={!narrow}
                needsNote={false}
                afloat
                maxHeight={short || narrow ? 420 : tall ? 680 : 560}
                onPick={(speciesId) => {
                  if (!design.livestock.some((l) => l.speciesId === speciesId)) return;
                  setFinding(false);
                  setPicked(speciesId);
                }}
              />
              {!narrow && <LevelBelow {...levelProps} />}
            </>
          }
        >
          <div className="lg:pt-14">
            <Finder
              kb={kb}
              design={design}
              prefs={prefs}
              assessments={judged?.byId ?? null}
              narrow={narrow}
              finding={finding}
              onFinding={setFinding}
              onNewResults={clear}
              {...row}
            >
              {low && (
                <div className="mt-6 -mb-2">
                  <TankSentence short />
                </div>
              )}
              <StockList
                kb={kb}
                design={design}
                result={result}
                issues={fix.items}
                prefs={prefs}
                picked={picked}
                onPick={setPicked}
                pointAt={pointAt}
              />
              {!empty && (
                <Problems
                  headingRef={problems}
                  design={design}
                  fix={fix}
                  kb={kb}
                  prefs={prefs}
                  onHighlight={setInvolved}
                />
              )}
              <Suggestions design={design} kb={kb} prefs={prefs} judged={judged} {...row} />
              <SharedWater design={design} kb={kb} prefs={prefs} />
              <section className="mt-14">
                <h2 className="text-lg">{stockCopy.disclaimer.title}</h2>
                <p className="mt-1 max-w-[68ch] text-silt">
                  {stockCopy.disclaimer.body}{" "}
                  <TextLink to="/method">{stockCopy.level.methodLink}</TextLink>.
                </p>
              </section>
            </Finder>
          </div>
        </Split>
      </div>
    </Page>
  );
}

export default function StockPage() {
  return (
    <KbGate
      page={{ title: common.pages.stock.title }}
      loading={stockCopy.loading}
      failed={stockCopy.loadFailed}
    >
      {(kb) => <Stock kb={kb} />}
    </KbGate>
  );
}

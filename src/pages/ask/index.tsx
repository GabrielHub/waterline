import clsx from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { ask as copy } from "../../copy/ask";
import { common } from "../../copy/common";
import { FACTS, KB_PARTS, useKb, useKbState } from "../../data";
import { useDesign } from "../../domain/store";
import { Button, KbRetry, Page, useIsPhone, useMedia, useReducedMotion } from "../../ui";
import { MovedOn } from "./Basis";
import { looksDifferent } from "./changes";
import { COLUMNS } from "./columns";
import { Done } from "./Done";
import { Earlier } from "./Earlier";
import { split } from "./headline";
import { Layer } from "./Layer";
import { Question } from "./Question";
import { askAbout, clearThread, stopAnswer, useDraft, useThread } from "./history";
import { proposedTank, withAction } from "./proposals";
import type { ChangeAction } from "./proposals";
import { BoxRoom, QuestionBox } from "./QuestionBox";
import { Questions } from "./Questions";
import { Reply } from "./Reply";
import { Subjects } from "./Subjects";
import { TankFacts, TankLevel, TankPanel, TankSwitch } from "./TankPanel";
import { placeOfWords } from "./travel";
import { useAdvisor } from "./useAdvisor";
import { useMovedOn } from "./useMovedOn";

/** The button that was pressed is gone, so the keyboard focus moves to the one in its place. */
const focusOnce = (el: HTMLButtonElement | null): void => el?.focus({ preventScroll: true });

/** Most answers are there sooner. Until then the page stays as it is. */
const PATIENCE_MS = 600;

interface From {
  question: string;
  /** The answer that was open. */
  open: string | undefined;
  words: DOMRect | null;
  box: DOMRect | null;
}

export default function AskPage() {
  const { id } = useDesign();
  // Another tank is another conversation, with nothing carried over on screen.
  return <Conversation key={id} />;
}

function Conversation() {
  const design = useDesign();
  const finished = useThread(design.id);
  const draft = useDraft(design.id);
  const [params, setParams] = useSearchParams();
  // The address carries questions from other pages, and holds one asked before the library has loaded.
  const sent = params.get("q");
  /** An answer can quote anything in the library. The tank and the suggestions need only the facts. */
  const needs = sent !== null || draft || finished.length > 0 ? KB_PARTS : FACTS;
  const { kb, error } = useKbState(needs);
  const facts = useKb();
  const advisor = useAdvisor();
  const [picked, setPicked] = useState<string | null>(null);
  const [trying, setTrying] = useState<ChangeAction | null>(null);
  const [cleared, setCleared] = useState<{ restore: () => void } | null>(null);
  /** Something was asked or opened on this visit. What is there on arrival does not move. */
  const [acted, setActed] = useState(false);
  const wide = useMedia("(width >= 64rem)");
  const phone = useIsPhone();
  const calm = useReducedMotion();
  const openRef = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  /** The last question of this page, and where its words and the box stood then. Both move on from there. */
  const [from, setFrom] = useState<From | null>(null);
  /** The question that takes longer than usual. */
  const [late, setLate] = useState<string>();
  const bringIntoView = useRef(false);
  const taken = useRef<string | null>(null);

  const ask = (question: string) => {
    bringIntoView.current = true;
    setFrom({
      question,
      open: openId,
      words: placeOfWords(),
      box: box.current?.getBoundingClientRect() ?? null,
    });
    setParams({ q: question }, { replace: true, preventScrollReset: true });
  };

  useEffect(() => {
    if (!sent) taken.current = null;
    if (!sent || !kb || !advisor || taken.current === sent) return;
    taken.current = sent;
    bringIntoView.current = true;
    setTrying(null);
    setCleared(null);
    setActed(true);
    setPicked(askAbout(design, sent, kb, advisor.ask));
    setParams({}, { replace: true, preventScrollReset: true });
  }, [sent, kb, advisor, design, setParams]);

  const draftId = draft?.id;
  useEffect(() => {
    if (!draftId) return;
    const timer = setTimeout(() => setLate(draftId), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [draftId]);

  const quick = draft && !draft.answer && late !== draft.id;
  const entries = draft && !quick ? [...finished, draft] : finished;
  const chosen = entries.find((entry) => entry.id === picked);
  /** Asked, with nothing to show yet. The address may still hold a question that has its answer. */
  const coming = quick ? draft.question : chosen?.question === sent ? null : sent;
  // What was there goes when the answer comes. A question from another page finds nothing of the last one here.
  const askedHere = coming !== null && from?.question === coming;
  const open =
    coming === null
      ? (chosen ?? entries.at(-1))
      : askedHere
        ? entries.find((entry) => entry.id === from.open)
        : undefined;
  const start = !open && (askedHere || coming === null);
  const answer = open?.answer ?? null;
  const question = (coming ?? open?.question)?.replace(/\s+/g, " ").trim();
  const asked = question !== undefined;

  const openId = open?.id;
  const place = coming ?? openId;
  useEffect(() => {
    if (!place || !bringIntoView.current) return;
    bringIntoView.current = coming !== null;
    // The question stands at the top, with the answer right below it.
    window.scrollTo({ top: 0, behavior: calm ? "instant" : "smooth" });
  }, [place, coming, calm]);
  const lastOpen = useRef(openId);
  useEffect(() => {
    if (lastOpen.current === openId) return;
    lastOpen.current = openId;
    // The button that was pressed may be gone, and the keyboard would start again at the top of the page.
    if (document.activeElement === document.body) openRef.current?.focus({ preventScroll: true });
  }, [openId]);

  const changed = Object.keys(open?.applied ?? {}).length > 0;
  const old = useMovedOn(open) && open !== draft;
  const change = useMemo(() => {
    if (old) return null;
    const proposed = trying
      ? withAction(design, trying)
      : answer && !changed
        ? proposedTank(design, answer)
        : null;
    return proposed && looksDifferent(design, proposed) ? proposed : null;
  }, [design, trying, answer, changed, old]);
  // A new proposal shows its change again, whatever was chosen for the last.
  const proposal = `${openId} ${trying?.label ?? ""}`;
  const [plain, setPlain] = useState<string>();
  const shows = plain === proposal ? null : change;

  const suggestions = useMemo(
    () => (advisor && facts && start ? advisor.suggestQuestions(design, facts) : []),
    [design, advisor, facts, start],
  );

  /** What gives the page its height is still on its way. The tank bottom stays out of the window until then. */
  const waiting = !error && (!kb || (start && !advisor));

  const panel = (maxHeight: number, afloat: boolean, bare = false) => (
    <TankPanel
      design={design}
      kb={facts}
      change={shows}
      answer={answer}
      maxHeight={maxHeight}
      afloat={afloat}
      bare={bare}
    />
  );
  const inAnswer = !wide && (change !== null || changed);
  const pictures = kb && answer && <Subjects answer={answer} kb={kb} />;
  const title = answer
    ? split(answer.headline).title
    : open && open !== draft
      ? copy.thread.unanswered
      : common.pages.ask.title;
  const others = entries.filter((entry) => entry !== open && entry !== draft);

  return (
    <div className="relative flex grow flex-col">
      <QuestionBox
        asked={asked}
        wide={wide}
        busy={draft !== undefined && !quick}
        onAsk={ask}
        onStop={() => stopAnswer(design.id)}
        from={from?.box ?? null}
        box={box}
      />
      <Page
        title={title}
        name={question ?? common.pages.ask.title}
        // Short ones are rather large on two lines than small on one.
        titleMax={answer ? 200 : undefined}
        titleMin={wide && answer ? (title.length < 28 ? 90 : 76) : undefined}
        titleLines={wide ? 3 : undefined}
        flush
        className={clsx(asked && "max-lg:pb-36!")}
        above={
          question ? (
            // The box stands on the right, in the same line.
            <div className={clsx("relative lg:min-h-20", COLUMNS)}>
              <Question key={question} from={from?.words ?? null}>
                {question}
              </Question>
            </div>
          ) : (
            <>
              <BoxRoom />
              {cleared && (
                <div className="mt-2">
                  <Done
                    text={copy.thread.cleared}
                    undoRef={focusOnce}
                    onUndo={() => {
                      cleared.restore();
                      setCleared(null);
                    }}
                  />
                </div>
              )}
            </>
          )
        }
        beside={
          // On wide screens it keeps the title beside the tank, also when there is nothing to say.
          (old || (wide && answer)) && (
            // Next to a short title it is so tall that the question still stands in one line with the box.
            <div className="flex lg:min-h-29 lg:items-end lg:justify-end">
              {old && open ? (
                <MovedOn onAsk={() => ask(open.question)} />
              ) : (
                change &&
                facts &&
                wide && (
                  <TankSwitch
                    design={design}
                    kb={facts}
                    change={change}
                    on={shows !== null}
                    onChange={(on) => setPlain(on ? undefined : proposal)}
                  />
                )
              )}
            </div>
          )
        }
      >
        <div className={clsx("grid gap-y-10", COLUMNS)}>
          <div
            className={clsx(
              "relative min-w-0 lg:pt-28",
              !start && "max-lg:pt-22",
              waiting && "min-h-dvh",
            )}
          >
            {open && kb && (
              <Layer key={openId} rises={acted}>
                <article
                  ref={openRef}
                  tabIndex={-1}
                  aria-label={open.question}
                  className="outline-none"
                >
                  <Reply
                    entry={open}
                    kb={kb}
                    working={open === draft}
                    onAsk={ask}
                    onTry={setTrying}
                    pictures={!wide && pictures}
                    tank={inAnswer && panel(phone ? 260 : 380, false)}
                    drawn={wide || inAnswer}
                  />
                </article>
              </Layer>
            )}
            {start && (
              <Layer rises={false}>
                {!wide && <div className="mb-10 print:hidden">{panel(420, true, true)}</div>}
                {suggestions.length > 0 && (
                  <section>
                    <h2 className="sr-only">{copy.start.suggestions}</h2>
                    <Questions questions={suggestions} onAsk={ask} large />
                  </section>
                )}
                {!wide && facts && (
                  <div className="mt-10 space-y-3">
                    <TankLevel design={design} kb={facts} />
                    <TankFacts design={design} kb={facts} />
                  </div>
                )}
              </Layer>
            )}
            {!kb && !error && (
              <p role="status" className="wl-late mt-8 text-lg">
                {copy.loading.library}
              </p>
            )}
            {error && (
              <div role="alert" className="flex flex-wrap items-center gap-4">
                <p className="text-lg">{copy.loading.failed}</p>
                <KbRetry needs={needs} />
              </div>
            )}
          </div>
          {wide && (
            <div className="sticky top-[calc(var(--bar-top)+1.5rem)] min-w-0 self-start">
              {panel(420, true)}
              {pictures && (
                <div className="relative mt-6">
                  <Layer key={openId} rises={acted}>
                    {pictures}
                  </Layer>
                </div>
              )}
              <TankFacts design={design} kb={facts} className="mt-4" />
            </div>
          )}
        </div>
        {finished.length > 0 && (
          <section
            className={clsx(
              "max-lg:flex max-lg:flex-col max-lg:items-start",
              others.length > 0 ? "mt-20" : "mt-8",
              COLUMNS,
            )}
            aria-label={copy.thread.label}
          >
            <div className="max-lg:contents">
              {others.length > 0 && <h2 className="text-2xl max-lg:mb-4">{copy.thread.earlier}</h2>}
              <Button
                variant="quiet"
                size="sm"
                className="mt-3 -ml-4 max-lg:order-last print:hidden"
                onClick={() => {
                  window.scrollTo({ top: 0, behavior: "instant" });
                  setCleared({ restore: clearThread(design.id) });
                }}
              >
                {copy.thread.clear}
              </Button>
            </div>
            {others.length > 0 && (
              <Earlier
                entries={others}
                onOpen={(id) => {
                  bringIntoView.current = true;
                  setTrying(null);
                  setFrom({ question: "", open: openId, words: placeOfWords(), box: null });
                  setActed(true);
                  setPicked(id);
                }}
              />
            )}
          </section>
        )}
      </Page>
      <p role="status" className="sr-only">
        {!draft && !coming && answer ? copy.thread.ready(answer.headline) : ""}
      </p>
    </div>
  );
}

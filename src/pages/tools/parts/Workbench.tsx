import clsx from "clsx";
import { LayoutGrid, Link2, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { common } from "../../../copy/common";
import { tools as copy } from "../../../copy/tools";
import type { Severity } from "../../../domain/types";
import {
  Button,
  ButtonLink,
  disturb,
  IconButton,
  KbGate,
  Page,
  SEVERITY,
  SourceList,
  TextLink,
  toast,
  TONE_TEXT,
  useIsPhone,
  useMedia,
  VERDICT,
} from "../../../ui";
import type { VerdictKind } from "../../../ui";
import type { ToolContext } from "../context";
import { holdUnits } from "../format";
import { methodOf } from "../method";
import { TOOLS } from "../registry";
import type { ToolId } from "../registry";
import { HelpContext } from "./help";
import type { Help } from "./help";
import { NoLibrary } from "./NoLibrary";
import { Reading } from "./Reading";
import { WIDE } from "./wide";

/** The answer floats as the title of the page: "41 gal" and "of water". */
export interface Answer {
  value: string;
  /** What the figure is. On a phone it stands under the surface, so that the figure can be large. */
  rest: string;
}

export interface Note {
  severity: Severity;
  text: string;
  /** Stands above everything else in the water: doing the sum without knowing this would harm an animal. */
  first?: boolean;
}

interface WorkbenchProps {
  id: ToolId;
  ctx: ToolContext;
  state: { changed: boolean; reset: () => void; query: string };
  /** Chooses between two ways of asking. Above the sentence. */
  modes?: ReactNode;
  /** The question as a sentence whose figures and words can be changed. */
  ask: ReactNode;
  /** Under the sentence for as long as nothing in it is being changed. For what is easy to get wrong. */
  hint?: string;
  answer: Answer;
  /** A judgement on the answer, when there is one to make. */
  status?: { verdict: VerdictKind; text: string };
  /** Explains the answer in a sentence or two, or says what to do. Left out where the answer says it all. */
  sentence?: string;
  notes?: readonly (Note | false | null | undefined)[];
  /** More figures that belong to the answer. Under the explanation, and on phones under the drawing. */
  extra?: ReactNode;
  /** A drawing, as large as there is room. On wide screens it hangs from the surface, under the answer. */
  picture?: ReactNode;
  /** Figures or a scale beside the explanation. They stand lower, where no light glints behind the words. */
  readout?: ReactNode;
  /** What needs the whole width. */
  children?: ReactNode;
}

async function copyLink(id: ToolId, query: string) {
  const url = `${window.location.origin}/tools/${id}?${query}`;
  try {
    await navigator.clipboard.writeText(url);
    toast({ text: copy.shared.linkCopied, tone: "fern" });
  } catch {
    // Clipboard access can be refused. The address bar then has to do.
    window.history.replaceState(window.history.state, "", url);
    toast({ text: copy.shared.linkFailed, tone: "amber" });
  }
}

/** Where the figures in the sentence come from, or the way back to them. */
function Origin({ ctx, state }: Pick<WorkbenchProps, "ctx" | "state">) {
  const name = ctx.ownTank ? ctx.design.name : copy.shared.sampleTank;
  if (state.changed)
    return (
      <Button
        variant="quiet"
        size="sm"
        icon={RotateCcw}
        onClick={state.reset}
        className="-ml-3 max-w-full [&>svg]:shrink-0"
      >
        <span className="truncate">{copy.shared.reset(name)}</span>
      </Button>
    );
  return (
    <p className="flex min-h-9 flex-wrap items-center gap-x-1.5 text-silt max-md:min-h-11">
      {copy.shared.filledFrom(name)}
      {!ctx.ownTank && <TextLink to="/setup">{common.shell.setUp}</TextLink>}
    </p>
  );
}

/**
 * The text with room for the usual figures, from 0.4 to 999. The size of the title then holds while one is typed, and
 * its digits can roll.
 */
const likeOf = (title: string): string =>
  title.replace(/[\d.,]+/, (run) => (run.length > 4 ? run.replaceAll(/\d/g, "0") : "00.0"));

const firstNumber = (text: string): number =>
  Number(/\d[\d,.]*/.exec(text)?.[0].replaceAll(",", "") ?? Number.NaN);

/** A new figure pushes the title down when it is more, and lets it up when it is less. */
function useNudge(value: string) {
  const at = useRef<HTMLFormElement>(null);
  const last = useRef(value);
  useEffect(() => {
    const was = firstNumber(last.current);
    const now = firstNumber(value);
    if (last.current === value) return;
    last.current = value;
    const left = at.current?.getBoundingClientRect().left;
    if (left === undefined) return;
    const by = Math.log((now || 1) / (was || 1));
    const push =
      Number.isFinite(by) && by !== 0 ? Math.sign(by) * (50 + 60 * Math.min(1, Math.abs(by))) : 60;
    disturb(left + 60, push, 60);
    disturb(left + 260, push * 0.7, 80);
  }, [value]);
  return at;
}

function Notes({ notes }: { notes: readonly Note[] }) {
  if (!notes.length) return null;
  return (
    <ul className="max-w-[60ch] space-y-4">
      {notes.map(({ severity, text }) => {
        const { icon: Icon, tone } = SEVERITY[severity];
        return (
          <li
            key={text}
            className={clsx("flex gap-3", severity === "stop" ? "title text-xl" : "text-base")}
          >
            <Icon
              className={clsx(
                "shrink-0",
                severity === "stop" ? "mt-1 size-6" : "mt-0.5 size-5",
                TONE_TEXT[tone],
              )}
              role="img"
              aria-label={common.issues.severity[severity]}
            />
            {holdUnits(text)}
          </li>
        );
      })}
    </ul>
  );
}

const READING = ["articles-texts", "parameters-texts"] as const;

function Basis({ id, ctx, className }: { id: ToolId; ctx: ToolContext; className: string }) {
  const { article: articleId, parameters = [], related } = TOOLS[id];
  return (
    <footer className={clsx("grid gap-x-16 gap-y-14", className)}>
      <section>
        <h2 className="title text-xl">{copy.shared.basis}</h2>
        <p className="mt-3 max-w-[64ch]">{holdUnits(methodOf(id, ctx))}</p>
        <div className="mt-4 space-y-3">
          <KbGate needs={READING}>
            {(kb) => {
              const article = articleId ? kb.articlesById.get(articleId) : undefined;
              const figures = parameters.map((key) => kb.parametersById.get(key));
              return (
                <>
                  {article && (
                    <p>
                      {copy.shared.readMore}{" "}
                      <TextLink to={`/library/articles/${article.id}`}>{article.title}</TextLink>
                    </p>
                  )}
                  <SourceList
                    sources={[article, ...figures].flatMap((record) => record?.sources ?? [])}
                    confidence={article?.confidence}
                  />
                </>
              );
            }}
          </KbGate>
        </div>
      </section>
      <nav aria-labelledby="related-tools">
        <h2 id="related-tools" className="title text-xl">
          {copy.shared.related}
        </h2>
        <ul className="mt-5 space-y-6">
          {related.map((other) => (
            <li key={other}>
              <Reading id={other} ctx={ctx} />
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}

/** Frame of every tool: the question in the air, its answer afloat, and what it means in the water. */
export function Workbench({
  id,
  ctx,
  state,
  modes,
  ask,
  hint,
  answer,
  status,
  sentence,
  notes = [],
  extra,
  picture,
  readout,
  children,
}: WorkbenchProps) {
  const { name } = copy.items[id];
  const phone = useIsPhone();
  const wide = useMedia(WIDE);
  const whole = `${answer.value} ${answer.rest}`;
  const title = phone ? answer.value : whole;
  const form = useNudge(answer.value);

  const line = useId();
  const [open, setOpen] = useState<{ figure: string; help: Help } | null>(null);
  const say = useCallback((figure: string, help: Help | null) => {
    setOpen((now) => (help ? { figure, help } : now?.figure === figure ? null : now));
  }, []);
  const helpLine = useMemo(() => ({ id: line, say }), [line, say]);
  const help = open?.help;

  const shown = notes.filter((note) => !!note);
  const look = status && VERDICT[status.verdict];
  const afloat = Boolean(picture) && wide;
  const columns = picture ? "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" : "lg:grid-cols-2";
  /** Words keep to one column and the drawing or the readout has the other, whatever their heights. */
  const words = picture ? "lg:col-start-2" : readout && "lg:col-start-1";
  const says = (
    <div className={clsx("min-w-0 space-y-6 empty:hidden", words, afloat && "pt-20")}>
      {!ctx.kb && <NoLibrary />}
      {(phone || (status && look)) && (
        <div className="space-y-3">
          {phone && <p className="title text-2xl text-balance">{answer.rest}</p>}
          {status && look && (
            <p className="title flex items-start gap-3 text-xl text-balance lg:text-3xl">
              <look.icon
                className={clsx("mt-1 size-6 shrink-0 lg:mt-2 lg:size-8", TONE_TEXT[look.tone])}
                aria-hidden
              />
              {status.text}
            </p>
          )}
        </div>
      )}
      <Notes notes={shown.filter((note) => note.first)} />
      {sentence && (
        <p className="max-w-[50ch] text-lg text-pretty lg:text-xl">{holdUnits(sentence)}</p>
      )}
      <Notes notes={shown.filter((note) => !note.first)} />
    </div>
  );

  return (
    <Page
      title={title}
      name={name}
      titleLike={likeOf(title)}
      spokenTitle={`${name}: ${whole}`}
      steady
      flush={afloat}
      above={
        <form
          ref={form}
          onSubmit={(event) => event.preventDefault()}
          aria-label={copy.shared.inputs}
        >
          <div className="flex items-start justify-between gap-4">
            <p className="title text-2xl text-balance">{name}</p>
            <div className="-mt-1 flex shrink-0 gap-2">
              {phone ? (
                <IconButton
                  icon={Link2}
                  label={copy.shared.copyLink}
                  onClick={() => void copyLink(id, state.query)}
                />
              ) : (
                <>
                  <ButtonLink to="/tools" variant="quiet">
                    {copy.shared.allTools}
                  </ButtonLink>
                  <Button icon={Link2} onClick={() => void copyLink(id, state.query)}>
                    {copy.shared.copyLink}
                  </Button>
                </>
              )}
            </div>
          </div>
          {modes && <div className="mt-4">{modes}</div>}
          <HelpContext value={helpLine}>
            <div className="sentence mt-3 max-w-[52rem] text-lg text-pretty md:text-xl">{ask}</div>
          </HelpContext>
          <div className="mt-2 text-sm">
            <Origin ctx={ctx} state={state} />
          </div>
          <div className="grid min-h-5 max-w-[120ch] text-sm text-pretty">
            {/* Keeps its room while a figure has the line, so that the water stays where it is. */}
            <p className="invisible col-start-1 row-start-1" aria-hidden>
              {hint}
            </p>
            <p id={line} className="col-start-1 row-start-1">
              {help?.error ? (
                <span role="alert" className="font-medium text-cardinal">
                  {help.label}. {help.error}
                </span>
              ) : help ? (
                <>
                  <span className="font-medium">{help.label}</span> {help.text}
                </>
              ) : (
                hint
              )}
            </p>
          </div>
        </form>
      }
    >
      <p role="status" className="sr-only">
        {whole}
        {status && `. ${status.text}`}
      </p>
      <div className="space-y-20 max-md:space-y-14">
        <div
          className={clsx(
            "grid items-start gap-x-16 gap-y-12 lg:grid-rows-[auto_1fr]",
            words && columns,
          )}
        >
          {says}
          {picture && (
            <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">{picture}</div>
          )}
          {readout && (
            <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pt-14">
              {readout}
            </div>
          )}
          {extra && <div className={clsx("min-w-0", words)}>{extra}</div>}
        </div>
        {children}
        <Basis id={id} ctx={ctx} className={columns} />
        {phone && (
          <ButtonLink to="/tools" icon={LayoutGrid}>
            {copy.shared.allTools}
          </ButtonLink>
        )}
      </div>
    </Page>
  );
}

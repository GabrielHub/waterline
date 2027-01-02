import { advisorCopy as say } from "../copy/advisor";
import type { Kb } from "../data/kb";
import type {
  Article,
  Equipment,
  GlossaryTerm,
  Material,
  Plant,
  Problem,
  Product,
  Source,
  Species,
} from "../data/schema";
import { lowerName, pluralName } from "../domain/names";
import { recentReadings } from "../domain/readings";
import { stocking, stockRows } from "../domain/stocking";
import type { StockingResult } from "../domain/stocking";
import type { Issue, Preferences, TankDesign } from "../domain/types";
import { fmtRange } from "../domain/units";
import type {
  AdvisorAction,
  Answer,
  AnswerSource,
  Fact,
  LibraryKind,
  Reason,
  Section,
  TestValues,
  Topic,
} from "./types";
import type { Query } from "./understand";

/** Everything an answer is worked out from. */
export interface Context {
  q: Query;
  design: TankDesign;
  kb: Kb;
  prefs: Preferences;
  now: Date;
  stock: StockingResult;
  /** Animals in the tank, one row per species. */
  kept: { species: Species; count: number }[];
  /** The newest reading of each value that can still say something about today. */
  test: TestValues | null;
  /** The answer before this one, for "why?". */
  previous: Answer | null;
  /** The tank is the example the app starts with. */
  sample: boolean;
}

/** What a handler returns. The engine adds the topic, the author and the note about spelling. */
export interface Draft {
  verdict: Answer["verdict"];
  severity?: Answer["severity"];
  headline: string;
  steps?: readonly (Reason | null)[];
  reasons?: readonly (Reason | null)[];
  /** Sections without points are left out. */
  sections?: readonly (Omit<Section, "points"> & { points: readonly (Reason | null)[] })[];
  actions?: readonly (AdvisorAction | null)[];
  facts?: readonly Fact[];
  sources?: readonly AnswerSource[];
  followUps?: readonly string[];
  stocking?: Answer["stocking"];
  preview?: Answer["preview"];
  choices?: Answer["choices"];
  about?: Partial<Topic>;
}

export function contextFor(
  q: Query,
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
  now: Date,
  previous: Answer | null = null,
  sample = false,
): Context {
  return {
    q,
    design,
    kb,
    prefs,
    now,
    stock: stocking(design, kb, prefs),
    kept: stockRows(design, kb),
    test: recentReadings(design, now),
    previous,
    sample,
  };
}

/** The same question asked about a changed tank. */
export const onTank = (c: Context, design: TankDesign): Context =>
  contextFor(c.q, design, c.kb, c.prefs, c.now, c.previous, c.sample);

export const countIn = (c: Pick<Context, "kept">, speciesId: string): number =>
  c.kept.find((row) => row.species.id === speciesId)?.count ?? 0;

export type Citable =
  | { kind: "species"; item: Species }
  | { kind: "plants"; item: Plant }
  | { kind: "materials"; item: Material }
  | { kind: "equipment"; item: Equipment }
  | { kind: "products"; item: Product }
  | { kind: "problems"; item: Problem }
  | { kind: "articles"; item: Article }
  | { kind: "glossary"; item: GlossaryTerm };

const titleOf = (item: Citable["item"]): string =>
  "title" in item ? item.title : "term" in item ? item.term : item.name;

export function sourceOf({ kind, item }: Citable): AnswerSource {
  const links: Source[] = "sources" in item ? item.sources : [];
  return {
    kind,
    id: item.id,
    title: titleOf(item),
    ...("confidence" in item ? { confidence: item.confidence } : {}),
    links,
  };
}

export const citeSpecies = (...items: readonly Species[]): AnswerSource[] =>
  items.map((item) => sourceOf({ kind: "species", item }));

/** Articles that explain a rule. An id the library does not have is left out. */
export const citeArticles = (kb: Kb, ...ids: readonly string[]): AnswerSource[] =>
  ids.flatMap((id) => {
    const item = kb.articlesById.get(id);
    return item ? [sourceOf({ kind: "articles", item })] : [];
  });

export const citeProblems = (kb: Kb, ...ids: readonly string[]): AnswerSource[] =>
  ids.flatMap((id) => {
    const item = kb.problemsById.get(id);
    return item ? [sourceOf({ kind: "problems", item })] : [];
  });

/** "bettas" and "canister filters" for a whole kind, and the name itself for a substance or a problem. */
function subjectOf(kind: LibraryKind, name: string): string {
  if (kind === "species") return pluralName(name);
  const [base] = name.split(/[,(]/);
  if (kind === "equipment" && !/(\d|bacteria)$/i.test(base.trim())) return pluralName(base);
  return lowerName(name);
}

/** A guide goes by the part of its title before the colon: "Quarantine: setting up and running it". */
export const openRecord = (kind: LibraryKind, item: Citable["item"]): AdvisorAction => ({
  type: "open",
  kind,
  id: item.id,
  label:
    "title" in item
      ? say.actions.read(item.title.split(":", 1)[0])
      : say.actions.open(subjectOf(kind, titleOf(item))),
});

/** A pH range for a row that is already labelled pH: "6.0 to 7.5". */
export const bareRange = (range: readonly [number, number], { prefs }: Pick<Context, "prefs">) =>
  fmtRange("ph", range, prefs).replace(/^pH /, "");

export const reason = (text: string, severity?: Reason["severity"]): Reason =>
  severity ? { text, severity } : { text };

/** An issue as a reason: the claim, and for anything serious the explanation that goes with it. */
export const issueReason = (issue: Issue): Reason =>
  reason(
    issue.severity === "note" ? `${issue.title}.` : `${issue.title}. ${issue.detail}`,
    issue.severity,
  );

/** The library writes "24 to 26 C". The degree sign makes it easier to read. */
export const tidy = (text: string): string => text.replace(/(\d) C\b/g, "$1 °C");

export const sentencesOf = (text: string): string[] =>
  text.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]+(?=\s|$)/g) ?? [text];

const LONE = /\b(yes|no|not yet|none|with care)\.$/i;

/** Text as one point: its first sentence says what matters, and the rest explains it. */
export function point(text: string, severity?: Reason["severity"]): Reason {
  const [start, ...others] = sentencesOf(tidy(text)).map((sentence) => sentence.trim());
  // "No." and "Not yet." say nothing without the sentence after them.
  const first = LONE.test(start) ? [start, ...others.splice(0, 1)].join(" ") : start;
  const detail = others.join(" ");
  return { ...reason(first, severity), ...(detail ? { detail } : {}) };
}

/** Library text as an answer: its first sentence is the headline, and the rest follows as the first reason. */
export function leadWith(text: string): { headline: string; rest: Reason | null } {
  const { text: headline, detail } = point(text);
  return { headline, rest: detail ? reason(detail) : null };
}

/** Sentences that make no sense without the one before them. */
const LEANS =
  /^(it|its|they|these|this|that|then|otherwise|do this|follow the|match the|get the)\b|\bat that point\b/i;

/** Library text as a list with one thing to know or do in each point. */
export const pointsIn = (text: string): Reason[] =>
  sentencesOf(tidy(text))
    .map((sentence) => sentence.trim())
    .reduce<string[]>((out, sentence) => {
      if (out.length && LEANS.test(sentence)) out[out.length - 1] += ` ${sentence}`;
      else out.push(sentence);
      return out;
    }, [])
    .map((text) => point(text));

/** Everything an answer says below its headline, in reading order. */
export const textsOf = ({ steps = [], reasons, sections = [] }: Answer): string[] =>
  [...steps, ...reasons, ...sections.flatMap((s) => s.points)].map(({ text, detail }) =>
    detail ? `${text} ${detail}` : text,
  );

/** The first sentence or two of a passage, up to about `max` characters. */
export function opening(text: string, max = 220): string {
  const sentences = sentencesOf(text);
  let out = sentences[0].trim();
  for (const next of sentences.slice(1)) {
    if (out.length + next.length > max) break;
    out = `${out} ${next.trim()}`;
  }
  return tidy(out);
}

import type { Kb } from "../data/kb";
import type { KbKind } from "../data/schema";
import { encodeDesign } from "../domain/share";
import type { Preferences, TankDesign } from "../domain/types";
import { backendUrl } from "./backend";
import { sourceOf } from "./context";
import type { Citable } from "./context";
import type { Answer, AnswerSource, Turn } from "./types";
import type { AskEvent, AskRequest, BackendStatus } from "./wire";
import { asWritten, readWritten } from "./written";
import type { Written } from "./written";

export interface RemoteQuestion {
  question: string;
  design: TankDesign;
  kb: Kb;
  history: readonly Turn[];
  prefs: Preferences;
  /** The built-in answer. Its buttons and figures stay when Claude comes to the same verdict. */
  local: Answer;
  signal?: AbortSignal;
  onProgress?: (partial: Answer) => void;
}

const STATUS_MS = 4000;
/** Long enough for several lookups. After that the built-in answer is better than more waiting. */
const ANSWER_MS = 90_000;
/** How long a backend that was not ready is left alone. */
const RETRY_MS = 60_000;

let checked: { site: string; at: number; ready: Promise<boolean> } | null = null;

async function readStatus(site: string): Promise<boolean> {
  try {
    const response = await fetch(`${site}/status`, { signal: AbortSignal.timeout(STATUS_MS) });
    const status = (await response.json()) as Partial<BackendStatus>;
    return response.ok && status.ask === true;
  } catch {
    return false;
  }
}

/** Whether the backend has a key for Claude. Asked once, and again later if it was not ready. */
async function isReady(site: string): Promise<boolean> {
  if (checked?.site === site) {
    if ((await checked.ready) || Date.now() - checked.at < RETRY_MS) return checked.ready;
  }
  checked = { site, at: Date.now(), ready: readStatus(site) };
  return checked.ready;
}

function requestFor({ question, design, history, prefs }: RemoteQuestion): AskRequest {
  return {
    question,
    tank: encodeDesign(design),
    tests: design.tests
      .toSorted((a, b) => a.at.localeCompare(b.at))
      .slice(-5)
      .map((test) => ({ ...test, note: undefined })),
    ...(design.costs ? { costs: design.costs } : {}),
    prefs,
    history: history
      .slice(-4)
      .map((turn) => ({ question: turn.question, answer: asWritten(turn.answer).slice(0, 4000) })),
  };
}

async function* linesOf(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  const reader = body.getReader();
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const lines = (rest + decoder.decode(value, { stream: !done })).split("\n");
      rest = done ? "" : (lines.pop() ?? "");
      for (const line of lines) if (line) yield line;
      if (done) return;
    }
  } finally {
    // Also tells the backend to stop when the reader walks away early.
    await reader.cancel().catch(() => undefined);
  }
}

function sourceFrom(kb: Kb, record: string): AnswerSource[] {
  const [kind, id] = record.split("/") as [KbKind, string | undefined];
  if (kind === "parameters" || id === undefined) return [];
  const item = kb.get(kind, id);
  return item ? [sourceOf({ kind, item } as Citable)] : [];
}

function partialAnswer(
  { verdict, severity, headline, steps, reasons, sections }: Written,
  local: Answer,
): Answer {
  return {
    verdict,
    ...(severity ? { severity } : {}),
    headline,
    ...(steps.length ? { steps } : {}),
    reasons,
    ...(sections.length ? { sections } : {}),
    actions: [],
    facts: [],
    sources: [],
    followUps: [],
    topic: local.topic,
    by: "claude",
  };
}

function finalAnswer(
  written: Written,
  read: readonly string[],
  { kb, local }: RemoteQuestion,
): Answer {
  const cited = [...new Set(written.records)].filter((record) => read.includes(record));
  const answer: Answer = {
    ...partialAnswer(written, local),
    sources: cited.flatMap((record) => sourceFrom(kb, record)),
    followUps: written.followUps.length ? written.followUps.slice(0, 3) : local.followUps,
  };
  // Buttons and figures worked out for another verdict would contradict the text.
  if (written.verdict !== local.verdict) return answer;
  const { actions, facts, stocking, preview } = local;
  return {
    ...answer,
    actions,
    facts,
    ...(stocking ? { stocking } : {}),
    ...(preview ? { preview } : {}),
  };
}

async function readAnswer(
  body: ReadableStream<Uint8Array>,
  asked: RemoteQuestion,
): Promise<Answer | null> {
  let text = "";
  for await (const line of linesOf(body)) {
    const event = JSON.parse(line) as AskEvent;
    switch (event.type) {
      case "text": {
        text += event.text;
        const written = readWritten(text, false);
        if (written.headline) asked.onProgress?.(partialAnswer(written, asked.local));
        break;
      }
      case "clear":
        text = "";
        break;
      case "done": {
        const written = readWritten(text, true);
        return written.headline ? finalAnswer(written, event.read, asked) : null;
      }
      case "failed":
        return null;
    }
  }
  return null;
}

/** Claude's answer, or null when no backend is set up or anything at all goes wrong. */
export async function answerRemotely(asked: RemoteQuestion): Promise<Answer | null> {
  const site = backendUrl();
  if (!site || !(await isReady(site))) return null;
  const limits = [AbortSignal.timeout(ANSWER_MS), ...(asked.signal ? [asked.signal] : [])];
  try {
    const response = await fetch(`${site}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestFor(asked)),
      signal: AbortSignal.any(limits),
    });
    return response.ok && response.body ? await readAnswer(response.body, asked) : null;
  } catch (cause) {
    if (!asked.signal?.aborted) console.warn("The built-in answer is shown instead.", cause);
    return null;
  }
}

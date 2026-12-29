import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { METRIC } from "../domain/units";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import { answerRemotely } from "./remote";
import type { Answer, Turn } from "./types";
import type { AskEvent, AskRequest } from "./wire";
import { HEADINGS } from "./written";

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const NO =
  "verdict: no\nNo. An oscar needs a larger tank.\n- It reaches 32 cm.\nsource: species/oscar\n";
const done = (...read: string[]): AskEvent => ({ type: "done", read });
const text = (part: string): AskEvent => ({ type: "text", text: part });

interface Backend {
  ready?: boolean;
  events?: readonly AskEvent[];
  status?: number;
}

let deployment = 0;
/** Sets up a backend of its own for every test, because the app remembers whether one was ready. */
function backend({ ready = true, events = [], status = 200 }: Backend = {}): {
  urls: string[];
  asked: AskRequest[];
} {
  deployment += 1;
  vi.stubEnv("VITE_CONVEX_URL", `https://tank-${deployment}.convex.cloud`);
  const urls: string[] = [];
  const asked: AskRequest[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    urls.push(url);
    if (url.endsWith("/status")) return Response.json({ ask: ready });
    init?.signal?.throwIfAborted();
    asked.push((await new Response(init?.body).json()) as AskRequest);
    const bytes = new TextEncoder().encode(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    const body = new ReadableStream({
      start(controller) {
        // Cuts lines and characters in half, as a network does.
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    });
    return new Response(body, { status });
  });
  return { urls, asked };
}

const QUESTION = "can i put an oscar in my tank";
const askClaude = (
  options: { history?: Turn[]; signal?: AbortSignal; onProgress?: (a: Answer) => void } = {},
): Promise<Answer | null> => {
  const design = communityTank({
    tests: [{ id: "a", at: "2026-06-14T12:00:00.000Z", nitrate: 20, note: "after feeding" }],
  });
  return answerRemotely({
    question: QUESTION,
    design,
    kb: desk.kb,
    history: [],
    prefs: METRIC,
    local: desk.ask(QUESTION, design),
    ...options,
  });
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("without a backend", () => {
  it("contacts nobody", async () => {
    const { urls } = backend();
    vi.stubEnv("VITE_CONVEX_URL", "");
    expect(await askClaude()).toBeNull();
    expect(urls).toEqual([]);
  });

  it("does not ask one that has no key", async () => {
    const { urls } = backend({ ready: false });
    expect(await askClaude()).toBeNull();
    expect(await askClaude()).toBeNull();
    expect(urls).toEqual([`https://tank-${deployment}.convex.site/status`]);
  });

  it("finds a deployment on this computer, and one with its own address", async () => {
    const { urls } = backend({ ready: false });
    vi.stubEnv("VITE_CONVEX_URL", "http://127.0.0.1:3210");
    await askClaude();
    vi.stubEnv("VITE_CONVEX_SITE_URL", "https://api.example.com");
    await askClaude();
    expect(urls).toEqual(["http://127.0.0.1:3211/status", "https://api.example.com/status"]);
  });
});

describe("with a backend", () => {
  it("sends the tank, the tests and the conversation, but no notes", async () => {
    const { asked } = backend({ events: [text(NO), done("species/oscar")] });
    const earlier = desk.ask("Can I add a betta?");
    await askClaude({ history: [{ question: "Can I add a betta?", answer: earlier }] });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.question).toBe(QUESTION);
    expect(asked[0]?.tests).toEqual([{ id: "a", at: "2026-06-14T12:00:00.000Z", nitrate: 20 }]);
    expect(asked[0]?.history[0]?.answer).toMatch(/^verdict: (yes|maybe|no)\n/);
    expect(asked[0]?.history[0]?.answer).toContain(earlier.headline);
    expect(JSON.stringify(asked[0])).not.toContain("after feeding");
  });

  it("shows the answer while it grows, without buttons until it is finished", async () => {
    backend({ events: [text(NO.slice(0, 40)), text(NO.slice(40)), done("species/oscar")] });
    const seen: Answer[] = [];
    const answer = await askClaude({ onProgress: (partial) => seen.push(partial) });
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.every((a) => a.by === "claude" && a.actions.length === 0)).toBe(true);
    expect(answer).toMatchObject({
      by: "claude",
      verdict: "no",
      headline: "No. An oscar needs a larger tank.",
      reasons: [{ text: "It reaches 32 cm." }],
    });
    expect(answer?.sources.map((s) => s.title)).toEqual(["Oscar"]);
  });

  it("keeps the app's own buttons and figures only when both agree", async () => {
    const local = desk.ask(QUESTION);
    backend({ events: [text(NO), done()] });
    expect((await askClaude())?.actions.map((a) => a.type)).toEqual(
      local.actions.map((a) => a.type),
    );
    backend({ events: [text(NO.replace("verdict: no", "verdict: maybe")), done()] });
    const other = await askClaude();
    expect(other?.actions).toEqual([]);
    expect(other?.preview).toBeUndefined();
  });

  it("shows steps, urgency and headings as the app's own answers do", async () => {
    const [why] = HEADINGS;
    const written = `verdict: act now
Your fish are short of air.
1. Point the filter outlet at the surface.
2. Change a quarter of the water.
# ${why}
- Warm water holds less oxygen.
`;
    backend({ events: [text(written.slice(0, 90)), text(written.slice(90)), done()] });
    const seen: Answer[] = [];
    const answer = await askClaude({ onProgress: (partial) => seen.push(partial) });
    const parts = {
      severity: "stop",
      headline: "Your fish are short of air.",
      steps: [
        { text: "Point the filter outlet at the surface." },
        { text: "Change a quarter of the water." },
      ],
      reasons: [],
      sections: [{ title: why, points: [{ text: "Warm water holds less oxygen." }] }],
    };
    expect(seen[0]).toMatchObject({ severity: "stop", steps: [expect.anything()] });
    expect(answer).toMatchObject(parts);
  });

  it("leaves out the parts that were not written", async () => {
    backend({ events: [text(NO), done()] });
    const answer = await askClaude();
    for (const part of ["severity", "steps", "sections"]) expect(answer).not.toHaveProperty(part);
  });

  it("names only sources that Claude was shown", async () => {
    backend({ events: [text(`${NO}source: species/betta\n`), done("species/oscar")] });
    expect((await askClaude())?.sources.map((s) => s.id)).toEqual(["oscar"]);
  });

  it("forgets what was written before a lookup", async () => {
    backend({
      events: [text("Let me check.\n"), { type: "clear" }, text(NO), done("species/oscar")],
    });
    expect((await askClaude())?.headline).toBe("No. An oscar needs a larger tank.");
  });
});

describe("when something goes wrong", () => {
  it.each<[string, Backend]>([
    ["the limit is reached", { status: 429 }],
    ["Claude fails halfway", { events: [text("verdict: no\nNo. An"), { type: "failed" }] }],
    ["the connection ends early", { events: [text("verdict: no\nNo. An")] }],
    ["the answer is empty", { events: [done()] }],
  ])("leaves the built-in answer standing: %s", async (_, setup) => {
    backend(setup);
    expect(await askClaude()).toBeNull();
  });

  it("survives a backend that cannot be reached", async () => {
    backend();
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    expect(await askClaude()).toBeNull();
  });

  it("stops when the reader does", async () => {
    const { asked } = backend({ events: [text(NO), done()] });
    expect(await askClaude({ signal: AbortSignal.abort() })).toBeNull();
    expect(asked).toEqual([]);
  });
});

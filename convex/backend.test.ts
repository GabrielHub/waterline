// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { answerLocally } from "../src/advisor/engine";
import { answerRemotely } from "../src/advisor/remote";
import type { AskEvent, AskRequest } from "../src/advisor/wire";
import { loadKb } from "../src/data";
import { defaultDesign } from "../src/domain/defaults";
import { encodeDesign } from "../src/domain/share";
import { METRIC } from "../src/domain/units";
import { internal } from "./_generated/api";
import { LIMITS } from "./limits";
import schema from "./schema";

const backend = () => convexTest({ schema, modules: import.meta.glob("./**/*.ts") });
type Backend = ReturnType<typeof backend>;

const TANK = encodeDesign(defaultDesign());
const question = (patch: Partial<AskRequest> = {}): AskRequest => ({
  question: "Can I add an oscar?",
  tank: TANK,
  tests: [],
  prefs: METRIC,
  history: [],
  ...patch,
});
const post = (t: Backend, path: string, body: unknown): Promise<Response> =>
  t.fetch(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

/** One reply of the Claude API as the server-sent events that the SDK reads. */
type Block = { text: string } | { tool: string; input: unknown };
function reply(blocks: readonly Block[], stopReason: string): Response {
  const usage = { input_tokens: 10, output_tokens: 10 };
  const events: { type: string; [key: string]: unknown }[] = [
    {
      type: "message_start",
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-6",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage,
      },
    },
    ...blocks.flatMap((block, index) => {
      const [start, delta] =
        "text" in block
          ? [
              { type: "text", text: "" },
              { type: "text_delta", text: block.text },
            ]
          : [
              { type: "tool_use", id: `toolu_${index}`, name: block.tool, input: {} },
              { type: "input_json_delta", partial_json: JSON.stringify(block.input) },
            ];
      return [
        { type: "content_block_start", index, content_block: start },
        { type: "content_block_delta", index, delta },
        { type: "content_block_stop", index },
      ];
    }),
    { type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage },
    { type: "message_stop" },
  ];
  return new Response(
    events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

interface SentRequest {
  model: string;
  system: { text: string }[];
  tools: { name: string }[];
  messages: { role: string; content: string | { type: string; [key: string]: unknown }[] }[];
}

/** Answers calls to the Claude API with these replies, in order, and keeps what was sent. */
function claudeSays(...replies: Response[]): SentRequest[] {
  const sent: SentRequest[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    expect(new URL(request.url).host).toBe("api.anthropic.com");
    sent.push((await request.json()) as SentRequest);
    const next = replies.shift();
    if (!next) throw new Error("Claude was asked once too often");
    return next;
  });
  return sent;
}

const eventsOf = async (response: Response): Promise<AskEvent[]> =>
  (await response.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as AskEvent);

const ANSWER =
  "verdict: no\nNo. Your tank is too small for an oscar.\n- It needs 300 L.\nsource: species/oscar";

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  // The backend writes failures to its log. The tests look at what the reader gets.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /status", () => {
  it("says whether a key is set, and nothing about the key", async () => {
    const t = backend();
    expect(await (await t.fetch("/status")).json()).toEqual({ ask: true });
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await (await t.fetch("/status")).json()).toEqual({ ask: false });
  });
});

describe("POST /ask", () => {
  it("lets Claude use the app's own rules on the tank it was sent", async () => {
    const sent = claudeSays(
      reply(
        [
          { text: "Let me check." },
          { tool: "check_addition", input: { animals: [{ id: "oscar", count: 1 }] } },
        ],
        "tool_use",
      ),
      reply([{ text: ANSWER }], "end_turn"),
    );
    const response = await post(backend(), "/ask", question());
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await eventsOf(response)).toEqual([
      { type: "text", text: "Let me check." },
      { type: "clear" },
      { type: "text", text: ANSWER },
      { type: "done", read: ["species/oscar"] },
    ]);

    const [first, second] = sent;
    expect(first?.model).toBe("claude-opus-5-6");
    expect(first?.tools.map((tool) => tool.name)).toContain("search_knowledge");
    expect(JSON.stringify(first?.messages)).toContain("18 cardinal-tetra");
    expect(JSON.stringify(first?.messages)).toContain("Can I add an oscar?");
    // The start of the prompt has to stay the same, or the cache is lost.
    expect(second?.system).toEqual(first?.system);
    expect(second?.tools).toEqual(first?.tools);

    const last = second?.messages.at(-1)?.content;
    const result = Array.isArray(last) ? last.find((b) => b.type === "tool_result") : undefined;
    expect(result?.is_error).not.toBe(true);
    expect(JSON.stringify(result?.content)).toMatch(/tankBigEnough\W+false/);
  });

  it("writes what the app can read", async () => {
    const t = backend();
    claudeSays(
      reply([{ tool: "get_species", input: { id: "oscar" } }], "tool_use"),
      reply([{ text: ANSWER }], "end_turn"),
    );
    const claude = globalThis.fetch;
    vi.stubEnv("VITE_CONVEX_URL", "https://tank.convex.cloud");
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      return url.host === "tank.convex.site" ? t.fetch(url.pathname, init) : claude(input, init);
    });
    const design = defaultDesign();
    const kb = await loadKb();
    const local = answerLocally("Can I add an oscar?", design, kb, [], { prefs: METRIC });
    const answer = await answerRemotely({
      question: "Can I add an oscar?",
      design,
      kb,
      history: [],
      prefs: METRIC,
      local,
    });
    expect(answer).toMatchObject({
      by: "claude",
      verdict: "no",
      headline: "No. Your tank is too small for an oscar.",
      reasons: [{ text: "It needs 300 L." }],
      sources: [{ kind: "species", id: "oscar" }],
    });
    expect(answer?.actions).toEqual(local.actions);
  });

  it("tells Claude when a lookup was not possible, and carries on", async () => {
    const sent = claudeSays(
      reply([{ tool: "get_species", input: { name: "oscar" } }], "tool_use"),
      reply([{ text: ANSWER }], "end_turn"),
    );
    const events = await eventsOf(await post(backend(), "/ask", question()));
    expect(events.at(-1)).toEqual({ type: "done", read: [] });
    const last = sent[1]?.messages.at(-1)?.content;
    expect(last).toEqual([expect.objectContaining({ type: "tool_result", is_error: true })]);
  });

  it("passes earlier questions on", async () => {
    const sent = claudeSays(reply([{ text: ANSWER }], "end_turn"));
    const history = [{ question: "Can I add a betta?", answer: "Yes, once you add a lid." }];
    await (await post(backend(), "/ask", question({ question: "and an oscar?", history }))).text();
    expect(sent[0]?.messages.slice(0, 2)).toEqual([
      { role: "user", content: "Can I add a betta?" },
      expect.objectContaining({ role: "assistant" }),
    ]);
  });

  it.each([
    ["a refusal", () => reply([], "refusal")],
    ["an answer that was cut off", () => reply([{ text: "verdict: no\nNo. Your" }], "max_tokens")],
    [
      "a refused key",
      () =>
        Response.json({ type: "error", error: { type: "authentication_error" } }, { status: 401 }),
    ],
  ])("ends with a failure after %s", async (_, answer) => {
    claudeSays(answer());
    const events = await eventsOf(await post(backend(), "/ask", question()));
    expect(events.at(-1)).toEqual({ type: "failed" });
  });

  it("does nothing without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const sent = claudeSays();
    expect((await post(backend(), "/ask", question())).status).toBe(503);
    expect(sent).toEqual([]);
  });

  it.each([
    ["text that is not JSON", "{", 400],
    ["an empty question", question({ question: "  " }), 400],
    ["a long question", question({ question: "a".repeat(601) }), 400],
    ["a damaged tank", question({ tank: `${TANK}x` }), 400],
    [
      "too many earlier questions",
      question({ history: Array.from({ length: 5 }, () => ({ question: "a", answer: "b" })) }),
      400,
    ],
    ["a huge body", " ".repeat(60_000), 413],
  ])("turns away %s", async (_, body, status) => {
    const sent = claudeSays();
    expect((await post(backend(), "/ask", body)).status).toBe(status);
    expect(sent).toEqual([]);
  });

  it("stops a client that asks too often", async () => {
    const t = backend();
    for (let i = 0; i < LIMITS.ask.client.count; i += 1) {
      claudeSays(reply([{ text: ANSWER }], "end_turn"));
      const response = await post(t, "/ask", question());
      expect(response.status).toBe(200);
      await response.text();
    }
    const response = await post(t, "/ask", question());
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(3500);
  });

  it("answers the question that browsers send first", async () => {
    const response = await backend().fetch("/ask", { method: "OPTIONS" });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
  });
});

describe("limits", () => {
  const spend = (t: Backend, client: string): Promise<number> =>
    t.mutation(internal.limits.spend, { purpose: "ask", client });

  it("counts clients apart, opens again after the hour and caps everyone together", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00Z"), toFake: ["Date"] });
    const t = backend();
    const { client, everyone } = LIMITS.ask;
    for (let i = 0; i < client.count; i += 1) expect(await spend(t, "a")).toBe(0);
    expect(await spend(t, "a")).toBe(3600);
    expect(await spend(t, "b")).toBe(0);
    vi.advanceTimersByTime(client.windowMs);
    expect(await spend(t, "a")).toBe(0);
    for (let i = client.count + 2; i < everyone.count; i += 1)
      expect(await spend(t, `client ${i}`)).toBe(0);
    expect(await spend(t, "one more")).toBeGreaterThan(3600);
    vi.useRealTimers();
  });

  it("forgets clients after a day", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00Z"), toFake: ["Date"] });
    const t = backend();
    await spend(t, "a");
    vi.advanceTimersByTime(86_400_001);
    await spend(t, "b");
    await t.mutation(internal.limits.clear, {});
    const keys = await t.run(async (ctx) =>
      (await ctx.db.query("usage").take(10)).map((u) => u.key),
    );
    expect(keys.toSorted()).toEqual(["ask:b", "ask:everyone"]);
    vi.useRealTimers();
  });
});

describe("/share", () => {
  it("gives the same tank the same short code, and finds it again", async () => {
    const t = backend();
    const first = (await (await post(t, "/share", { tank: TANK })).json()) as { code: string };
    const second = (await (await post(t, "/share", { tank: TANK })).json()) as { code: string };
    expect(first.code).toMatch(/^[a-z2-9]{8}$/);
    expect(second.code).toBe(first.code);
    const found = await t.fetch(`/share?code=${first.code}`);
    expect(await found.json()).toEqual({ tank: TANK });
  });

  it("gives a longer code when two tanks start with the same letters", async () => {
    const t = backend();
    const create = (tank: string, digest: string): Promise<string> =>
      t.mutation(internal.shares.create, { tank, digest });
    expect(await create("one", "aaaaaaaabbbb")).toBe("aaaaaaaa");
    expect(await create("two", "aaaaaaaacccc")).toBe("aaaaaaaac");
    expect(await create("one", "aaaaaaaabbbb")).toBe("aaaaaaaa");
  });

  it("keeps nothing but tanks, and says when a code is unknown", async () => {
    const t = backend();
    expect((await post(t, "/share", { tank: "hello" })).status).toBe(400);
    expect((await post(t, "/share", { tank: "a".repeat(30_000) })).status).toBe(413);
    expect((await t.fetch("/share?code=abcdefgh")).status).toBe(404);
    expect((await t.fetch("/share")).status).toBe(404);
  });
});

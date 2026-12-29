import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { askRequest, deskRequest } from "../src/advisor/wire";
import type { AskEvent, AskRequest } from "../src/advisor/wire";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { deskFrom } from "./lib/desk";
import { INSTRUCTIONS, messagesFor } from "./lib/prompt";
import type { Desk } from "./lib/toolkit";
import { TOOLS } from "./lib/tools";
import type { ToolName } from "./lib/tools";
import { clientOf, cors, readBody, refuse, tooMany } from "./lib/web";

const MODEL = "claude-opus-5-6";
/** Includes the thinking, which is never shown. */
const MAX_TOKENS = 16_000;
/** Rounds of lookups before the built-in answer has to do. */
const MAX_ROUNDS = 6;
const BODY_LIMIT = 50_000;

type Send = (event: AskEvent) => void;

/** Lets Claude look things up until it has an answer, and passes the text on while it is written. */
async function writeAnswer(
  ctx: ActionCtx,
  asked: AskRequest,
  desk: Desk,
  apiKey: string,
  send: Send,
  signal: AbortSignal,
): Promise<void> {
  const deskJson = JSON.stringify(deskRequest.parse(asked));
  const read = new Set<string>();
  const tools = (Object.keys(TOOLS) as ToolName[]).map((name) =>
    betaZodTool({
      name,
      description: TOOLS[name].description,
      inputSchema: TOOLS[name].input,
      eager_input_streaming: true,
      run: async (input) => {
        const { text, records } = await ctx.runAction(internal.library.use, {
          tool: name,
          input: JSON.stringify(input),
          desk: deskJson,
        });
        for (const record of records) read.add(record);
        return text;
      },
    }),
  );

  const rounds = new Anthropic({ apiKey }).beta.messages.toolRunner(
    {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      max_iterations: MAX_ROUNDS,
      output_config: { effort: "medium" },
      // If a safety check declines a harmless question, another Claude model answers it in the same request.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      // A message thread can skip the fallback models.
      thread: false,
      cache_control: { type: "ephemeral" },
      system: [{ type: "text", text: INSTRUCTIONS, cache_control: { type: "ephemeral" } }],
      tools,
      messages: messagesFor(asked, desk, new Date()),
      stream: true,
    },
    { signal },
  );

  let stopped: string | null = null;
  for await (const round of rounds) {
    if (stopped !== null) send({ type: "clear" });
    for await (const event of round) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta")
        send({ type: "text", text: event.delta.text });
    }
    stopped = (await round.finalMessage()).stop_reason;
  }
  if (stopped === "end_turn") send({ type: "done", read: [...read] });
  else throw new Error(`Claude stopped before the end of its answer: ${stopped}`);
}

/** Sends one event per line. Stops the work when the reader goes away. */
function eventStream(work: (send: Send, signal: AbortSignal) => Promise<void>): ReadableStream {
  const reader = new AbortController();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send: Send = (event) => {
        if (!reader.signal.aborted)
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await work(send, reader.signal);
      } catch (cause) {
        if (!reader.signal.aborted) console.error("No answer from Claude.", cause);
        send({ type: "failed" });
      }
      if (!reader.signal.aborted) controller.close();
    },
    cancel: () => reader.abort(),
  });
}

/** POST /ask. The app falls back to its built-in answers on anything but a finished stream. */
export const ask = httpAction(async (ctx, request) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return refuse("not-configured");
  const received = await readBody(request, BODY_LIMIT);
  if ("refusal" in received) return received.refusal;
  const asked = askRequest.safeParse(received.body);
  const desk = asked.success ? deskFrom(asked.data) : null;
  if (!asked.success || !desk) return refuse("not-understood");

  const wait = await ctx.runMutation(internal.limits.spend, {
    purpose: "ask",
    client: await clientOf(ctx),
  });
  if (wait > 0) return tooMany(wait);

  const events = eventStream((send, signal) =>
    writeAnswer(ctx, asked.data, desk, apiKey, send, signal),
  );
  return new Response(events, {
    headers: {
      ...cors(),
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
});

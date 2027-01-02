import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Answer, AskOptions, Turn } from "../../advisor";
import { fixtureKb, PARAMETERS, runningTank } from "../../domain/planning.fixtures";
import { useApp } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { applyChange, askAbout, clearThread, stopAnswer, undoChange } from "./history";
import type { Entry } from "./history";
import type { Advisor } from "./useAdvisor";

/** The history is read back from storage, which checks at the same time that it survives a reload. */
const { stored } = vi.hoisted(() => {
  const items = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
  vi.stubGlobal("window", { localStorage });
  return { stored: items };
});

interface Asked {
  question: string;
  history: readonly Turn[];
  options: AskOptions;
  resolve: (answer: Answer) => void;
  reject: (cause: Error) => void;
}
const asked: Asked[] = [];

const ask: Advisor["ask"] = (question, _design, _kb, history, options) =>
  new Promise((resolve, reject) => {
    asked.push({ question, history: history ?? [], options: options ?? {}, resolve, reject });
  });

const kb = fixtureKb(PARAMETERS);
const answer = (headline: string, by: Answer["by"] = "claude"): Answer => ({
  verdict: "yes",
  headline,
  reasons: [],
  actions: [],
  facts: [],
  sources: [],
  followUps: [],
  topic: { intent: "add", animals: [], plants: [], materials: [], problems: [], question: "" },
  by,
});

function thread(tankId: string): Entry[] {
  const saved: { state: { threads: Record<string, Entry[]> } } = JSON.parse(
    stored.get("waterline-ask") ?? '{"state":{"threads":{}}}',
  );
  return saved.state.threads[tankId] ?? [];
}
const latest = (): Asked => {
  const last = asked.at(-1);
  if (!last) throw new Error("Nothing was asked.");
  return last;
};
/** Lets the promise callbacks run. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

let tank: TankDesign;
let run = 0;

beforeEach(() => {
  tank = runningTank({ id: `tank-${(run += 1)}` });
  useApp.setState({ designs: { [tank.id]: tank }, activeId: tank.id });
  asked.length = 0;
});

describe("asking", () => {
  it("keeps no copy of the diary, which would outlive a deleted note", async () => {
    const text = "One neon tetra died";
    const diary: TankDesign["diary"] = [
      { id: "n", at: "2026-05-19T10:00:00.000Z", kind: "death", text },
    ];
    askAbout({ ...tank, diary }, "Why?", kb, ask);
    latest().resolve(answer("Check the water."));
    await settle();
    expect(thread(tank.id)).toHaveLength(1);
    expect(stored.get("waterline-ask")).not.toContain(text);
  });

  it("files the answer and passes it on with the next question", async () => {
    askAbout(tank, "First?", kb, ask);
    latest().resolve(answer("One."));
    await settle();
    expect(thread(tank.id)).toMatchObject([{ question: "First?", outcome: "answered" }]);

    askAbout(tank, "Second?", kb, ask);
    expect(latest().history.map((turn) => turn.answer.headline)).toEqual(["One."]);
  });

  it("saves the tank as well, so that its questions are found again after a reload", () => {
    stored.delete("waterline");
    askAbout(tank, "Here?", kb, ask);
    expect(stored.get("waterline")).toContain(tank.id);
  });

  it("keeps what was written when it is stopped, and ignores what comes later", async () => {
    askAbout(tank, "Slow?", kb, ask);
    const { options, resolve } = latest();
    options.onProgress?.(answer("Half"));
    stopAnswer(tank.id);
    options.onProgress?.(answer("Half and more"));
    resolve(answer("Whole."));
    await settle();
    expect(options.signal?.aborted).toBe(true);
    expect(thread(tank.id)).toHaveLength(1);
    expect(thread(tank.id)[0]).toMatchObject({ outcome: "stopped", answer: { headline: "Half" } });
  });

  it("keeps the built-in answer whole when Claude is not waited for", () => {
    askAbout(tank, "Gasping?", kb, ask);
    latest().options.onProgress?.(answer("Add air now.", "local"));
    stopAnswer(tank.id);
    expect(thread(tank.id)).toMatchObject([
      { outcome: "answered", answer: { headline: "Add air now." } },
    ]);
  });

  it("goes on when the browser refuses to store the answer", async () => {
    const full = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    askAbout(tank, "First?", kb, ask);
    latest().resolve(answer("One."));
    await settle();
    askAbout(tank, "Second?", kb, ask);
    expect(latest().history.map((turn) => turn.answer.headline)).toEqual(["One."]);
    full.mockRestore();
    latest().resolve(answer("Two."));
    await settle();
    expect(thread(tank.id).map((entry) => entry.question)).toEqual(["First?", "Second?"]);
  });

  it("keeps questions that another tab asked, also about a tank this one has not heard of", async () => {
    askAbout(tank, "Here?", kb, ask);
    latest().resolve(answer("Here."));
    await settle();
    const [mine] = thread(tank.id);
    const theirs = { ...mine, id: "theirs", question: "Over there?" };
    stored.set(
      "waterline-ask",
      JSON.stringify({
        state: { threads: { [tank.id]: [mine, theirs], elsewhere: [theirs] } },
        version: 1,
      }),
    );
    askAbout(tank, "And now?", kb, ask);
    latest().resolve(answer("Now."));
    await settle();
    expect(thread(tank.id).map((entry) => entry.question)).toEqual([
      "Here?",
      "Over there?",
      "And now?",
    ]);
    expect(thread("elsewhere")).toHaveLength(1);
  });

  it("files a question that went wrong without an answer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    askAbout(tank, "Broken?", kb, ask);
    latest().reject(new Error("no"));
    await settle();
    expect(thread(tank.id)).toMatchObject([{ outcome: "failed", answer: null }]);
    log.mockRestore();
  });

  it("keeps the threads of two tanks apart", async () => {
    const other = runningTank({ id: `other-${run}` });
    useApp.setState((s) => ({ designs: { ...s.designs, [other.id]: other } }));
    askAbout(tank, "Here?", kb, ask);
    const here = latest();
    askAbout(other, "There?", kb, ask);
    latest().resolve(answer("There."));
    here.resolve(answer("Here."));
    await settle();
    expect(thread(tank.id).map((e) => e.answer?.headline)).toEqual(["Here."]);
    expect(thread(other.id).map((e) => e.answer?.headline)).toEqual(["There."]);
  });
});

describe("acting on an answer", () => {
  it("changes the tank and takes the change back", async () => {
    const id = askAbout(tank, "Warmer?", kb, ask);
    latest().resolve(answer("Yes."));
    await settle();

    applyChange(id, 0, { label: "Warmer", type: "set-temperature", tempC: 27 });
    expect(useApp.getState().active().water.tempC).toBe(27);
    expect(Object.keys(thread(tank.id)[0].applied)).toEqual(["0"]);

    undoChange(id, 0);
    expect(useApp.getState().active().water).toEqual(tank.water);
    expect(thread(tank.id)[0].applied).toEqual({});
  });
});

describe("clearing", () => {
  it("can be taken back, ahead of anything asked since", async () => {
    askAbout(tank, "Old?", kb, ask);
    latest().resolve(answer("Old."));
    await settle();
    const restore = clearThread(tank.id);
    expect(thread(tank.id)).toEqual([]);

    askAbout(tank, "New?", kb, ask);
    latest().resolve(answer("New."));
    await settle();
    restore();
    expect(thread(tank.id).map((entry) => entry.question)).toEqual(["Old?", "New?"]);
  });
});

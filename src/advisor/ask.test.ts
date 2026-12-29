import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import { ask } from "./index";
import type { RemoteQuestion } from "./remote";
import type { Answer } from "./types";

/** Claude, who says nothing until the test does. */
const claude: { asked: RemoteQuestion; answer: (answer: Answer | null) => void }[] = [];
vi.mock("./remote", () => ({
  answerRemotely: (asked: RemoteQuestion) =>
    new Promise<Answer | null>((answer) => void claude.push({ asked, answer })),
}));

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function question(text: string) {
  const seen: Answer[] = [];
  const answer = ask(text, communityTank(), desk.kb, [], { onProgress: (a) => void seen.push(a) });
  // The ear is there already, and Claude is asked right after.
  await vi.advanceTimersByTimeAsync(0);
  return { seen, answer, claude: claude.at(-1)! };
}
const written = (local: Answer, headline: string): Answer => ({ ...local, headline, by: "claude" });

const URGENT = "my fish are gasping at the surface";
const CALM = "can i add 6 honey gourami";

describe("while Claude is silent", () => {
  it("shows an urgent built-in answer at once", async () => {
    const { seen } = await question(URGENT);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toMatchObject([{ by: "local", severity: "stop" }]);
  });

  it("shows any other after a few seconds", async () => {
    const { seen } = await question(CALM);
    await vi.advanceTimersByTimeAsync(2000);
    expect(seen).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toMatchObject([{ by: "local" }]);
  });
});

describe("when Claude answers", () => {
  it("shows the answer as it grows, and not the built-in one", async () => {
    const { seen, answer, claude: remote } = await question(CALM);
    remote.asked.onProgress?.(written(remote.asked.local, "Yes, six"));
    await vi.advanceTimersByTimeAsync(10_000);
    remote.asked.onProgress?.(written(remote.asked.local, "Yes, six fit."));
    remote.answer(written(remote.asked.local, "Yes, six fit."));
    expect((await answer).headline).toBe("Yes, six fit.");
    expect(seen.map((a) => a.by)).toEqual(["claude", "claude"]);
  });

  it("does not trade a complete built-in answer for half of another", async () => {
    const { seen, answer, claude: remote } = await question(URGENT);
    await vi.advanceTimersByTimeAsync(0);
    remote.asked.onProgress?.(written(remote.asked.local, "Point the"));
    expect(seen.map((a) => a.by)).toEqual(["local"]);
    remote.answer(written(remote.asked.local, "Point the filter outlet up now."));
    expect((await answer).by).toBe("claude");
  });

  it("falls back to the built-in answer", async () => {
    const { answer, claude: remote } = await question(CALM);
    remote.answer(null);
    expect((await answer).by).toBe("local");
  });
});

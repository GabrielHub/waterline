import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

const session = new Map<string, string>();
const sessionStorage = {
  getItem: (key: string) => session.get(key) ?? null,
  setItem: (key: string, value: string) => void session.set(key, value),
};
/** As after a reload: the store is made anew and only the storage of the tab is left. */
const load = async () => {
  vi.resetModules();
  return import("./store");
};

beforeEach(() => {
  session.clear();
  vi.stubGlobal("window", Object.assign(Object.create(globalThis), { sessionStorage }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test("questions about the plan are still open after a reload in the middle of decorating", async () => {
  const before = await load();
  const placed = [{ id: "a", kind: "plant" as const, asset: "java-fern" }];
  before.useTank.setState({ decorating: true, placedIn: "tank", placed });
  const { useTank } = await load();
  expect(useTank.getState()).toMatchObject({
    decorating: false,
    asking: true,
    placedIn: "tank",
    placed,
  });
});

test("a damaged note in the storage is ignored", async () => {
  for (const note of ["{", "null", "[]", '{"placed":3}']) {
    session.set("waterline-open", note);
    expect((await load()).useTank.getState().placed).toEqual([]);
  }
});

test("the sleep timer runs on when another page is opened", async () => {
  const { resetTank, startSleepTimer, useTank } = await load();
  startSleepTimer(30);
  const timer = useTank.getState().sleepTimer;
  expect(timer?.minutes).toBe(30);
  resetTank();
  expect(useTank.getState().sleepTimer).toBe(timer);
  startSleepTimer(0);
  expect(useTank.getState().sleepTimer).toBeNull();
});

test("the timer waits for decorating to end, and is over once it is long past", async () => {
  const { sleepStep } = await load();
  expect(sleepStep(1000, 999, false)).toBe("wait");
  expect(sleepStep(1000, 1000, false)).toBe("sleep");
  expect(sleepStep(1000, 1000, true)).toBe("wait");
  expect(sleepStep(1000, 200_000, false)).toBe("over");
});

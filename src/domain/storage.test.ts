import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { defaultDesign } from "./defaults";
import type { TankDesign, WaterTest } from "./types";

/** Browser storage with room for `limit` characters. */
class FakeStorage {
  readonly items = new Map<string, string>();
  limit = Infinity;
  getItem = (key: string): string | null => this.items.get(key) ?? null;
  removeItem = (key: string): void => void this.items.delete(key);
  setItem = (key: string, value: string): void => {
    const others = [...this.items].reduce((n, [k, v]) => (k === key ? n : n + v.length), 0);
    if (others + value.length > this.limit) throw new DOMException("full", "QuotaExceededError");
    this.items.set(key, value);
  };
}

let storage: FakeStorage;
beforeEach(() => {
  storage = new FakeStorage();
  vi.stubGlobal("window", { localStorage: storage });
});
afterEach(() => vi.unstubAllGlobals());

/** A browser tab: the same code, loaded once more, over the same storage. */
async function openTab() {
  vi.resetModules();
  const { useApp } = await import("./store");
  const { sharedStorage, useUnsaved } = await import("./storage");
  return {
    app: useApp.getState,
    /** What the storage event does in a browser. */
    look: () => void useApp.persist.rehydrate(),
    unsaved: () => useUnsaved.getState().names,
    sharedStorage,
  };
}

let clock = Date.parse("2026-06-15T12:00:00Z");
/** Changes within one millisecond cannot happen by hand. */
const later = (): void => void vi.setSystemTime((clock += 1000));
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());

const tank = (id: string, patch: Partial<TankDesign> = {}): TankDesign => ({
  ...defaultDesign(),
  id,
  name: id,
  livestock: [],
  updatedAt: new Date().toISOString(),
  ...patch,
});
const test1: WaterTest = { id: "t1", at: "2026-06-15T12:00:00.000Z", ph: 7 };
const saved = (): Record<string, TankDesign> =>
  (JSON.parse(storage.getItem("waterline") ?? "") as { state: { designs: never } }).state.designs;

describe("two tabs", () => {
  it("keep each other's tanks, whichever saves last", async () => {
    later();
    const a = await openTab();
    a.app().add(tank("first"));
    const b = await openTab();
    later();
    b.app().add(tank("second"));
    later();
    // Tab a has not heard of the second tank.
    a.app().update({ tests: [test1] });
    expect(Object.keys(saved())).toEqual(expect.arrayContaining(["first", "second"]));
    expect(saved().first.tests).toEqual([test1]);
    expect(a.app().designs.second?.name).toBe("second");
    expect(a.app().activeId).toBe("first");
    b.look();
    expect(b.app().designs.first.tests).toEqual([test1]);
    expect(b.app().activeId).toBe("second");
  });

  it("take the newer of two versions of a tank", async () => {
    const a = await openTab();
    a.app().add(tank("shared"));
    const b = await openTab();
    later();
    a.app().update({ tests: [test1] });
    b.look();
    later();
    b.app().setCount("neon-tetra", 8);
    expect(saved().shared).toMatchObject({
      tests: [test1],
      livestock: [{ speciesId: "neon-tetra", count: 8 }],
    });
  });

  it("keep a deleted tank deleted", async () => {
    const a = await openTab();
    a.app().add(tank("stays"));
    a.app().add(tank("goes"));
    const b = await openTab();
    later();
    b.app().remove("goes");
    later();
    a.app().setPrefs({ temp: "F" });
    expect(Object.keys(saved())).not.toContain("goes");
    expect(Object.keys(a.app().designs)).not.toContain("goes");
    b.look();
    expect(b.app().prefs.temp).toBe("F");
  });

  it("follow an undo, although it brings back an older version", async () => {
    const a = await openTab();
    a.app().add(tank("shared"));
    const before = a.app().active();
    later();
    a.app().setCount("neon-tetra", 8);
    const b = await openTab();
    a.app().add(before);
    b.look();
    expect(b.app().active().livestock).toEqual([]);
  });
});

describe("storage without room", () => {
  const threads = (n: number) =>
    JSON.stringify({
      state: {
        threads: { x: Array.from({ length: n }, (_, i) => ({ id: i, text: "x".repeat(900) })) },
      },
      version: 1,
    });

  it("gives up old questions before a tank", async () => {
    storage.items.set("waterline-ask", threads(40));
    storage.limit = 42_000;
    const a = await openTab();
    a.app().add(tank("mine", { name: "n".repeat(3000) }));
    expect(saved().mine).toBeDefined();
    expect(a.unsaved()).toEqual([]);
    expect(storage.getItem("waterline-ask")).toContain('"id":39');
    expect(storage.getItem("waterline-ask")).not.toContain('"id":0');
  });

  it("goes on in memory, says so, and saves everything once there is room", async () => {
    storage.limit = 100;
    const a = await openTab();
    a.app().add(tank("mine"));
    expect(a.app().active().name).toBe("mine");
    expect(a.unsaved()).toEqual(["waterline"]);
    const settings = a.sharedStorage<{ sound: boolean }>("settings");
    settings.setItem("settings", { state: { sound: false }, version: 1 });
    storage.items.set("filler", "x".repeat(100));
    settings.setItem("settings", { state: { sound: true }, version: 1 });
    expect(a.unsaved()).toEqual(["waterline", "settings"]);
    storage.limit = Infinity;
    a.app().update({ name: "still here" });
    expect(a.unsaved()).toEqual([]);
    expect(saved().mine.name).toBe("still here");
    // Nobody touches a setting again only because there is room now.
    expect(storage.getItem("settings")).toContain('"sound":true');
  });

  it("keeps what another tab saved while there was none", async () => {
    const a = await openTab();
    a.app().add(tank("mine"));
    a.app().add(tank("shared"));
    const b = await openTab();
    later();
    storage.limit = 100;
    a.app().setActive("mine");
    a.app().update({ name: "renamed" });
    storage.limit = Infinity;
    later();
    b.app().setCount("neon-tetra", 8);
    a.look();
    later();
    // Room for something else lets the waiting save go first.
    a.sharedStorage<{ sound: boolean }>("settings").setItem("settings", {
      state: { sound: true },
      version: 1,
    });
    expect(saved().mine.name).toBe("renamed");
    expect(saved().shared.livestock).toEqual([{ speciesId: "neon-tetra", count: 8 }]);
  });
});

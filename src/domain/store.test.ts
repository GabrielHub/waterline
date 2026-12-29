import { afterEach, expect, it, vi } from "vite-plus/test";
import { defaultDesign } from "./defaults";
import type { TankDesign } from "./types";

const saved = new Map<string, string>();
const storage = {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => void saved.set(key, value),
  removeItem: (key: string) => void saved.delete(key),
};
const soil = "ada-aqua-soil-amazonia";
const old = (id: string): TankDesign => ({ ...defaultDesign(), id, substrateId: "aqua-soil" });

/** The store reads the browser's storage when it is first loaded, so each test loads a fresh copy. */
async function freshStore() {
  vi.stubGlobal("window", { localStorage: storage });
  vi.stubGlobal("localStorage", storage);
  vi.resetModules();
  return (await import("./store")).useApp;
}

afterEach(() => {
  saved.clear();
  vi.unstubAllGlobals();
});

it("gives a saved tank a substrate that exists", async () => {
  const designs = { a: old("a"), b: { ...old("b"), substrateId: "play-sand" } };
  saved.set("waterline", JSON.stringify({ state: { designs, activeId: "b" }, version: 1 }));
  const app = (await freshStore()).getState();
  expect(app.activeId).toBe("b");
  expect(app.designs.a.substrateId).toBe(soil);
  expect(app.designs.a.scene.substrate.asset).toBe("aqua-soil");
  expect(app.designs.b.substrateId).toBe("play-sand");
  // What an older save lacks comes from the defaults.
  expect(app.prefs.currency).toBe("USD");
});

it("does the same for a tank from a file, and for a change", async () => {
  const useApp = await freshStore();
  useApp.getState().add(old("file"));
  expect(useApp.getState().active().substrateId).toBe(soil);
  useApp.getState().update({ substrateId: "river-gravel" });
  expect(useApp.getState().active().substrateId).toBe("natural-gravel-fine");
});

it("keeps which water values were measured", async () => {
  const design = old("a");
  const water = { ...design.water, measured: ["ph" as const] };
  (await freshStore()).getState().add({ ...design, water });
  expect((await freshStore()).getState().designs.a.water).toEqual(water);
});

it("forgets that an animal is watched once it has left the tank", async () => {
  const useApp = await freshStore();
  const watching = [{ id: "pushy:betta:cherry-barb:ember-tetra", severity: "note" as const }];
  const livestock = ["betta", "cherry-barb", "ember-tetra"].map((id) => ({
    speciesId: id,
    count: 1,
  }));
  useApp.getState().add({ ...old("a"), livestock });
  useApp.getState().update({ watching });
  expect(useApp.getState().active().watching).toEqual(watching);
  useApp.getState().setCount("cherry-barb", 0);
  expect(useApp.getState().active().watching).toEqual([
    { id: "pushy:betta:ember-tetra", severity: "note" },
  ]);
  useApp.getState().update({ livestock: [] });
  expect(useApp.getState().active().watching).toEqual([]);
});

it("opens the tank that this tab showed, whatever another tab chose since", async () => {
  const session = new Map<string, string>();
  const openTab = async (own: Map<string, string>) => {
    vi.stubGlobal("window", {
      localStorage: storage,
      sessionStorage: {
        getItem: (key: string) => own.get(key) ?? null,
        setItem: (key: string, value: string) => void own.set(key, value),
      },
    });
    vi.resetModules();
    return (await import("./store")).useApp.getState;
  };
  const app = await openTab(session);
  app().add(old("a"));
  app().add(old("b"));
  (await openTab(new Map()))().setActive("a");
  expect((await openTab(session))().activeId).toBe("b");
  expect((await openTab(new Map()))().activeId).toBe("a");
});

it("tells two tanks with the same name apart, but not one from itself or from the sample", async () => {
  const useApp = await freshStore();
  const { add, active, remove } = useApp.getState();
  const { id, name: sample } = active();
  expect(add({ ...old("a"), name: sample })).toBe(sample);
  remove(id);
  expect(add({ ...old("b"), name: sample })).toBe(`${sample} (2)`);
  expect(useApp.getState().active().name).toBe(`${sample} (2)`);
  expect(add({ ...old("a"), name: sample })).toBe(sample);
});

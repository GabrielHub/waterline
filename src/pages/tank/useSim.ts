import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { useKb } from "../../data";
import { useDesign } from "../../domain/store";
import type { TankDesign } from "../../domain/types";
import { useReducedMotion, useUi } from "../../ui";
import { useLatest } from "../../ui/hooks";
import type { SimController, Tool } from "../../sim/api";
import { conditionsOf, bestLook } from "./conditions";
import { rest, start, wake } from "./held";
import type { Held } from "./held";
import { melt } from "./melt";
import { advance } from "./progress";
import { canShowTank, loadSim, savesData } from "./startSim";
import {
  changeScene,
  resetTank,
  setCamera,
  takeItems,
  toolFor,
  useTank,
  useTankPrefs,
} from "./store";

/** Tools that Enter uses in the middle of the picture. */
const IN_HAND: ReadonlySet<Tool["type"]> = new Set(["feed", "ink", "touch"]);

/** Pointer travel in CSS pixels that still counts as a tap, as in the simulator. */
const TAP_PX = 6;

function connect(sim: SimController, designNow: () => TankDesign): () => void {
  const set = useTank.setState;
  const off = [
    sim.on("progress", (event) =>
      set((s) => ({ loading: advance(s.loading, event, designNow()) })),
    ),
    sim.on("select", (selection) => set({ selection })),
    sim.on("items", takeItems),
    sim.on("sculpt", (sculpt) =>
      changeScene(({ substrate }) => ({ substrate: { ...substrate, sculpt } })),
    ),
    sim.on("missing", (missing) => set({ missing })),
    sim.on("follow", (target) => {
      if (target) set({ followed: target.speciesId });
      // The animal is gone, so the simulator went back to the outside view by itself.
      else if (useTank.getState().camera === "follow") set({ followed: null, camera: "orbit" });
    }),
  ];
  return () => {
    for (const stop of off) stop();
  };
}

/** Tells taps on an animal apart from the pointer passing over it: the simulator reports both the same way. */
function watchAnimals(sim: SimController, stage: HTMLElement): () => void {
  let tapped = false;
  let travel = 0;
  let from: { x: number; y: number } | null = null;
  const signal = new AbortController();
  const listen = (
    type: "pointerdown" | "pointermove" | "pointerup",
    fn: (e: PointerEvent) => void,
    capture: boolean,
  ) => stage.addEventListener(type, fn, { capture, signal: signal.signal });

  listen(
    "pointerdown",
    (e) => {
      from = { x: e.clientX, y: e.clientY };
      travel = 0;
    },
    true,
  );
  listen(
    "pointermove",
    (e) => {
      if (!from) return;
      travel += Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y);
      from = { x: e.clientX, y: e.clientY };
    },
    true,
  );
  // Capture runs before the simulator handles the event, bubbling runs after it.
  listen(
    "pointerup",
    () => {
      tapped = travel < TAP_PX;
      from = null;
    },
    true,
  );
  listen(
    "pointerup",
    () => {
      tapped = false;
    },
    false,
  );

  const off = sim.on("fish", (info) => {
    const { picked, camera } = useTank.getState();
    if (tapped) useTank.setState({ picked: info, hovered: null });
    else if (info && picked?.instance === info.instance) useTank.setState({ picked: info });
    else useTank.setState({ hovered: camera === "follow" && !info ? null : info });
  });
  return () => {
    off();
    signal.abort();
  };
}

/** Creates the simulator in `stage` and keeps it in step with the design, the settings and the chosen tool. */
export function useSim(stage: RefObject<HTMLDivElement | null>, label: string): void {
  const design = useDesign();
  const kb = useKb();
  const find = useCallback((id: string) => kb?.speciesById.get(id), [kb]);
  const latest = useLatest({ design, find });
  const sim = useTank((s) => s.sim);
  const quality = useUi((s) => s.quality);
  const calm = useReducedMotion();
  const real = useTankPrefs((s) => s.realConditions);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const waits = useTankPrefs((s) => !s.loadAnyway) && savesData();

  // Before the first paint: a tank that is still there from the last visit is behind the water at once.
  useLayoutEffect(() => {
    const host = stage.current;
    if (!host) return;
    if (waits) {
      useTank.setState({ phase: "data-saver" });
      return resetTank;
    }
    useTank.setState({ phase: "loading" });
    let live = true;
    let stop = () => {};
    const show = (held: Held) => {
      const { sim: made, canvas: el } = held;
      const { design: now, find } = latest.current;
      host.append(el);
      held.onChange = () =>
        useTank.setState({ phase: held.lost ? "lost" : held.ready ? "ready" : "loading" });
      const disconnect = connect(made, () => latest.current.design);
      const unwatch = watchAnimals(made, host);
      made.setPaused(false);
      if (held.ready && held.tankId !== now.id) {
        // Another tank than last time. The water stays until it stands.
        held.ready = false;
        made.setDesign(now, find);
        void made.built?.().then(() => {
          held.ready = true;
          held.onChange();
        });
      }
      held.onChange();
      canvas.current = el;
      useTank.setState({ sim: made });
      stop = () => {
        held.tankId = latest.current.design.id;
        disconnect();
        unwatch();
        canvas.current = null;
        rest(held);
        el.remove();
        // The next page is put into the document right after this. In between, development starts this one again.
        if (held.ready && !held.lost)
          queueMicrotask(() => {
            if (!el.isConnected) melt(el);
          });
      };
    };

    const held = wake();
    if (held) show(held);
    else if (!canShowTank()) useTank.setState({ phase: "no-webgl" });
    else
      loadSim()
        .then((create) => {
          if (live) show(start(create));
        })
        .catch((cause: unknown) => {
          console.error("The 3D tank did not start.", cause);
          if (live) useTank.setState({ phase: "failed" });
        });
    return () => {
      live = false;
      stop();
      resetTank();
    };
  }, [stage, latest, waits]);

  // A new piece is announced as selected when it has landed. A key that is meant for it finds it before that, because
  // this listens ahead of the shortcuts, which are set up after it.
  useEffect(() => {
    const onKeyDown = () => useTank.getState().sim?.hurry();
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  useEffect(() => {
    canvas.current?.setAttribute("aria-label", label);
  }, [sim, label]);

  // The first call may come before the knowledge base: scenery loads meanwhile and the animals follow.
  useEffect(() => {
    sim?.setDesign(design, find);
  }, [sim, design, find]);

  useEffect(() => sim?.setQuality(quality), [sim, quality]);
  useEffect(() => sim?.setReducedMotion(calm), [sim, calm]);

  useEffect(() => {
    if (!sim) return;
    let last = "";
    let hand: Tool["type"] = "none";
    const sync = () => {
      const tool = toolFor(useTank.getState(), useTankPrefs.getState());
      const key = JSON.stringify(tool);
      if (key === last) return;
      last = key;
      const same = tool.type === hand;
      hand = tool.type;
      sim.setTool(tool);
      // What was chosen with the keyboard is used with the keyboard as well, and that works in the picture. Only the
      // arrow keys stay where they are, on their way through the kinds of food or the colours of ink.
      const choosing = same && document.activeElement?.matches(":focus-visible");
      if (hand === "place" || (IN_HAND.has(hand) && !choosing))
        canvas.current?.focus({ preventScroll: true });
    };
    sync();
    const off = [useTank.subscribe(sync), useTankPrefs.subscribe(sync)];
    return () => {
      for (const stop of off) stop();
    };
  }, [sim]);

  const { tannins } = design.scene;
  // Only what the forecast reads. Moving a plant must not run ninety days of chemistry again.
  const { status, startedAt, tests, tank, water, equipment, livestock, plants, plantLevel } =
    design;
  useEffect(() => {
    if (!sim) return;
    const look = real && kb ? conditionsOf(latest.current.design, kb)?.look : null;
    sim.setWater(look ?? bestLook(tannins));
  }, [
    sim,
    kb,
    real,
    tannins,
    latest,
    status,
    startedAt,
    tests,
    tank,
    water,
    equipment,
    livestock,
    plants,
    plantLevel,
  ]);

  // Another tank was opened from the top bar: whatever was selected belongs to the old one.
  const id = design.id;
  const shown = useRef(id);
  useEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    sim?.select(null);
    useTank.setState({
      picked: null,
      hovered: null,
      placing: null,
      sculpting: null,
      panel: "none",
    });
    if (useTank.getState().camera === "follow") setCamera("orbit");
  }, [id, sim]);
}

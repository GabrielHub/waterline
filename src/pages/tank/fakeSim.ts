import type { Species } from "../../data/schema";
import type { PlacedItem, TankDesign } from "../../domain/types";
import type { SimController, SimEvents, Tool } from "../../sim/api";

/**
 * A flat stand-in for the simulator, for working on the interface without the 3D engine. Development only:
 * open the page with ?sim=fake. It draws the tank from the front and answers every call of the contract.
 */

type Handlers = { [K in keyof SimEvents]: Set<(data: SimEvents[K]) => void> };

const HUE: Record<PlacedItem["kind"], string> = {
  plant: "#4d8a57",
  hardscape: "#7b7f80",
  decor: "#b9ad97",
  equipment: "#39474a",
};
const SIZE_M = 0.09;
const START_MS = 900;

export function createFakeSim(canvas: HTMLCanvasElement): SimController {
  const handlers: Handlers = {
    progress: new Set(),
    ready: new Set(),
    select: new Set(),
    items: new Set(),
    sculpt: new Set(),
    fish: new Set(),
    follow: new Set(),
    stats: new Set(),
    missing: new Set(),
    ambience: new Set(),
    impact: new Set(),
    touch: new Set(),
  };
  const emit = <K extends keyof SimEvents>(event: K, data: SimEvents[K]): void => {
    for (const fn of handlers[event] as Set<(value: SimEvents[K]) => void>) fn(data);
  };

  let design: TankDesign | null = null;
  let species: (id: string) => Species | undefined = () => undefined;
  let items: PlacedItem[] = [];
  let tool: Tool = { type: "none" };
  let selected: string | null = null;
  let lamp = true;
  let paused = false;
  let ready = false;
  let drag: { id: string; dx: number; dy: number; moved: boolean } | null = null;
  let hovering = false;
  let frame = 0;
  const signal = new AbortController();

  /** Pixels per metre and the left end of the tank floor. */
  const view = () => {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const tank = design?.tank ?? { lengthCm: 90, heightCm: 45 };
    const k = Math.min((w * 0.82) / tank.lengthCm, (h * 0.52) / tank.heightCm) * 100;
    return {
      k,
      x: w / 2,
      floor: h / 2 + (tank.heightCm / 200) * k,
      length: tank.lengthCm / 100,
      height: tank.heightCm / 100,
    };
  };
  const spot = (item: PlacedItem): [number, number, number] => {
    const { k, x, floor } = view();
    const r = SIZE_M * item.scale * k * 0.5;
    return [x + item.x * k, floor - (0.05 + item.y) * k + item.z * k * 0.12 - r, r];
  };
  const animals = () =>
    (design?.livestock ?? []).flatMap((row) =>
      species(row.speciesId) ? Array.from({ length: row.count }, () => row.speciesId) : [],
    );
  const swim = (n: number, t: number): [number, number] => {
    const { k, x, floor, length, height } = view();
    const phase = n * 1.7 + t * (0.12 + (n % 5) * 0.02);
    return [
      x + Math.sin(phase) * length * 0.42 * k,
      floor - (0.16 + ((n * 0.37) % 1) * (height - 0.24)) * k + Math.sin(phase * 2.3) * 6,
    ];
  };

  const announce = () => {
    const item = items.find((i) => i.id === selected);
    if (!item) return emit("select", null);
    const [x, y] = spot(item);
    emit("select", { item, screen: [x, y] });
  };
  const change = (next: PlacedItem[]) => {
    items = next;
    emit("items", items);
    announce();
  };
  const hit = (x: number, y: number) =>
    items.findLast((item) => {
      const [cx, cy, r] = spot(item);
      return Math.hypot(cx - x, cy - y) < r + 6;
    });
  const animalAt = (x: number, y: number) => {
    const all = animals();
    const n = all.findIndex((_, i) => {
      const [fx, fy] = swim(i, performance.now() / 1000);
      return Math.hypot(fx - x, fy - y) < 18;
    });
    if (n < 0) return null;
    return {
      instance: n,
      speciesId: all[n],
      mood: "exploring",
      hunger: (n % 7) / 6,
      screen: swim(n, performance.now() / 1000),
    };
  };

  const on = (type: "pointerdown" | "pointermove" | "pointerup", fn: (e: PointerEvent) => void) =>
    canvas.addEventListener(type, fn, { signal: signal.signal });
  on("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (tool.type !== "arrange") return;
    const item = hit(e.offsetX, e.offsetY);
    selected = item?.id ?? null;
    if (item) drag = { id: item.id, dx: e.offsetX, dy: e.offsetY, moved: false };
    announce();
  });
  on("pointermove", (e) => {
    if (drag) {
      const { k } = view();
      const by = drag;
      const [dx, dy] = [e.offsetX - by.dx, e.offsetY - by.dy];
      items = items.map((item) =>
        item.id === by.id ? { ...item, x: item.x + dx / k, z: item.z + dy / k } : item,
      );
      drag = { ...by, dx: e.offsetX, dy: e.offsetY, moved: true };
      announce();
      return;
    }
    if (tool.type !== "none") return;
    const info = animalAt(e.offsetX, e.offsetY);
    if (info || hovering) emit("fish", info);
    hovering = info !== null;
  });
  on("pointerup", (e) => {
    if (drag) {
      if (drag.moved) change(items);
      drag = null;
    } else if (tool.type === "place") {
      const { k, x, length } = view();
      const at = Math.max(-length / 2, Math.min(length / 2, (e.offsetX - x) / k));
      const base = { y: 0, rotY: 0, tiltX: 0, tiltZ: 0, scale: 1 };
      const { kind, asset } = tool;
      change([
        ...items,
        { ...base, id: crypto.randomUUID(), kind, asset, x: at, z: 0, seed: items.length },
      ]);
    } else if (tool.type === "sculpt") {
      emit(
        "sculpt",
        Array.from({ length: 512 }, (_, i) => Math.sin(i / 20)),
      );
    } else if (tool.type === "none") emit("fish", animalAt(e.offsetX, e.offsetY));
  });

  const draw = () => {
    frame = requestAnimationFrame(draw);
    const g = canvas.getContext("2d");
    if (!g || !design || paused) return;
    const ratio = window.devicePixelRatio;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== w * ratio || canvas.height !== h * ratio) {
      canvas.width = w * ratio;
      canvas.height = h * ratio;
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const { k, x, floor, length, height } = view();
    const light = lamp && design.scene.time !== "night" ? 1 : 0.35;
    g.fillStyle = design.scene.time === "day" ? "#c9c4b8" : "#1b1714";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#4a2f20";
    g.fillRect(x - (length / 2 + 0.03) * k, floor, (length + 0.06) * k, h - floor);
    const [left, top] = [x - (length / 2) * k, floor - height * k];
    g.fillStyle = `rgb(${40 * light + design.scene.tannins * 60} ${80 * light} ${84 * light})`;
    g.fillRect(left, top + 8, length * k, height * k - 8);
    g.fillStyle = "#5b4634";
    g.fillRect(left, floor - 0.05 * k, length * k, 0.05 * k);
    for (const item of items.toSorted((a, b) => a.z - b.z)) {
      const [cx, cy, r] = spot(item);
      g.fillStyle = HUE[item.kind];
      g.beginPath();
      g.ellipse(cx, cy, r, r * 1.2, item.tiltZ, 0, 7);
      g.fill();
    }
    animals().forEach((id, n) => {
      const [fx, fy] = swim(n, performance.now() / 1000);
      g.fillStyle = species(id)?.look.primary ?? "#ffffff";
      g.beginPath();
      g.ellipse(fx, fy, 9, 4, 0, 0, 7);
      g.fill();
    });
    g.strokeStyle = "#d9e6e6";
    g.lineWidth = 2;
    g.strokeRect(left, top, length * k, height * k);
  };
  draw();

  const change1 = (patch: (item: PlacedItem) => PlacedItem) =>
    change(items.map((item) => (item.id === selected ? patch(item) : item)));
  const timers = [0.2, 0.4, 0.6, 0.8, 1].map((share) =>
    window.setTimeout(() => {
      emit("progress", { loaded: share * 60, total: 60, label: "seiryu-a" });
      if (share < 1) return;
      ready = true;
      emit("ready", undefined);
      emit("ambience", { surface: 0.4, bubbles: 0.1, underwater: 0 });
    }, share * START_MS),
  );

  return {
    setDesign(next, lookup) {
      design = next;
      species = lookup;
      items = next.scene.items;
    },
    setQuality: () => {},
    setCamera(mode, target) {
      const first = target?.speciesId ?? design?.livestock[0]?.speciesId;
      emit("follow", mode === "follow" && first ? { speciesId: first } : null);
    },
    setTool(next) {
      tool = next;
      if (next.type !== "arrange" && selected) {
        selected = null;
        announce();
      }
      canvas.style.cursor = next.type === "none" ? "grab" : "crosshair";
    },
    select(id) {
      selected = id;
      announce();
    },
    // Nothing falls here, so nothing waits.
    hurry() {},
    transformSelected: (patch) => change1((item) => ({ ...item, ...patch })),
    duplicateSelected() {
      const item = items.find((i) => i.id === selected);
      if (!item) return;
      const copy = { ...item, id: crypto.randomUUID(), x: item.x + 0.05 };
      selected = copy.id;
      change([...items, copy]);
    },
    deleteSelected() {
      const gone = selected;
      selected = null;
      change(items.filter((item) => item.id !== gone));
    },
    setWater: () => {},
    setLamp(next) {
      lamp = next;
    },
    setPaused(next) {
      paused = next;
    },
    setReducedMotion: () => {},
    screenshot: () =>
      new Promise((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The canvas is empty.")))),
      ),
    on(event, fn) {
      const set = handlers[event] as Set<typeof fn>;
      set.add(fn);
      if (event === "ready" && ready) (fn as (data: undefined) => void)(undefined);
      return () => set.delete(fn);
    },
    dispose() {
      cancelAnimationFrame(frame);
      for (const timer of timers) window.clearTimeout(timer);
      signal.abort();
    },
  };
}

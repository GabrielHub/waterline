/**
 * Draws what the animals in src/sim/behaviour do, seen from above and from the front, so motion can be judged by eye.
 *
 *   node scripts/trace-life.ts <out folder> [scene ...]
 *
 * Each scene becomes one PNG: body outlines every half second over a faint path, with speed, turn rate and
 * height plotted underneath for the first few animals. Without scene names it draws all of them.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import type { FixtureId } from "../src/sim/behaviour/fixtures.ts";
import { daylight, entry, openWorld, plantedWorld } from "../src/sim/behaviour/fixtures.ts";
import type { Environment, Food, World } from "../src/sim/behaviour/index.ts";
import { LifeSim } from "../src/sim/behaviour/index.ts";

interface SceneSpec {
  world: World;
  stock: [FixtureId, number][];
  /** Seconds to run before recording, and to record. */
  warm: number;
  seconds: number;
  /** Seconds between body outlines. */
  every?: number;
  drive?: (t: number, env: Environment) => void;
}

const sink = (food: Food[], dt: number, world: World) => {
  for (const f of food) {
    const floor = world.floor(f.x, f.z) + 0.002;
    f.vy = f.y > floor ? -0.025 : 0;
    f.y = Math.max(floor, f.y + f.vy * dt);
  }
};
const flakes = (n: number): Food[] =>
  Array.from({ length: n }, (_, i) => ({
    x: 0.05 + 0.04 * Math.cos(i * 2.4) * Math.sqrt(i / n),
    y: 0.418,
    z: 0.05 + 0.04 * Math.sin(i * 2.4) * Math.sqrt(i / n),
    vx: 0,
    vy: 0,
    vz: 0,
    size: 0.003,
    kind: 0,
    alive: true,
  }));

const planted = plantedWorld();
const wide = openWorld({ halfLength: 0.6, halfWidth: 0.25, waterY: 0.5 });
const scenes: Record<string, SceneSpec> = {
  rummynose: { world: wide, stock: [["rummynose", 20]], warm: 20, seconds: 14 },
  cardinal: { world: planted, stock: [["cardinal", 18]], warm: 20, seconds: 14 },
  "barb-danio": {
    world: planted,
    stock: [
      ["barb", 8],
      ["danio", 8],
    ],
    warm: 20,
    seconds: 8,
    every: 0.4,
  },
  hover: {
    world: planted,
    stock: [
      ["angelfish", 2],
      ["gourami", 2],
      ["betta", 1],
    ],
    warm: 20,
    seconds: 45,
    every: 1,
  },
  cichlid: {
    world: planted,
    stock: [
      ["cichlid", 3],
      ["livebearer", 5],
    ],
    warm: 15,
    seconds: 40,
    every: 0.8,
  },
  bottom: {
    world: planted,
    stock: [
      ["corydoras", 7],
      ["goby", 2],
    ],
    warm: 20,
    seconds: 60,
    every: 1,
  },
  loach: {
    world: planted,
    stock: [["loach", 6]],
    warm: 20,
    seconds: 60,
    every: 0.8,
    drive: (_t, env) => (env.light = 0),
  },
  clingers: {
    world: planted,
    stock: [
      ["otocinclus", 5],
      ["pleco", 1],
    ],
    warm: 10,
    seconds: 120,
    every: 1.5,
    drive: (_t, env) => (env.light = 0.35),
  },
  crawlers: {
    world: planted,
    stock: [
      ["shrimp", 8],
      ["snail", 4],
      ["crab", 2],
    ],
    warm: 10,
    seconds: 120,
    every: 1.5,
  },
  feet: {
    world: planted,
    stock: [
      ["frog", 4],
      ["axolotl", 1],
      ["crayfish", 1],
    ],
    warm: 30,
    seconds: 120,
    every: 1,
  },
  giant: {
    world: openWorld({ halfLength: 0.25, halfWidth: 0.125, waterY: 0.26 }),
    stock: [["oscar", 1]],
    warm: 10,
    seconds: 40,
    every: 1,
  },
  feeding: {
    world: planted,
    stock: [
      ["cardinal", 14],
      ["angelfish", 2],
      ["corydoras", 6],
    ],
    warm: 15,
    seconds: 30,
    every: 0.5,
    drive: (t, env) => {
      if (t === 0) env.food = flakes(40);
      sink(env.food, 1 / 60, planted);
    },
  },
  tap: {
    world: planted,
    stock: [
      ["cardinal", 18],
      ["corydoras", 5],
      ["shrimp", 5],
    ],
    warm: 20,
    seconds: 10,
    every: 0.25,
    drive: (t, env) =>
      (env.pointer = t > 1 && t < 1.2 ? { x: 0, y: 0.2, z: 0.22, strength: 1 } : null),
  },
  night: {
    world: planted,
    stock: [
      ["cardinal", 14],
      ["angelfish", 2],
      ["corydoras", 6],
    ],
    warm: 0,
    seconds: 60,
    every: 1.5,
    drive: (_t, env) => (env.light = 0.05),
  },
};

const PX = 1150;
const esc = (v: number) => v.toFixed(1);

async function draw(name: string, spec: SceneSpec, folder: string): Promise<void> {
  const { world } = spec;
  const life = new LifeSim(world, 11);
  life.setStock(spec.stock.map(([id, n]) => entry(id, n)));
  const env = daylight();
  const dt = 1 / 60;
  for (let t = 0; t < spec.warm; t += dt) life.update(dt, env);

  const scale = PX / (2 * world.halfLength);
  const topH = 2 * world.halfWidth * scale;
  const sideH = world.waterY * scale;
  const paths: string[][] = [];
  const bodies: string[] = [];
  const speed: number[][] = [];
  const turn: number[][] = [];
  const height: number[][] = [];
  const moods = new Map<string, number>();
  const last = new Float32Array(life.count * 3);
  let nextBody = 0;
  let headings = 0;
  let samples = 0;
  const frames = Math.round(spec.seconds / dt);
  for (let n = 0; n < frames; n++) {
    const t = n * dt;
    spec.drive?.(t, env);
    life.update(dt, env);
    let mx = 0;
    let mz = 0;
    for (let i = 0; i < life.count; i++) {
      const k = i * 3;
      const [x, y, z] = [life.position[k], life.position[k + 1], life.position[k + 2]];
      mx += life.forward[k];
      mz += life.forward[k + 2];
      paths[i] ??= ["", ""];
      if (n % 3 === 0) {
        const c = n === 0 ? "M" : "L";
        paths[i][0] +=
          `${c}${esc((x + world.halfLength) * scale)} ${esc((z + world.halfWidth) * scale)}`;
        paths[i][1] +=
          `${c}${esc((x + world.halfLength) * scale)} ${esc((world.waterY - y) * scale)}`;
      }
      if (i % Math.ceil(life.count / 6) === 0) {
        const s = Math.floor(i / Math.ceil(life.count / 6));
        (speed[s] ??= []).push(
          Math.hypot(life.velocity[k], life.velocity[k + 1], life.velocity[k + 2]) / life.size[i],
        );
        const dot =
          life.forward[k] * last[k] +
          life.forward[k + 1] * last[k + 1] +
          life.forward[k + 2] * last[k + 2];
        (turn[s] ??= []).push(n === 0 ? 0 : Math.acos(Math.min(1, dot)) / dt);
        (height[s] ??= []).push((y - world.floor(x, z)) / (world.waterY - world.floor(x, z)));
      }
      if (t >= nextBody) {
        const colour = spec.stock[life.stockIndex[i]]
          ? entry(spec.stock[life.stockIndex[i]][0], 1).species.look.primary
          : "#000";
        const L = life.size[i] * scale;
        const old = (0.18 + (0.6 * n) / frames).toFixed(2);
        const f = [life.forward[k], life.forward[k + 1], life.forward[k + 2]];
        const px = (x + world.halfLength) * scale;
        // A tapered dart, blunt at the head, projected into each view.
        const dart = (cx: number, cy: number, dx: number, dy: number) => {
          const w = 0.11 * L;
          const len = Math.hypot(dx, dy) || 1;
          const [qx, qy] = [(-dy / len) * w, (dx / len) * w];
          return `<path d="M${esc(cx + dx * L * 0.5)} ${esc(cy + dy * L * 0.5)}L${esc(cx + dx * L * 0.2 + qx)} ${esc(cy + dy * L * 0.2 + qy)}L${esc(cx - dx * L * 0.5)} ${esc(cy - dy * L * 0.5)}L${esc(cx + dx * L * 0.2 - qx)} ${esc(cy + dy * L * 0.2 - qy)}Z" fill="${colour}" fill-opacity="${old}"/>`;
        };
        bodies.push(dart(px, (z + world.halfWidth) * scale, f[0], f[2]));
        bodies.push(
          `<g transform="translate(0 ${topH + 14})">${dart(px, (world.waterY - y) * scale, f[0], -f[1])}</g>`,
        );
        moods.set(life.moodName(i), (moods.get(life.moodName(i)) ?? 0) + 1);
      }
    }
    if (t >= nextBody) nextBody += spec.every ?? 0.5;
    headings += Math.hypot(mx, mz) / life.count;
    samples++;
    last.set(life.forward.subarray(0, last.length));
  }

  const rocks: string[] = [];
  for (const [list, fill] of [
    [world.cover, "#7fae7a"],
    [world.colliders, "#6d6a66"],
  ] as const) {
    for (let c = 0; c < list.length; c += 4) {
      const [x, y, z, r] = list.subarray(c, c + 4);
      const cx = esc((x + world.halfLength) * scale);
      rocks.push(
        `<circle cx="${cx}" cy="${esc((z + world.halfWidth) * scale)}" r="${esc(r * scale)}" fill="${fill}" fill-opacity=".25"/>`,
      );
      rocks.push(
        `<circle cx="${cx}" cy="${esc(topH + 14 + (world.waterY - y) * scale)}" r="${esc(r * scale)}" fill="${fill}" fill-opacity=".25"/>`,
      );
    }
  }
  let sand = `M0 ${esc(topH + 14 + sideH)}`;
  for (let n = 0; n <= 60; n++) {
    const x = (n / 60 - 0.5) * 2 * world.halfLength;
    sand += `L${esc((x + world.halfLength) * scale)} ${esc(topH + 14 + (world.waterY - world.floor(x, 0)) * scale)}`;
  }
  const chartTop = topH + sideH + 40;
  const charts = (
    [
      ["body lengths per second", speed, Math.max(2, ...speed.flat())],
      ["turn, rad/s", turn, Math.max(2, ...turn.flat())],
      ["height, 0 sand to 1 surface", height, 1],
    ] as const
  ).map(([label, rows, max], c) => {
    const y0 = chartTop + c * 110;
    const lines = rows.map((row, s) => {
      const step = Math.max(1, Math.floor(row.length / PX));
      let d = "";
      for (let n = 0; n < row.length; n += step)
        d += `${n ? "L" : "M"}${esc((n / row.length) * PX)} ${esc(y0 + 90 - (row[n] / max) * 80)}`;
      return `<path d="${d}" fill="none" stroke="hsl(${s * 57} 60% 42%)" stroke-width="1.1"/>`;
    });
    return `<text x="4" y="${y0 + 6}" font-size="12" fill="#333" font-family="sans-serif">${label}, full scale ${max.toFixed(1)}</text>${lines.join("")}`;
  });
  const total = [...moods.values()].reduce((a, b) => a + b, 0);
  const summary = [...moods]
    .sort((a, b) => b[1] - a[1])
    .map(([m, n]) => `${m} ${Math.round((100 * n) / total)}%`)
    .join(", ");
  const H = Math.ceil(chartTop + 340);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>
<rect width="${PX}" height="${esc(topH)}" fill="#eef5f4"/><rect y="${esc(topH + 14)}" width="${PX}" height="${esc(sideH)}" fill="#eef5f4"/>
<path d="${sand}L${PX} ${esc(topH + 14 + sideH)}Z" fill="#d9cba8"/>${rocks.join("")}
${paths.map((p) => `<path d="${p[0]}" fill="none" stroke="#123" stroke-opacity=".16"/><g transform="translate(0 ${topH + 14})"><path d="${p[1]}" fill="none" stroke="#123" stroke-opacity=".16"/></g>`).join("")}
${bodies.join("")}${charts.join("")}
<text x="4" y="${H - 8}" font-size="13" font-family="sans-serif" fill="#111">${name}: ${summary}. Mean polarisation ${(headings / samples).toFixed(2)}</text></svg>`;
  await sharp(Buffer.from(svg))
    .png()
    .toFile(join(folder, `${name}.png`));
  console.log(`${name}: ${summary}; polarisation ${(headings / samples).toFixed(2)}`);
}

const [folder, ...names] = process.argv.slice(2);
if (!folder) {
  console.error("Usage: node scripts/trace-life.ts <out folder> [scene ...]");
  process.exit(1);
}
mkdirSync(folder, { recursive: true });
for (const name of names.length ? names : Object.keys(scenes)) {
  const spec = scenes[name];
  if (spec) await draw(name, spec, folder);
  else console.error(`No scene called ${name}. Known: ${Object.keys(scenes).join(", ")}`);
}

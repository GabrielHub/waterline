import { describe, expect, it } from "vite-plus/test";
import { spine } from "../life/spine.ts";
import type { FixtureId } from "./fixtures.ts";
import { SPECIES, daylight, entry, openWorld, plantedWorld } from "./fixtures.ts";
import type { Environment, Food, StockEntry, World } from "./index.ts";
import { LifeSim, MAX_ANIMALS } from "./index.ts";
import { ESCAPE_TURN, deriveTraits } from "./traits.ts";

const DT = 1 / 60;

function run(life: LifeSim, seconds: number, env: Environment, each?: (t: number) => void): void {
  const frames = Math.round(seconds / DT);
  for (let n = 0; n < frames; n++) {
    life.update(DT, env);
    each?.(n * DT);
  }
}

const start = (world: World, stock: StockEntry[], seed = 7) => {
  const life = new LifeSim(world, seed);
  life.setStock(stock);
  return life;
};

const at = (a: Float32Array, i: number): [number, number, number] => [
  a[i * 3],
  a[i * 3 + 1],
  a[i * 3 + 2],
];

const flakes = (n: number, y: number): Food[] =>
  Array.from({ length: n }, (_, i) => ({
    x: 0.03 * ((i % 5) - 2),
    y,
    z: 0.03 * (Math.floor(i / 5) % 5) - 0.05,
    vx: 0,
    vy: 0,
    vz: 0,
    size: 0.003,
    kind: 0,
    alive: true,
  }));

/** Extreme points of the body in every direction the glass can be: nose, tail, back, belly and flanks. */
function outline(life: LifeSim, i: number, stock: StockEntry[], world: World) {
  const t = deriveTraits(stock[life.stockIndex[i]], Infinity, 2 * world.halfLength);
  const L = life.size[i];
  const [px, py, pz] = at(life.position, i);
  const [fx, fy, fz] = at(life.forward, i);
  const [ux, uy, uz] = at(life.up, i);
  const lift = t.footed ? t.top * L : 0;
  const [cx, cy, cz] = [px + ux * lift, py + uy * lift, pz + uz * lift];
  const right = [fy * uz - fz * uy, fz * ux - fx * uz, fx * uy - fy * ux];
  return [
    [cx + fx * 0.5 * L, cy + fy * 0.5 * L, cz + fz * 0.5 * L],
    [cx - fx * 0.5 * L, cy - fy * 0.5 * L, cz - fz * 0.5 * L],
    [cx + ux * t.top * L, cy + uy * t.top * L, cz + uz * t.top * L],
    [cx - ux * t.belly * L, cy - uy * t.belly * L, cz - uz * t.belly * L],
    [cx + right[0] * t.side * L, cy + right[1] * t.side * L, cz + right[2] * t.side * L],
    [cx - right[0] * t.side * L, cy - right[1] * t.side * L, cz - right[2] * t.side * L],
  ] as const;
}

const everyone: [FixtureId, number][] = [
  ["cardinal", 8],
  ["danio", 4],
  ["angelfish", 1],
  ["gourami", 1],
  ["cichlid", 2],
  ["livebearer", 3],
  ["corydoras", 4],
  ["loach", 3],
  ["goby", 1],
  ["pleco", 1],
  ["otocinclus", 3],
  ["shrimp", 5],
  ["snail", 3],
  ["crab", 2],
  ["crayfish", 1],
  ["frog", 2],
  ["axolotl", 1],
  ["turtle", 1],
];

/** Taps the glass ten times beside twenty cardinals: how many bolt at first, and how many at last. */
const tapping = (seed: number) => {
  const life = start(plantedWorld(), [entry("cardinal", 20)], seed);
  const env = daylight();
  run(life, 20, env);
  const startled = () => {
    let peak = 0;
    env.pointer = { x: 0, y: 0.2, z: 0.2, strength: 1 };
    run(life, 1.2, env, () => {
      let n = 0;
      for (let i = 0; i < life.count; i++) if (life.moodName(i) === "startled") n++;
      peak = Math.max(peak, n);
    });
    env.pointer = null;
    return peak;
  };
  const first = startled();
  run(life, 60, env);
  let back = 0;
  for (let i = 0; i < life.count; i++) if (life.moodName(i) !== "hiding") back++;
  let last = first;
  for (let n = 0; n < 9; n++) {
    last = startled();
    run(life, 8, env);
  }
  return { first, back, last };
};

describe("containment", () => {
  it("keeps bent snouts and sweeping tails clear of a rock pile and sloped gravel", () => {
    const world = plantedWorld();
    const life = start(world, [entry("corydoras", 6), entry("danio", 8)]);
    const links = new Float32Array(12);
    const env = daylight();
    const rocks = world.colliders;
    let gap = Infinity;
    for (let frame = 0; frame < 30 * 20; frame++) {
      life.update(1 / 30, env);
      for (let i = 0; i < life.count; i++) {
        const [x, y, z] = at(life.position, i);
        const [fx, fy, fz] = at(life.forward, i);
        const [ux, uy, uz] = at(life.up, i);
        spine(links, 0, life.phase[i], life.amplitude[i], life.bend[i]);
        for (let j = 0; j < links.length; j += 2) {
          const along = links[j] * life.size[i],
            across = links[j + 1] * life.size[i];
          const px = x + along * fx + across * (fy * uz - fz * uy);
          const py = y + along * fy + across * (fz * ux - fx * uz);
          const pz = z + along * fz + across * (fx * uy - fy * ux);
          gap = Math.min(
            gap,
            world.halfLength - Math.abs(px),
            world.halfWidth - Math.abs(pz),
            py - world.floor(px, pz),
            world.waterY - py,
          );
          for (let r = 0; r < rocks.length; r += 4) {
            const d = Math.hypot(px - rocks[r], py - rocks[r + 1], pz - rocks[r + 2]);
            gap = Math.min(gap, d - rocks[r + 3]);
          }
        }
      }
    }
    expect(gap).toBeGreaterThanOrEqual(0);
  });

  it("clears the snout and tail when a rock approaches along the body axis", () => {
    const world = openWorld();
    for (const end of [-1, 1]) {
      const life = start(world, [entry("cardinal", 1)]);
      const radius = 0.02;
      const centre = at(life.position, 0).map(
        (p, a) => p + end * life.forward[a] * (radius + 0.45 * life.size[0]),
      );
      life.setWorld({ ...world, colliders: new Float32Array([...centre, radius]) });
      const gap = at(life.position, 0).map(
        (p, a) => p + end * life.forward[a] * 0.5 * life.size[0] - centre[a],
      );
      expect(Math.hypot(...gap)).toBeGreaterThan(radius - 1e-6);
    }
  });

  it("keeps every kind of animal inside the glass, the water and out of the rocks for ten minutes", () => {
    const world = plantedWorld();
    const stock = everyone.map(([id, n]) => entry(id, n));
    const life = start(world, stock);
    const env = daylight();
    const eps = 0.0025;
    let outside = 0;
    let buried = 0;
    let inRock = 0;
    let broken = 0;
    let frame = 0;
    run(life, 600, env, (t) => {
      // A full day in ten minutes: meals, taps on the glass, dusk and dawn.
      env.light = t < 360 || t > 520 ? 1 : 0.03;
      if (Math.abs((t % 120) - 60) < DT / 2) env.food = flakes(20, 0.3);
      env.pointer = t % 45 < 0.3 ? { x: 0.2, y: 0.25, z: 0.22, strength: 1 } : null;
      if (frame++ % 4) return;
      for (let i = 0; i < life.count; i++) {
        const k = i * 3;
        const values = [
          life.position[k],
          life.velocity[k + 1],
          life.forward[k],
          life.up[k + 1],
          life.bend[i],
          life.phase[i],
        ];
        if (!values.every(Number.isFinite)) broken++;
        for (const [x, y, z] of outline(life, i, stock, world)) {
          if (
            Math.abs(x) > world.halfLength + eps ||
            Math.abs(z) > world.halfWidth + eps ||
            y > world.waterY + eps
          )
            outside++;
        }
        const [x, y, z] = at(life.position, i);
        if (y < world.floor(x, z) - 0.003) buried++;
        for (let c = 0; c < world.colliders.length; c += 4) {
          const [rx, ry, rz, r] = world.colliders.subarray(c, c + 4);
          // The middle of the body: skin may brush a rock, the animal may not be in it.
          if (Math.hypot(x - rx, y - ry, z - rz) < r - 0.003 - 0.02 * life.size[i]) inRock++;
        }
      }
    });
    expect({ broken, outside, buried }).toEqual({ broken: 0, outside: 0, buried: 0 });
    // A startled loach may graze a rock for a tenth of a second in ten minutes. Nothing may stay in one.
    expect(inRock).toBeLessThan(5);
  }, 120_000);

  it("fits a fish that is far too big for its tank and still lets it turn round", () => {
    const world = openWorld({ halfLength: 0.25, halfWidth: 0.125, waterY: 0.26 });
    const stock = [entry("oscar", 1)];
    const life = start(world, stock);
    let outside = 0;
    let left = 0;
    let right = 0;
    run(life, 240, daylight(), () => {
      for (const [x, , z] of outline(life, 0, stock, world)) {
        if (Math.abs(x) > world.halfLength + 1e-3 || Math.abs(z) > world.halfWidth + 1e-3)
          outside++;
      }
      if (life.forward[0] > 0.8) right++;
      if (life.forward[0] < -0.8) left++;
    });
    expect(outside).toBe(0);
    expect(life.size[0]).toBeLessThan(0.25);
    expect(Math.min(left, right)).toBeGreaterThan(300);
  }, 30_000);

  it("moves animals out of the way when the tank changes around them", () => {
    const life = start(openWorld(), [
      entry("cardinal", 12),
      entry("corydoras", 5),
      entry("snail", 3),
    ]);
    run(life, 5, daylight());
    const small = openWorld({
      halfLength: 0.2,
      halfWidth: 0.12,
      waterY: 0.24,
      colliders: new Float32Array([0, 0.08, 0, 0.06]),
    });
    life.setWorld(small);
    run(life, 2, daylight());
    for (let i = 0; i < life.count; i++) {
      const [x, y, z] = at(life.position, i);
      expect(Math.abs(x)).toBeLessThan(0.2);
      expect(Math.abs(z)).toBeLessThan(0.12);
      expect(y).toBeLessThan(0.24);
      expect(Math.hypot(x, y - 0.08, z)).toBeGreaterThan(0.056);
    }
  });
});

describe("motion", () => {
  const swimmers: [FixtureId, number][] = [
    ["cardinal", 10],
    ["rummynose", 10],
    ["barb", 8],
    ["danio", 8],
    ["angelfish", 2],
    ["betta", 1],
    ["cichlid", 3],
    ["livebearer", 5],
    ["corydoras", 6],
    ["goby", 2],
  ];

  it("respects top speed and turn rate, never jumps and never reverses", () => {
    const world = plantedWorld();
    const stock = swimmers.map(([id, n]) => entry(id, n));
    const life = start(world, stock);
    const traits = stock.map((e) => deriveTraits(e, 1.7 * world.halfLength, 2 * world.halfLength));
    const env = daylight();
    const last = new Float32Array(life.count * 3);
    let fastest = 0;
    let sharpest = 0;
    let backwards = 0;
    let checked = 0;
    let warm = false;
    run(life, 120, env, (t) => {
      env.pointer = t > 60 && t < 60.2 ? { x: 0, y: 0.2, z: 0.2, strength: 1 } : null;
      for (let i = 0; i < life.count; i++) {
        const trait = traits[life.stockIndex[i]];
        const v = at(life.velocity, i);
        const f = at(life.forward, i);
        // Holding station and being brushed aside add a little to swimming speed.
        fastest = Math.max(fastest, Math.hypot(...v) / (trait.burst + 0.05));
        if (v[0] * f[0] + v[1] * f[1] + v[2] * f[2] < -0.45 * trait.cruise - 0.02) backwards++;
        if (warm) {
          const cos = f[0] * last[i * 3] + f[1] * last[i * 3 + 1] + f[2] * last[i * 3 + 2];
          // Yaw and pitch can peak together, and each has its own limit.
          sharpest = Math.max(
            sharpest,
            Math.acos(Math.min(1, cos)) / DT / (trait.turnCap * ESCAPE_TURN * 1.15),
          );
        }
        last.set(f, i * 3);
        checked++;
      }
      warm = true;
    });
    expect(fastest).toBeLessThan(1);
    expect(sharpest).toBeLessThan(1);
    expect(backwards / checked).toBeLessThan(0.002);
  }, 60_000);

  it("keeps forward and up perpendicular unit vectors", () => {
    const life = start(
      plantedWorld(),
      everyone.map(([id, n]) => entry(id, n)),
    );
    run(life, 40, daylight());
    for (let i = 0; i < life.count; i++) {
      const f = at(life.forward, i);
      const u = at(life.up, i);
      expect(Math.hypot(...f)).toBeCloseTo(1, 3);
      expect(Math.hypot(...u)).toBeCloseTo(1, 3);
      expect(f[0] * u[0] + f[1] * u[1] + f[2] * u[2]).toBeCloseTo(0, 3);
    }
  });

  it("kicks and glides: tetras alternate strong tail beats with a still tail", () => {
    const life = start(openWorld(), [entry("rummynose", 12)]);
    run(life, 5, daylight());
    let kicking = 0;
    let gliding = 0;
    let n = 0;
    run(life, 20, daylight(), () => {
      if (life.amplitude[0] > 0.4) kicking++;
      if (life.amplitude[0] < 0.15) gliding++;
      n++;
    });
    expect(kicking / n).toBeGreaterThan(0.05);
    expect(gliding / n).toBeGreaterThan(0.2);
  });

  it("slows down in relax mode", () => {
    const pace = (calm: number) => {
      const life = start(openWorld(), [entry("rummynose", 12), entry("danio", 6)]);
      let sum = 0;
      run(life, 60, daylight({ calm }), () => {
        for (let i = 0; i < life.count; i++) sum += Math.hypot(...at(life.velocity, i));
      });
      return sum;
    };
    expect(pace(1)).toBeLessThan(0.85 * pace(0));
  });
});

describe("company", () => {
  const polarisation = (id: FixtureId, n: number) => {
    const life = start(openWorld({ halfLength: 0.6, halfWidth: 0.25, waterY: 0.5 }), [
      entry(id, n),
    ]);
    run(life, 20, daylight());
    let sum = 0;
    let spread = 0;
    let frames = 0;
    run(life, 90, daylight(), () => {
      const m = [0, 0, 0];
      const c = [0, 0, 0];
      for (let i = 0; i < n; i++)
        for (let a = 0; a < 3; a++) {
          m[a] += life.forward[i * 3 + a] / n;
          c[a] += life.position[i * 3 + a] / n;
        }
      sum += Math.hypot(...m);
      for (let i = 0; i < n; i++) {
        const p = at(life.position, i);
        spread += Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) / n / life.size[i];
      }
      frames++;
    });
    return { heading: sum / frames, spread: spread / frames };
  };

  it("holds rummynose in a tight, polarised school and barbs in a looser, busier one", () => {
    const tight = polarisation("rummynose", 20);
    const loose = polarisation("barb", 12);
    expect(tight.heading).toBeGreaterThan(0.8);
    expect(tight.spread).toBeLessThan(4);
    expect(loose.heading).toBeLessThan(tight.heading - 0.15);
  }, 30_000);

  it("keeps neighbours from swimming through each other", () => {
    const life = start(openWorld(), [entry("cardinal", 30)]);
    run(life, 15, daylight());
    let close = 0;
    let pairs = 0;
    run(life, 30, daylight(), () => {
      for (let i = 0; i < 30; i++) {
        let nearest = Infinity;
        for (let j = 0; j < 30; j++) {
          if (j === i) continue;
          const a = at(life.position, i);
          const b = at(life.position, j);
          nearest = Math.min(nearest, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
        }
        if (nearest < 0.25 * life.size[i]) close++;
        pairs++;
      }
    });
    expect(close / pairs).toBeLessThan(0.001);
  });

  it("lets cichlids square up and chase without hanging on", () => {
    const life = start(plantedWorld(), [entry("cichlid", 4)]);
    const seen = new Map<string, number>();
    run(life, 300, daylight(), () => {
      for (let i = 0; i < life.count; i++)
        seen.set(life.moodName(i), (seen.get(life.moodName(i)) ?? 0) + 1);
    });
    const total = 300 * 60 * 4;
    expect(seen.get("displaying") ?? 0).toBeGreaterThan(0);
    expect(seen.get("chasing") ?? 0).toBeGreaterThan(0);
    expect((seen.get("chasing") ?? 0) / total).toBeLessThan(0.1);
  }, 30_000);
});

describe("place in the tank", () => {
  const meanHeight = (id: FixtureId, n: number, seconds: number) => {
    const world = plantedWorld();
    const life = start(world, [entry(id, n)]);
    let sum = 0;
    let low = 0;
    let count = 0;
    run(life, seconds, daylight(), () => {
      for (let i = 0; i < life.count; i++) {
        const [x, y, z] = at(life.position, i);
        const share = (y - world.floor(x, z)) / (world.waterY - world.floor(x, z));
        sum += share;
        if (share < 0.2) low++;
        count++;
      }
    });
    return { mean: sum / count, low: low / count };
  };

  it("keeps bottom dwellers low", () => {
    for (const id of ["corydoras", "loach", "goby", "crab", "crayfish"] as const) {
      expect(meanHeight(id, 4, 120).low, id).toBeGreaterThan(0.85);
    }
  }, 60_000);

  it("sets new bottom animals down all over the floor, not in one heap", () => {
    const world = plantedWorld();
    const life = start(world, [entry("cardinal", 6)]);
    run(life, 2, daylight());
    life.setStock([entry("cardinal", 6), entry("snail", 12)]);
    const across = Array.from({ length: 12 }, (_, i) => at(life.position, 6 + i));
    const spread = (axis: 0 | 2) => {
      const all = across.map((p) => p[axis]);
      return Math.max(...all) - Math.min(...all);
    };
    expect(spread(0)).toBeGreaterThan(world.halfLength);
    expect(spread(2)).toBeGreaterThan(world.halfWidth * 0.8);
  });

  it("keeps surface fish above mid-water fish", () => {
    expect(meanHeight("danio", 8, 90).mean).toBeGreaterThan(
      meanHeight("cichlid", 3, 90).mean + 0.1,
    );
  }, 30_000);

  it("holds plecos and otocinclus against a surface with the back facing away from it", () => {
    const world = plantedWorld();
    const life = start(world, [entry("otocinclus", 8), entry("pleco", 2)]);
    let sideways = 0;
    run(life, 240, daylight({ light: 0.4 }), () => {
      for (let i = 0; i < life.count; i++) {
        const [x, , z] = at(life.position, i);
        const pane = Math.min(world.halfLength - Math.abs(x), world.halfWidth - Math.abs(z));
        if (pane < 0.12 * life.size[i] && life.up[i * 3 + 1] < 0.4) sideways++;
      }
    });
    expect(sideways).toBeGreaterThan(600);
  }, 30_000);
});

describe("needs", () => {
  it("notices food after a moment, eats until full and leaves scraps for the bottom", () => {
    const world = openWorld();
    const life = start(world, [entry("cardinal", 10), entry("corydoras", 5)]);
    run(life, 5, daylight());
    const before = life.hunger.slice(0, 15);
    const env = daylight({ food: flakes(120, 0.4) });
    let firstBite = Infinity;
    const eaters = new Set<number>();
    let clock = 0;
    life.onEat = (food, animal) => {
      expect(env.food[food].alive).toBe(false);
      firstBite = Math.min(firstBite, clock);
      eaters.add(life.stockIndex[animal]);
    };
    run(life, 90, env, (t) => {
      clock = t;
      for (const f of env.food)
        f.y = Math.max(world.floor(f.x, f.z) + 0.002, f.y - (t > 6 ? 0.02 : 0.002) * DT);
    });
    expect(firstBite).toBeGreaterThan(0.4);
    expect(firstBite).toBeLessThan(12);
    expect(eaters).toEqual(new Set([0, 1]));
    const after = life.hunger.slice(0, 15);
    expect(after.reduce((a, b) => a + b)).toBeLessThan(0.6 * before.reduce((a, b) => a + b));
  }, 30_000);

  it("brings a hungry shoal from all over the tank within seconds", () => {
    const life = start(openWorld(), [entry("cardinal", 10)]);
    run(life, 20, daylight());
    life.hunger.fill(0.6);
    run(life, 5, daylight({ food: flakes(120, 0.4) }));
    const coming = Array.from({ length: 10 }, (_, i) => life.moodName(i) === "feeding");
    expect(coming.filter(Boolean).length).toBeGreaterThan(6);
  }, 30_000);

  it("nibbles large pieces down instead of swallowing them", () => {
    const world = openWorld();
    const life = start(world, [entry("corydoras", 6)]);
    const wafer: Food = {
      x: 0,
      y: world.floor(0, 0) + 0.003,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0.02,
      kind: 2,
      alive: true,
    };
    run(life, 40, daylight({ food: [wafer] }));
    expect(wafer.size).toBeLessThan(0.02);
    expect(wafer.size).toBeGreaterThan(0.005);
  });

  it("sends air breathers to the surface", () => {
    const life = start(plantedWorld(), [
      entry("gourami", 2),
      entry("corydoras", 5),
      entry("frog", 3),
    ]);
    const gulps: number[] = [];
    life.onSurface = (_x, _z, strength) => gulps.push(strength);
    run(life, 240, daylight());
    expect(gulps.length).toBeGreaterThan(5);
    expect(Math.max(...gulps)).toBeLessThanOrEqual(1);
  }, 30_000);

  it("scatters fish at a tap, lets them come back, and wears off with repetition", () => {
    let first = 0;
    let back = 0;
    let last = 0;
    const seeds = [3, 5, 7, 8];
    for (const seed of seeds) {
      const seen = tapping(seed);
      first += seen.first / seeds.length;
      back += seen.back / seeds.length;
      last += seen.last / seeds.length;
    }
    expect(first).toBeGreaterThan(12);
    expect(back).toBeGreaterThan(14);
    expect(last).toBeLessThan(first / 3);
  }, 60_000);

  it("rests day fish at night and wakes the nocturnal ones", () => {
    const life = start(plantedWorld(), [entry("cardinal", 10), entry("loach", 6)]);
    const travelled = (light: number) => {
      const env = daylight({ light });
      run(life, 60, env);
      const sum = [0, 0];
      run(life, 60, env, () => {
        for (let i = 0; i < life.count; i++)
          sum[life.stockIndex[i]] += Math.hypot(...at(life.velocity, i)) * DT;
      });
      return sum;
    };
    const day = travelled(1);
    const night = travelled(0);
    expect(night[0]).toBeLessThan(0.25 * day[0]);
    expect(night[1]).toBeGreaterThan(1.3 * day[1]);
    expect(life.moodName(0)).toBe("sleeping");
  }, 30_000);
});

describe("bookkeeping", () => {
  it("replays exactly from the same seed and differs with another", () => {
    const track = (seed: number) => {
      const life = start(
        plantedWorld(),
        [entry("cardinal", 12), entry("shrimp", 6), entry("pleco", 1)],
        seed,
      );
      run(life, 30, daylight());
      return [...life.position.slice(0, life.count * 3)];
    };
    const a = track(42);
    expect(track(42)).toEqual(a);
    expect(track(43)).not.toEqual(a);
  });

  it("keeps individuals and array identity when the stock changes", () => {
    const life = start(openWorld(), [entry("cardinal", 6), entry("corydoras", 4)]);
    run(life, 5, daylight());
    const { position } = life;
    const cory = at(position, 6);
    const tetra = at(position, 2);
    life.setStock([entry("corydoras", 5), entry("angelfish", 1), entry("cardinal", 3)]);
    expect(life.position).toBe(position);
    expect(life.count).toBe(9);
    expect([...life.stockIndex.slice(0, 9)]).toEqual([0, 0, 0, 0, 0, 1, 2, 2, 2]);
    expect(at(position, 0)).toEqual(cory);
    expect(at(position, 8)).toEqual(tetra);
  });

  it("lets newcomers in gently", () => {
    const life = start(openWorld(), [entry("cardinal", 6)]);
    run(life, 5, daylight());
    life.setStock([entry("cardinal", 6), entry("angelfish", 2)]);
    let fastest = 0;
    run(life, 2, daylight(), () => {
      for (const i of [6, 7]) fastest = Math.max(fastest, Math.hypot(...at(life.velocity, i)));
    });
    expect(life.position[6 * 3 + 1]).toBeGreaterThan(0.25);
    expect(fastest).toBeLessThan(0.1);
  });

  it("lets newcomers in at the surface one after another, down to where they live", () => {
    const life = start(openWorld(), [entry("cardinal", 6)]);
    run(life, 1, daylight());
    const passed: boolean[] = [];
    let landed = 0;
    life.onPass = (_x, _z, _size, comesIn) => passed.push(comesIn);
    life.onLand = () => landed++;
    life.setStock([entry("cardinal", 10), entry("snail", 3)]);
    const top = (i: number) => life.position[i * 3 + 1] + life.lift[i];
    // The first six are at home and do not move.
    expect([...life.lift.subarray(0, 6)]).toEqual([0, 0, 0, 0, 0, 0]);
    for (let i = 6; i < 13; i++) {
      expect(life.wait[i]).toBeGreaterThan(0);
      expect(top(i)).toBeCloseTo(openWorld().waterY + 0.02, 5);
    }
    run(life, 0.2, daylight());
    expect(passed.length).toBeGreaterThan(0);
    expect(passed.length).toBeLessThan(7);
    run(life, 6, daylight());
    expect(passed).toEqual([true, true, true, true, true, true, true]);
    expect(landed).toBe(3);
    expect(Math.max(...life.lift.subarray(0, 13), ...life.wait.subarray(0, 13))).toBe(0);
  });

  it("shows everyone at home when another tank is opened", () => {
    const life = start(openWorld(), [entry("cardinal", 6)]);
    run(life, 1, daylight());
    life.setStock([entry("angelfish", 3), entry("snail", 2)], true);
    expect(Math.max(...life.lift.subarray(0, 5), ...life.wait.subarray(0, 5))).toBe(0);
  });

  it("lifts out exactly those that a new list leaves out", () => {
    const life = start(openWorld(), [entry("cardinal", 6), entry("corydoras", 2)]);
    run(life, 1, daylight());
    const next = [entry("cardinal", 4)];
    let out = 0;
    life.onPass = (_x, _z, _size, comesIn) => (out += comesIn ? 0 : 1);
    expect(life.takeOut(next)).toBe(4);
    run(life, 0.8, daylight());
    expect(out).toBe(4);
    expect([...life.wait.subarray(0, 8)].map((w) => w > 0)).toEqual([
      ...[false, false, false, false],
      ...[true, true, true, true],
    ]);
    life.setStock(next);
    expect(life.count).toBe(4);
    expect(Math.max(...life.lift.subarray(0, 4))).toBe(0);
    expect(life.takeOut(next)).toBe(0);
  });

  it("makes way for a stone that comes down on it, however used to people it is", () => {
    const life = start(openWorld(), [entry("cardinal", 6)]);
    run(life, 1, daylight());
    const [x, y, z] = life.position;
    for (let n = 0; n < 6; n++) {
      life.startle(x, y, z, 1);
      run(life, 1.5, daylight());
    }
    const from = [...life.position.subarray(0, 3)];
    run(life, 0.35, daylight(), () => life.makeWay(from[0], from[1] + 0.02, from[2], 0.05, 0.1));
    expect(Math.hypot(life.position[0] - from[0], life.position[2] - from[2])).toBeGreaterThan(
      0.03,
    );
  });

  it("darts away from a stone that comes down, and calms down again", () => {
    const life = start(openWorld(), [entry("cardinal", 12)]);
    run(life, 3, daylight());
    const [x, y, z] = at(life.position, 0);
    life.startle(x, y, z, 1);
    const scared = () =>
      Array.from({ length: life.count }, (_, i) => life.moodName(i)).filter((m) => m === "startled")
        .length;
    let most = 0;
    run(life, 0.6, daylight(), () => (most = Math.max(most, scared())));
    expect(most).toBeGreaterThan(3);
    run(life, 6, daylight());
    expect(scared()).toBe(0);
  });

  it("copes with an empty tank, a huge stock and long pauses", () => {
    const life = start(openWorld(), []);
    life.update(DT, daylight());
    expect(life.count).toBe(0);
    life.setStock([entry("cardinal", 5000), entry("angelfish", 1), entry("snail", 0)]);
    expect(life.count).toBeLessThanOrEqual(MAX_ANIMALS);
    expect(life.stockIndex[life.count - 1]).toBe(1);
    life.setStock([entry("cardinal", 10)]);
    life.update(30, daylight());
    life.update(0, daylight());
    life.update(Number.NaN, daylight());
    for (let i = 0; i < 30; i++) expect(Number.isFinite(life.position[i])).toBe(true);
  });

  it("reports the strongest swimmers first for the water", () => {
    const life = start(openWorld(), [entry("danio", 12), entry("oscar", 1), entry("snail", 2)]);
    const out = new Float32Array(7 * 4);
    let written = 0;
    run(life, 20, daylight(), () => {
      const n = life.wake(out, 4);
      written = Math.max(written, n);
      const force = (s: number) =>
        Math.hypot(...out.subarray(s * 7 + 3, s * 7 + 6)) * out[s * 7 + 6] ** 2;
      for (let s = 1; s < n; s++) expect(force(s - 1)).toBeGreaterThanOrEqual(force(s) - 1e-9);
    });
    expect(written).toBe(4);
  });

  it("makes wakes only at the visible positions of fish already in the water", () => {
    const world = openWorld();
    const life = start(world, []);
    life.setStock([entry("danio", 12)], false);
    const out = new Float32Array(7 * life.count);
    let wakes = 0;
    run(life, 1, daylight(), () => {
      const n = life.wake(out, life.count);
      for (let j = 0; j < n; j++) {
        const i = life.size.indexOf(out[7 * j + 6]);
        const y = out[7 * j + 1];
        expect(life.wait[i]).toBe(0);
        expect(y).toBeLessThanOrEqual(world.waterY);
        expect(y).toBeCloseTo(life.position[3 * i + 1] + life.lift[i], 6);
        wakes++;
      }
    });
    expect(wakes).toBeGreaterThan(0);
  });
});

describe("traits from the knowledge base", () => {
  const traits = (id: FixtureId, n = 12) => deriveTraits(entry(id, n), 1, 1);

  it("sorts animals into fitting styles", () => {
    const styles = Object.keys(SPECIES).map((id) => [id, traits(id as FixtureId).style]);
    expect(Object.fromEntries(styles)).toMatchObject({
      cardinal: "shoaler",
      barb: "shoaler",
      angelfish: "hoverer",
      betta: "hoverer",
      cichlid: "patroller",
      livebearer: "cruiser",
      corydoras: "forager",
      loach: "weaver",
      goby: "percher",
      pleco: "clinger",
      otocinclus: "clinger",
      crayfish: "walker",
      turtle: "turtle",
    });
  });

  it("ranks cohesion the way keepers describe it", () => {
    expect(traits("rummynose").cohesion).toBeGreaterThan(traits("cardinal").cohesion);
    expect(traits("cardinal").cohesion).toBeGreaterThan(traits("danio").cohesion);
    expect(traits("danio").cohesion).toBeGreaterThan(traits("barb").cohesion);
  });

  it("makes lonely schooling fish more nervous", () => {
    expect(traits("cardinal", 2).shy).toBeGreaterThan(traits("cardinal", 20).shy + 0.1);
  });
});

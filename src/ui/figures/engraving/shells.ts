import { clamp, hash, lerp } from "../shapes";
import type { Point } from "../shapes";
import type { Subject } from "./builds";
import { css, curve, Ink, INK, mix, PAPER, ramp, rgbOf, swell, tail } from "./burin";
import type { Rgb } from "./burin";
import { coatOf } from "./markings";
import { Bench, blob, boxOf, middling, sleeve, soften } from "./parts";
import type { Plate } from "./plate";

/** Shrimps, crayfish, crabs, snails and mussels. The unit is about the length of the animal, the head to the left. */

const at = (line: readonly Point[], t: number): Point => {
  const j = clamp(t, 0, 1) * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(j));
  return [lerp(line[i][0], line[i + 1][0], j - i), lerp(line[i][1], line[i + 1][1], j - i)];
};
const between = (values: readonly number[], t: number): number => {
  const j = clamp(t, 0, 1) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(j));
  const s = j - i;
  return lerp(values[i], values[i + 1], s * s * (3 - 2 * s));
};

/** The marks of an animal on a body that runs along x from `from` to `to` around a middle line. */
function marksAlong(
  species: Subject,
  from: number,
  to: number,
  middle: (x: number) => number,
  half: (x: number) => number,
) {
  return coatOf(species).marks.map(({ at: amount, colour }) => ({
    colour,
    at: (x: number, y: number) =>
      amount(clamp((x - from) / (to - from), 0, 1), clamp((y - middle(x)) / half(x), -1, 1)),
  }));
}

interface Prawn {
  rostrum: number;
  /** The front legs end in fans that filter the water. */
  fans?: boolean;
  /** Long arms with claws. */
  arms?: number;
  stout: number;
  antennae: number;
}
const PRAWN: Prawn = { rostrum: 0.09, stout: 1, antennae: 1 };
const PRAWNS: Record<string, Partial<Prawn>> = {
  "bamboo-shrimp": { rostrum: 0.04, fans: true, stout: 1.24, antennae: 0.7 },
  "vampire-shrimp": { rostrum: 0.03, fans: true, stout: 1.42, antennae: 0.6 },
  "green-lace-shrimp": { rostrum: 0.04, fans: true, stout: 1.2, antennae: 0.7 },
  "red-nose-shrimp": { rostrum: 0.22, stout: 0.78 },
  "whisker-shrimp": { rostrum: 0.13, arms: 0.36, stout: 0.86, antennae: 1.35 },
  "ghost-shrimp": { rostrum: 0.12, arms: 0.2, stout: 0.88, antennae: 1.2 },
  "gold-spotted-shrimp": { rostrum: 0.13, arms: 0.3, stout: 0.9, antennae: 1.2 },
  "opae-ula": { rostrum: 0.05, stout: 0.92, antennae: 1.2 },
};

const fanBlades = (
  tip: Point,
  angle: number,
  length: number,
  count: number,
  spread: number,
): Point[][] =>
  Array.from({ length: count }, (_, i): Point[] => {
    const a = angle + (count > 1 ? (i / (count - 1) - 0.5) * spread : 0);
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    const wide = length * 0.2;
    const put = (along: number, across: number): Point => [
      tip[0] + ca * along - sa * across,
      tip[1] + sa * along + ca * across,
    ];
    return blob(
      [
        put(0, 0),
        put(length * 0.5, -wide),
        put(length * 0.94, -wide * 0.8),
        put(length, 0),
        put(length * 0.94, wide * 0.8),
        put(length * 0.5, wide),
      ],
      4,
    );
  });

function shrimpPlate(species: Subject): Plate {
  const kind = { ...PRAWN, ...PRAWNS[species.id] };
  const coat = coatOf(species);
  const line = curve(
    [
      [0.12, 0.005],
      [0.26, -0.008],
      [0.4, -0.018],
      [0.54, -0.045],
      [0.68, -0.042],
      [0.8, 0.005],
      [0.9, 0.078],
    ],
    8,
  );
  const top = (t: number) =>
    between([0.014, 0.058, 0.077, 0.075, 0.065, 0.048, 0.03], t) * kind.stout;
  const low = (t: number) =>
    between([0.014, 0.06, 0.074, 0.07, 0.06, 0.044, 0.028], t) * kind.stout;
  const middle = (x: number) => {
    const k = line.findIndex((p) => p[0] >= x);
    return k < 0 ? line[line.length - 1][1] : line[k][1];
  };
  const glass = coat.glass;
  // Clear shrimps wear short dashes in rows.
  const dash = (x: number, y: number) => {
    const row = (y - middle(x)) / 0.026 + 0.5;
    const u = x * 24 + Math.floor(row) * 0.5;
    return (
      0.8 *
      ramp(
        0.32,
        0.22,
        Math.hypot((u - Math.floor(u) - 0.5) * 0.9, (row - Math.floor(row) - 0.5) * 1.5),
      )
    );
  };
  const marks = glass
    ? [{ colour: rgbOf(species.look.secondary), at: dash }]
    : marksAlong(
        species,
        0.12,
        0.92,
        middle,
        (x) => (top((x - 0.12) / 0.78) + low((x - 0.12) / 0.78)) / 2,
      );
  const tint = glass ? mix(coat.body, PAPER, 0.15) : coat.body;
  const accent = rgbOf(species.look.secondary);
  const feelers = [
    curve(
      [
        [0.11, -0.004],
        [0.0, 0.0],
        [-0.1 * kind.antennae, 0.07 * kind.antennae],
        [-0.12 * kind.antennae, 0.19 * kind.antennae],
      ],
      6,
    ),
    curve(
      [
        [0.11, -0.012],
        [0.02, -0.075],
        [0.08, -0.17 * kind.antennae],
        [0.3, -0.225 * kind.antennae],
        [0.5, -0.2 * kind.antennae],
      ],
      6,
    ),
    curve(
      [
        [0.11, -0.012],
        [0.0, -0.045],
        [-0.09, -0.09],
      ],
      6,
    ),
    curve(
      [
        [0.11, -0.008],
        [0.0, -0.018],
        [-0.1, -0.03],
      ],
      6,
    ),
  ];
  const tailTip = at(line, 1);
  const blades = fanBlades(tailTip, 0.62, 0.115, 5, 0.95);
  const rostrum: Point[] = [
    [0.2, -0.05 * kind.stout],
    [0.13, -0.03],
    [0.12 - kind.rostrum, -0.036 - kind.rostrum * 0.12],
    [0.12, -0.008],
  ];
  const legs = Array.from({ length: 5 }, (_, i) => {
    const x = 0.2 + i * 0.042;
    const y = 0.045 * kind.stout;
    const forward = i < 2 ? -1 : -0.2 + (i - 2) * 0.35;
    return curve(
      [
        [x, y],
        [x + forward * 0.05, y + 0.05],
        [x + forward * 0.075 - 0.02, y + 0.115],
      ],
      4,
    );
  });
  const arm = kind.arms ?? 0;
  const arms = arm
    ? [0, 1].map((i) =>
        curve(
          [
            [0.22, 0.04],
            [0.14, 0.09 - i * 0.02],
            [0.05, 0.05 - i * 0.03],
            [0.12 - arm * 0.95, 0.05 - i * 0.055],
          ],
          6,
        ),
      )
    : [];
  const box = boxOf([
    ...line,
    ...feelers.flat(),
    ...blades.flat(),
    ...legs.flat(),
    ...arms.flat(),
    ...rostrum,
    [0.5, -0.13 * kind.stout],
    [0.5, 0.115 * kind.stout],
  ]);
  return {
    box,
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      const pale = middling(mix(coat.body, PAPER, 0.42));
      for (const f of feelers)
        b.limb(f, (t) => 0.0062 * (1 - t * 0.75), middling(mix(accent, PAPER, glass ? 0.2 : 0.4)));
      // Legs of the far side, then the leaves it swims with.
      for (const leg of legs)
        b.limb(
          leg.map(([x, y]): Point => [x + 0.018, y - 0.006]),
          (t) => 0.0085 * (1 - t * 0.6),
          mix(pale, INK, 0.14),
        );
      for (let i = 0; i < 5; i++) {
        const t = 0.44 + i * 0.105;
        const [x, y] = at(line, t);
        const root = y + low(t) * 0.94;
        b.part(
          blob(
            [
              [x - 0.012, root],
              [x + 0.018, root],
              [x + 0.052, root + 0.05],
              [x + 0.036, root + 0.062],
              [x + 0.008, root + 0.036],
            ],
            4,
          ),
          { colour: pale, glass, line: 0.6, round: 0.2 },
        );
      }
      for (const blade of blades)
        b.part(blade, { colour: mix(tint, accent, 0.18), glass, line: 0.7, round: 0.3 });
      // The rings of the abdomen, each over the one behind it.
      for (let i = 5; i >= 0; i--) {
        const [from, to] = [0.37 + i * 0.105, 0.37 + (i + 1) * 0.105 + 0.03];
        const piece = Array.from({ length: 9 }, (_, k) =>
          at(line, lerp(from, Math.min(1, to), k / 8)),
        );
        const ring = sleeve(piece, (t) => {
          const s = lerp(from, Math.min(1, to), t);
          return [
            top(s) * (1 - 0.06 * t),
            low(s) * (1 + 0.2 * Math.sin(Math.PI * clamp(t * 1.06, 0, 1))),
          ];
        });
        b.part(ring, {
          colour: tint,
          marks,
          glass,
          line: 0.75,
          round: 0.34,
          pale: glass ? 0.2 : 0.3,
        });
      }
      b.part(rostrum, {
        colour: mix(tint, accent, species.id === "red-nose-shrimp" ? 0.9 : 0.2),
        line: 0.7,
        round: 0,
        glass,
      });
      if (scale > 140) {
        const teeth = new Ink(0);
        for (let i = 1; i < 8; i++) {
          const x = lerp(0.13, 0.12 - kind.rostrum * 0.8, i / 8);
          const y = lerp(-0.03, -0.036 - kind.rostrum * 0.1, i / 8);
          teeth.line(
            [
              [x + 0.006, y],
              [x - 0.001, y - 0.008],
            ],
            tail(b.cut.line),
          );
        }
        teeth.print(c, css(INK, 0.9));
      }
      // The shield over head and chest.
      const chest = Array.from({ length: 17 }, (_, k) => at(line, (k / 16) * 0.44));
      const shield = sleeve(chest, (t) => {
        const end = ramp(1, 0.86, t);
        return [
          top(t * 0.44) * (0.5 + 0.5 * end) + 0.002,
          low(t * 0.44) * (0.62 + 0.38 * end) * 1.06,
        ];
      });
      b.part(
        shield,
        { colour: tint, marks, glass, round: 0.36, pale: glass ? 0.2 : 0.35 },
        (ink) => {
          ink.line(
            curve(
              [
                [0.19, -0.02],
                [0.215, 0.012],
                [0.2, 0.042],
              ],
              5,
            ),
            swell(b.cut.line),
          );
          ink.line(
            curve(
              [
                [0.36, -0.05],
                [0.385, 0.0],
                [0.36, 0.045],
              ],
              5,
            ),
            swell(b.cut.hair),
          );
        },
      );
      for (const leg of legs) {
        b.limb(leg, (t) => 0.0098 * (1 - t * 0.6), pale);
      }
      if (kind.fans)
        for (const [x, y] of [
          [0.05, 0.075],
          [0.1, 0.12],
        ] as const) {
          b.limb(
            curve(
              [
                [0.21, 0.045],
                [0.14, 0.03 + y * 0.5],
                [x, y],
              ],
              5,
            ),
            0.013,
            pale,
          );
          const hairs = new Ink(0);
          for (let i = 0; i < Math.min(19, scale / 14); i++) {
            const a = Math.PI * (0.72 + (i / 18) * 0.62);
            const reach = 0.075 * (0.8 + 0.2 * Math.sin((i / 18) * Math.PI));
            hairs.line(
              curve(
                [
                  [x, y],
                  [x + Math.cos(a) * reach * 0.6, y - Math.sin(a) * reach * 0.52],
                  [x + Math.cos(a) * reach, y - Math.sin(a) * reach * 0.75],
                ],
                3,
              ),
              (t) => Math.max(b.cut.px, 0.0032) * (1 - t * 0.5),
            );
          }
          hairs.print(c, css(mix(accent, PAPER, 0.3)));
        }
      for (const a of arms) {
        b.limb(a, (t) => 0.012 + 0.006 * ramp(0.5, 0.8, t), middling(mix(accent, PAPER, 0.35)));
        const [x, y] = a[a.length - 1];
        b.limb(
          curve(
            [
              [x + 0.004, y - 0.004],
              [x - 0.03, y - 0.012],
              [x - 0.062, y - 0.002],
            ],
            4,
          ),
          (t) => 0.009 * (1 - t * 0.7),
          middling(mix(accent, PAPER, 0.35)),
        );
        b.limb(
          curve(
            [
              [x + 0.004, y + 0.004],
              [x - 0.03, y + 0.01],
              [x - 0.06, y + 0.003],
            ],
            4,
          ),
          (t) => 0.007 * (1 - t * 0.7),
          middling(mix(accent, PAPER, 0.35)),
        );
      }
      b.limb(
        [
          [0.15, -0.018],
          [0.132, -0.034],
        ],
        0.012,
        tint,
      );
      b.eye(0.128, -0.037, 0.0145, null);
    },
  };
}

/** Triops: a shield over most of the body, a ringed tail and two threads. */
function triopsPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const back = curve(
    [
      [0.42, 0.0],
      [0.56, -0.005],
      [0.7, 0.0],
      [0.78, 0.004],
    ],
    6,
  );
  const threads = [
    curve(
      [
        [0.77, 0],
        [0.9, -0.05],
        [1.05, -0.11],
      ],
      6,
    ),
    curve(
      [
        [0.77, 0.006],
        [0.92, 0.04],
        [1.07, 0.09],
      ],
      6,
    ),
  ];
  const feelers = [
    [-0.03, 0.12],
    [0.02, 0.15],
    [0.07, 0.17],
  ].map(([x, y]) =>
    curve(
      [
        [0.1, 0.05],
        [x + 0.03, y * 0.7],
        [x, y],
      ],
      5,
    ),
  );
  const shield = blob(
    [
      [0.02, 0.03],
      [0.06, -0.06],
      [0.2, -0.125],
      [0.36, -0.12],
      [0.5, -0.07],
      [0.565, 0.005],
      [0.5, 0.03],
      [0.4, 0.07],
      [0.2, 0.095],
      [0.06, 0.08],
    ],
    6,
  );
  return {
    box: boxOf([...shield, ...threads.flat(), ...feelers.flat()]),
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      const accent = mix(rgbOf(species.look.secondary), PAPER, 0.25);
      for (const f of [...feelers, ...threads]) b.limb(f, (t) => 0.011 * (1 - t * 0.7), accent);
      const count = Math.min(12, Math.floor(scale / 16));
      for (let i = count - 1; i >= 0; i--) {
        const piece = [0, 0.5, 1].map((k) => at(back, clamp((i + k * 1.25) / count, 0, 1)));
        b.part(
          sleeve(piece, () => [lerp(0.034, 0.016, i / count), lerp(0.034, 0.016, i / count)]),
          { colour: accent, line: 0.7, round: 0.4 },
        );
      }
      for (let i = 0; i < 9; i++)
        b.limb(
          curve(
            [
              [0.12 + i * 0.045, 0.06],
              [0.13 + i * 0.046, 0.1],
              [0.16 + i * 0.046, 0.118],
            ],
            3,
          ),
          (t) => 0.012 * (1 - t * 0.6),
          accent,
        );
      b.part(shield, { colour: coat.body, round: 0.34, grain: true }, (ink) => {
        ink.line(
          curve(
            [
              [0.1, -0.05],
              [0.3, -0.055],
              [0.55, 0.0],
            ],
            8,
          ),
          swell(b.cut.line * 1.2),
        );
        ink.line(
          curve(
            [
              [0.16, -0.09],
              [0.2, -0.03],
              [0.15, 0.06],
            ],
            8,
          ),
          swell(b.cut.line),
        );
        ink.line(
          curve(
            [
              [0.26, -0.1],
              [0.36, -0.03],
              [0.3, 0.06],
            ],
            8,
          ),
          swell(b.cut.hair),
        );
      });
      b.eye(0.1, -0.034, 0.013, [200, 170, 90]);
      b.eye(0.128, -0.046, 0.011, [200, 170, 90]);
    },
  };
}

function crayfishPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const small = species.scientific.startsWith("Cambarellus");
  const reach = small ? 0.62 : 1;
  const accent = rgbOf(species.look.secondary);
  const line = curve(
    [
      [0.16, 0.0],
      [0.3, -0.012],
      [0.44, -0.02],
      [0.56, -0.036],
      [0.68, -0.03],
      [0.79, 0.012],
      [0.87, 0.075],
    ],
    8,
  );
  const top = (t: number) => between([0.014, 0.058, 0.078, 0.066, 0.058, 0.05, 0.036], t);
  const low = (t: number) => between([0.014, 0.056, 0.072, 0.056, 0.05, 0.044, 0.034], t);
  const middle = (x: number) => (line.find((p) => p[0] >= x) ?? line[line.length - 1])[1];
  const marks = marksAlong(
    species,
    0.16,
    0.9,
    middle,
    (x) => (top((x - 0.16) / 0.71) + low((x - 0.16) / 0.71)) / 2,
  );
  const feelers = [
    curve(
      [
        [0.15, 0],
        [0.04, -0.07],
        [0.1, -0.2],
        [0.34, -0.26],
        [0.58, -0.22],
      ],
      7,
    ),
    curve(
      [
        [0.15, 0.004],
        [0.02, -0.03],
        [-0.1, -0.12],
        [-0.12, -0.24],
      ],
      7,
    ),
  ];
  const legs = Array.from({ length: 4 }, (_, i) => {
    const x = 0.3 + i * 0.052;
    const lean = -0.06 + i * 0.045;
    return curve(
      [
        [x, 0.05],
        [x + lean, 0.062],
        [x + lean * 1.9 - 0.012, 0.155],
      ],
      5,
    );
  });
  /** An arm with its claw: elbow, wrist, and the two fingers. */
  const claw = (dx: number, dy: number, size: number) => {
    const put = ([x, y]: Point): Point => [
      0.27 + (x - 0.27) * size + dx,
      0.05 + (y - 0.05) * size + dy,
    ];
    return {
      arm: [
        curve(
          [
            [0.27, 0.045],
            [0.23, 0.115],
            [0.17, 0.135],
          ],
          5,
        ).map(put),
        curve(
          [
            [0.18, 0.138],
            [0.13, 0.122],
            [0.105, 0.085],
          ],
          5,
        ).map(put),
      ],
      palm: blob(
        [
          [0.125, 0.08],
          [0.1, 0.108],
          [0.03, 0.12],
          [-0.06, 0.088],
          [-0.15, 0.028],
          [-0.065, 0.048],
          [-0.012, 0.05],
          [0.0, 0.036],
          [-0.02, 0.0],
          [0.05, 0.012],
          [0.105, 0.045],
        ],
        5,
      ).map(put),
      finger: blob(
        [
          [0.012, 0.046],
          [-0.022, 0.012],
          [-0.075, -0.012],
          [-0.148, 0.012],
          [-0.075, 0.014],
          [-0.018, 0.05],
        ],
        5,
      ).map(put),
    };
  };
  const near = claw(0, 0, reach);
  const far = claw(0.035, -0.045, reach * 0.9);
  const tailTip = at(line, 0.98);
  const blades = fanBlades(tailTip, 0.72, 0.14, 5, 1.25);
  return {
    box: boxOf([
      ...feelers.flat(),
      ...legs.flat(),
      ...near.palm,
      ...near.finger,
      ...far.palm,
      ...far.finger,
      ...near.arm.flat(),
      ...blades.flat(),
      [0.4, -0.1],
    ]),
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      const pale = mix(coat.body, PAPER, 0.22);
      const nipper = species.look.pattern === "two-tone" ? mix(coat.body, accent, 0.4) : coat.body;
      const one = ({ arm, palm, finger }: typeof near, colour: Rgb) => {
        b.limb(arm[0], (t) => 0.024 * reach * (0.8 + t * 0.5), colour);
        b.limb(arm[1], (t) => 0.03 * reach * (0.9 + 0.2 * Math.sin(t * 3)), colour);
        b.part(finger, { colour, line: 0.85, round: 0.4 });
        b.part(palm, { colour, line: 0.95, round: 0.36, grain: true });
      };
      for (const f of feelers)
        b.limb(f, (t) => 0.0095 * (1 - t * 0.78), middling(mix(accent, PAPER, 0.35)));
      one(far, mix(nipper, INK, 0.18));
      for (const leg of legs)
        b.limb(
          leg.map(([x, y]): Point => [x + 0.025, y - 0.01]),
          (t) => 0.014 * (1 - t * 0.55),
          mix(pale, INK, 0.16),
        );
      for (const blade of blades)
        b.part(blade, { colour: coat.body, line: 0.8, round: 0.3 }, (ink) =>
          ink.line([blade[0], blade[Math.floor(blade.length / 2)]], tail(b.cut.line)),
        );
      for (let i = 5; i >= 0; i--) {
        const [from, to] = [0.44 + i * 0.092, 0.44 + (i + 1) * 0.092 + 0.022];
        const piece = Array.from({ length: 9 }, (_, k) =>
          at(line, lerp(from, Math.min(1, to), k / 8)),
        );
        b.part(
          sleeve(piece, (t) => {
            const s = lerp(from, Math.min(1, to), t);
            return [top(s), low(s) * (1 + 0.24 * Math.sin(Math.PI * clamp(t, 0, 1)))];
          }),
          { colour: coat.body, marks, line: 0.85, round: 0.34 },
        );
      }
      const chest = Array.from({ length: 19 }, (_, k) => at(line, (k / 18) * 0.5));
      b.part(
        sleeve(chest, (t) => [
          top(t * 0.5) * (0.62 + 0.38 * ramp(1, 0.9, t)),
          low(t * 0.5) * (0.7 + 0.3 * ramp(1, 0.9, t)),
        ]),
        { colour: coat.body, marks, round: 0.34, grain: true },
        (ink) => {
          ink.line(
            curve(
              [
                [0.33, -0.08],
                [0.365, -0.03],
                [0.32, 0.03],
                [0.26, 0.045],
              ],
              7,
            ),
            swell(b.cut.outline),
          );
          ink.line(
            curve(
              [
                [0.38, -0.045],
                [0.46, -0.04],
                [0.53, -0.045],
              ],
              6,
            ),
            swell(b.cut.line),
          );
          ink.line(
            curve(
              [
                [0.19, 0.012],
                [0.25, 0.012],
                [0.31, 0.0],
              ],
              5,
            ),
            swell(b.cut.hair),
          );
        },
      );
      b.part(
        [
          [0.24, -0.046],
          [0.17, -0.034],
          [0.1, -0.032],
          [0.16, -0.008],
          [0.22, -0.012],
        ],
        { colour: coat.body, line: 0.8, round: 0.3 },
      );
      for (const leg of legs) b.limb(leg, (t) => 0.0165 * (1 - t * 0.55), pale);
      one(near, nipper);
      b.eye(0.178, -0.022, 0.015, null);
    },
  };
}

function crabPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const { id } = species;
  const spidery = id === "freshwater-spider-crab" || id === "thai-micro-crab";
  const accent = rgbOf(species.look.secondary);
  const w = spidery ? 0.15 : 0.25;
  const shell = blob(
    [
      [-w, -0.045],
      [-w * 0.72, -0.12],
      [0, -0.145],
      [w * 0.72, -0.12],
      [w, -0.045],
      [w * 0.84, 0.05],
      [w * 0.4, 0.096],
      [0, 0.1],
      [-w * 0.4, 0.096],
      [-w * 0.84, 0.05],
    ],
    6,
  );
  const long = spidery ? 1.5 : 1;
  const legs = [-1, 1].flatMap((s) =>
    Array.from({ length: 4 }, (_, i): { s: number; i: number; upper: Point[]; lower: Point[] } => {
      const base: Point = [s * w * (0.94 - i * 0.05), 0.0 + i * 0.014];
      const knee: Point = [s * (w + (0.1 + 0.045 * i) * long), -0.115 + i * 0.045];
      const foot: Point = [s * (w + (0.17 + 0.03 * i) * long + 0.02), 0.19 - i * 0.012];
      return {
        s,
        i,
        upper: curve(
          [base, [lerp(base[0], knee[0], 0.55), lerp(base[1], knee[1], 0.7) - 0.012], knee],
          5,
        ),
        lower: curve([knee, [lerp(knee[0], foot[0], 0.62), lerp(knee[1], foot[1], 0.4)], foot], 5),
      };
    }),
  );
  const nippers = [-1, 1].map((s) => {
    const size = (id === "fiddler-crab" ? (s < 0 ? 1.7 : 0.6) : spidery ? 0.5 : 1) * 1;
    const [x, y] = [s * w * 0.52, 0.15];
    const put = (p: Point): Point => [x + -s * p[0] * size, y + p[1] * size];
    return {
      s,
      arm: curve(
        [
          [s * w * 0.72, 0.055],
          [s * (w * 0.98 + 0.02), 0.1],
          [x + s * 0.055 * size, y + 0.012],
        ],
        5,
      ),
      palm: blob(
        [
          [-0.06, -0.02],
          [-0.055, 0.04],
          [0.0, 0.055],
          [0.06, 0.04],
          [0.12, 0.012],
          [0.055, 0.012],
          [0.024, 0.0],
          [0.02, -0.03],
          [-0.02, -0.045],
        ],
        5,
      ).map(put),
      finger: blob(
        [
          [0.012, -0.03],
          [0.06, -0.04],
          [0.116, -0.004],
          [0.066, -0.012],
          [0.026, 0.004],
        ],
        5,
      ).map(put),
    };
  });
  return {
    box: boxOf(
      [
        ...shell,
        ...legs.flatMap((l) => [...l.upper, ...l.lower]),
        ...nippers.flatMap((n) => [...n.palm, ...n.finger, ...n.arm]),
        [0, -0.19],
      ],
      0.004,
    ),
    print(c, scale) {
      const b = new Bench(c, scale, hash(id));
      const two = species.look.pattern === "two-tone";
      const limb = mix(coat.body, PAPER, 0.18);
      for (const { upper, lower, i } of legs.toReversed()) {
        const thick = (spidery ? 0.017 : 0.032) * (1 - i * 0.07);
        b.limb(lower, (t) => thick * 0.72 * (1 - t * 0.78), limb);
        b.limb(upper, (t) => thick * (0.8 + 0.35 * Math.sin(Math.PI * t)), limb);
      }
      for (const s of [-1, 1]) {
        b.limb(
          [
            [s * w * 0.32, -0.115],
            [s * w * 0.36, -0.165],
          ],
          0.013,
          limb,
        );
        b.eye(s * w * 0.36, -0.17, 0.017, null);
      }
      const marks = marksAlong(
        species,
        -w,
        w,
        () => -0.02,
        () => 0.12,
      );
      const shield = two
        ? [
            {
              colour: accent,
              at: (x: number, y: number) =>
                ramp(-0.03, -0.075, y + (b.noise(x * 30, y * 30) - 0.5) * 0.03) *
                ramp(w * 0.95, w * 0.5, Math.abs(x)),
            },
          ]
        : marks;
      b.part(shell, { colour: coat.body, marks: shield, round: 0.36, grain: true }, (ink) => {
        // The furrow in the shape of an H, and the joint under the brow.
        for (const s of [-1, 1]) {
          ink.line(
            curve(
              [
                [s * w * 0.3, -0.1],
                [s * w * 0.22, -0.03],
                [s * w * 0.36, 0.03],
              ],
              6,
            ),
            swell(b.cut.line * 1.2),
          );
          ink.line(
            curve(
              [
                [s * w * 0.86, -0.02],
                [s * w * 0.5, 0.018],
                [s * w * 0.3, 0.004],
              ],
              6,
            ),
            swell(b.cut.line),
          );
        }
        ink.line(
          [
            [-w * 0.24, -0.026],
            [w * 0.24, -0.026],
          ],
          swell(b.cut.line),
        );
        ink.line(
          curve(
            [
              [-w * 0.6, 0.066],
              [0, 0.05],
              [w * 0.6, 0.066],
            ],
            7,
          ),
          swell(b.cut.line * 1.1),
        );
      });
      for (const { arm, palm, finger } of nippers) {
        const colour = two || species.look.pattern === "translucent" ? accent : coat.body;
        b.limb(arm, spidery ? 0.018 : 0.036, coat.body);
        b.part(finger, { colour, line: 0.9, round: 0.4 });
        b.part(palm, { colour, line: 0.95, round: 0.4 });
        if (id !== "pom-pom-crab") continue;
        // Tufts of hair it carries on its claws.
        const tuft = new Ink(0);
        const [x, y] = palm[0];
        for (let i = 0; i < 60; i++) {
          const a = b.noise(i * 3.7, 1) * Math.PI * 2;
          const r = 0.03 + 0.028 * b.noise(i * 1.9, 5);
          tuft.line(
            [
              [x, y + 0.02],
              [x + Math.cos(a) * r, y + 0.02 + Math.sin(a) * r],
            ],
            tail(Math.max(b.cut.px, 0.004)),
          );
        }
        tuft.print(c, css(mix(accent, INK, 0.25)));
      }
    },
  };
}

type Coil = "spire" | "round" | "flat" | "cap";
interface ShellBuild {
  coil: Coil;
  /** Length from the mouth to the tip, and the width of the last whorl, as a share of it. */
  length: number;
  wide: number;
  whorls: number;
  /** How much narrower each whorl is. */
  growth: number;
  /** Degrees above the ground the tip points to. */
  lift: number;
  /** How much each whorl bulges. */
  bulge: number;
  ribs?: number;
  spines?: boolean;
  snout?: boolean;
}
const SPIRE: ShellBuild = {
  coil: "spire",
  length: 0.74,
  wide: 0.27,
  whorls: 8,
  growth: 0.8,
  lift: 14,
  bulge: 0.1,
};
const ROUND: ShellBuild = {
  coil: "round",
  length: 0.36,
  wide: 1.2,
  whorls: 4,
  growth: 0.5,
  lift: 38,
  bulge: 0.14,
};
const SHELL: Record<string, Partial<ShellBuild>> = {
  "assassin-snail": {
    ...SPIRE,
    length: 0.62,
    wide: 0.42,
    whorls: 6,
    growth: 0.72,
    lift: 24,
    ribs: 0.7,
  },
  "malaysian-trumpet-snail": { ...SPIRE, wide: 0.3, whorls: 8, ribs: 0.5 },
  "chopstick-snail": { ...SPIRE, length: 0.84, wide: 0.17, whorls: 11, growth: 0.85, lift: 10 },
  "brotia-pagodula-snail": {
    ...SPIRE,
    length: 0.72,
    wide: 0.36,
    whorls: 6,
    growth: 0.77,
    spines: true,
    ribs: 0.5,
  },
  "lava-snail": {
    ...SPIRE,
    length: 0.86,
    wide: 0.2,
    whorls: 11,
    growth: 0.84,
    lift: 11,
    bulge: 0.04,
  },
  "rabbit-snail": {
    ...SPIRE,
    length: 0.74,
    wide: 0.28,
    whorls: 8,
    growth: 0.81,
    ribs: 1,
    snout: true,
  },
  "great-pond-snail": {
    ...ROUND,
    length: 0.5,
    wide: 0.66,
    whorls: 5,
    growth: 0.55,
    lift: 30,
    bulge: 0.12,
  },
  "bladder-snail": { ...ROUND, length: 0.36, wide: 0.86, growth: 0.4, lift: 28 },
  "japanese-trapdoor-snail": {
    ...ROUND,
    length: 0.44,
    wide: 0.88,
    whorls: 5,
    growth: 0.6,
    lift: 36,
  },
  "mystery-snail": { ...ROUND, growth: 0.46 },
  "zebra-apple-snail": { ...ROUND, wide: 1.24, growth: 0.42, lift: 34 },
  "ramshorn-snail": { coil: "flat" },
  "colombian-giant-ramshorn-snail": { coil: "flat" },
  "nerite-snail": { coil: "cap" },
  "military-helmet-snail": { coil: "cap" },
  "clithon-sowerianum-var-pink-lady": { coil: "cap" },
  "bumblebee-horn-snail": { coil: "cap", spines: true },
};

function snailPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const build: ShellBuild = { ...ROUND, ...SHELL[species.id] };
  const { look } = species;
  const accent = rgbOf(species.look.secondary);
  const flesh: Rgb = look.pattern === "two-tone" ? accent : mix([152, 140, 116], coat.body, 0.2);
  const mouth: Point = build.coil === "spire" ? [0.33, 0.03] : [0.42, -0.055];
  const foot = blob(
    build.snout
      ? [
          [0.0, 0.13],
          [0.03, 0.085],
          [0.12, 0.05],
          [0.22, 0.04],
          [0.4, 0.07],
          [0.6, 0.13],
          [0.72, 0.185],
          [0.5, 0.2],
          [0.16, 0.2],
          [0.1, 0.16],
          [0.04, 0.155],
        ]
      : [
          [0.03, 0.175],
          [0.03, 0.12],
          [0.09, 0.075],
          [0.18, 0.06],
          [0.34, 0.07],
          [0.56, 0.12],
          [0.75, 0.185],
          [0.5, 0.2],
          [0.12, 0.2],
        ],
    6,
  );
  const feelers = [
    curve(
      [
        [0.1, 0.085],
        [0.04, 0.02],
        [-0.05, -0.02],
      ],
      5,
    ),
    curve(
      [
        [0.13, 0.075],
        [0.1, 0.0],
        [0.05, -0.06],
      ],
      5,
    ),
  ];
  const rad = (build.lift * Math.PI) / 180;
  const [ax, ay] = [Math.cos(rad), -Math.sin(rad)];
  // The whorls from the mouth of the shell to its tip.
  const sizes = Array.from({ length: build.whorls }, (_, i) => build.growth ** i);
  const sum = sizes.reduce((a, s) => a + s, 0);
  const R = (build.length * build.wide) / 2;
  const whorls: { from: number; to: number; r0: number; r1: number }[] = [];
  let run = 0;
  sizes.forEach((s, i) => {
    const next = run + (s / sum) * build.length;
    whorls.push({
      from: run,
      to: next,
      r0: R * build.growth ** (i * 0.96),
      r1: i === build.whorls - 1 ? 0.004 : R * build.growth ** ((i + 1) * 0.96),
    });
    run = next;
  });
  const put = (s: number, v: number): Point => [
    mouth[0] + ax * s - ay * v,
    mouth[1] + ay * s + ax * v,
  ];
  const slant = build.coil === "round" ? 0.34 : 0.42;
  /** Where the seam before whorl `i` runs. It bows towards the mouth, and the last whorl ends in a round lip. */
  const seam = (i: number, r: number, v: number): number =>
    -slant * 0.5 * r * v - (i ? 0.26 : build.coil === "round" ? 0.8 : 0.62) * r * (1 - v * v);
  const whorl = ({ from, to, r0, r1 }: (typeof whorls)[number], i: number): Point[] => {
    const side = (v: number) =>
      Array.from({ length: 9 }, (_, k): Point => {
        const t = k / 8;
        const r =
          lerp(r0, r1, t) + build.bulge * (i ? 1 : 1.9) * (r0 - r1 * 0.3) * Math.sin(Math.PI * t);
        return put(lerp(from, to, t) - slant * 0.5 * r * v, r * v);
      });
    const lip = Array.from({ length: 11 }, (_, k): Point => {
      const v = Math.cos((k / 10) * Math.PI);
      return put(from + seam(i, r0, v), r0 * v);
    });
    return soften([...lip, ...side(-1).slice(1), ...side(1).slice(1).reverse()], 2);
  };
  const shapes = whorls.map(whorl);
  const centre: Point = [0.44, -0.045];
  const disc = 0.235;
  const cap = blob(
    [
      [0.13, 0.12],
      [0.12, 0.0],
      [0.2, -0.12],
      [0.36, -0.185],
      [0.54, -0.16],
      [0.67, -0.06],
      [0.7, 0.05],
      [0.62, 0.13],
      [0.4, 0.15],
    ],
    7,
  );
  const apex: Point = [0.63, 0.03];
  const outline =
    build.coil === "flat"
      ? ([
          [centre[0], centre[1] - disc],
          [centre[0] + disc, centre[1]],
        ] as Point[])
      : build.coil === "cap"
        ? cap
        : shapes.flat();
  const horns = build.spines
    ? build.coil === "cap"
      ? [
          [0.3, -0.16, -0.3],
          [0.43, -0.185, -0.05],
          [0.56, -0.15, 0.25],
        ].map(([x, y, l]): Point[] =>
          curve(
            [
              [x, y + 0.012],
              [x + l * 0.06, y - 0.05],
              [x + l * 0.2, y - 0.1],
            ],
            4,
          ),
        )
      : whorls
          .slice(0, 5)
          .flatMap((w): Point[][] => [
            [put(w.to, -w.r1 * 1.02), put(w.to - 0.012, -w.r1 - 0.035 * (w.r1 / R))],
          ])
    : [];
  return {
    box: boxOf([...foot, ...feelers.flat(), ...outline, ...horns.flat()], 0.004),
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      for (const f of feelers) b.limb(f, (t) => 0.0125 * (1 - t * 0.7), flesh);
      b.part(
        foot,
        {
          colour: flesh,
          round: 0.3,
          grain: true,
          marks:
            species.id === "assassin-snail"
              ? [{ colour: INK, at: (x, y) => ramp(0.52, 0.6, b.mottle(x, y, 46)) * 0.7 }]
              : [],
        },
        (ink) => {
          if (build.snout)
            for (let i = 0; i < 9; i++)
              ink.line(
                curve(
                  [
                    [0.03 + i * 0.022, 0.078 - i * 0.004],
                    [0.038 + i * 0.022, 0.12],
                    [0.032 + i * 0.022, 0.155],
                  ],
                  3,
                ),
                swell(b.cut.hair),
              );
          ink.line(
            [
              [0.06, 0.182],
              [0.68, 0.186],
            ],
            swell(b.cut.line),
          );
        },
      );
      b.eye(build.snout ? 0.112 : 0.108, build.snout ? 0.078 : 0.098, 0.0085, null);
      for (const h of horns) b.limb(h, (t) => 0.02 * (1 - t * 0.85), mix(coat.body, INK, 0.2));
      if (build.coil === "flat") flat(b);
      else if (build.coil === "cap") dome(b);
      else {
        for (let i = 0; i < shapes.length; i++) spiral(b, i);
      }
    },
  };

  function spiral(b: Bench, i: number): void {
    const w = whorls[i];
    const place = (x: number, y: number): readonly [number, number] => {
      const [dx, dy] = [x - mouth[0], y - mouth[1]];
      const v = -dx * ay + dy * ax;
      const s = dx * ax + dy * ay;
      const r = lerp(w.r0, w.r1, clamp((s - w.from) / (w.to - w.from), 0, 1));
      const q = clamp(v / (r || 1), -1, 1);
      return [(s - seam(i, r, q) - w.from) / (w.to - w.from), q];
    };
    const marks =
      look.pattern === "vertical-bars" || look.pattern === "lateral-stripe"
        ? [
            {
              colour: accent,
              at: (x: number, y: number) => {
                const [t] = place(x, y);
                const n = look.pattern === "lateral-stripe" ? (i ? 2 : 4) : 1;
                const q = (((t * n) % 1) + 1) % 1;
                return ramp(0.27, 0.2, Math.abs(q - 0.5));
              },
            },
          ]
        : [
            {
              colour: accent,
              at: (x: number, y: number) =>
                (look.pattern === "spots"
                  ? ramp(0.56, 0.63, b.mottle(x, y, 30))
                  : 0.42 * ramp(0.5, 0.75, b.noise(x * 12, y * 30))) *
                (look.pattern === "two-tone" ? 0.3 : 1),
            },
            // The oldest whorls are worn pale.
            {
              colour: mix(PAPER, coat.body, 0.4),
              at: () => 0.5 * ramp(0.62, 1, i / shapes.length),
            },
          ];
    b.part(
      shapes[i],
      {
        colour: coat.body,
        marks,
        round: build.coil === "round" ? 0.34 : 0.42,
        line: 0.85,
        pale: 0.12,
      },
      (ink) => {
        const ribs = build.ribs ?? 0;
        const wide = (w.r0 * 2 * b.scale) / (ribs ? 9 : 7);
        const count = Math.min(ribs ? 11 : 16, Math.floor(wide));
        for (let k = 1; k < count; k++) {
          const v = Math.sin(((k / count) * 2 - 1) * 1.35);
          const line = [0, 0.33, 0.66, 1].map((t): Point => {
            const r = lerp(w.r0, w.r1, t);
            return put(
              lerp(w.from, w.to, t) + lerp(seam(i, r, v), seam(i + 1, r, v), t),
              r * v + (w.to - w.from) * 0.12 * Math.sin(Math.PI * t),
            );
          });
          ink.line(
            line,
            (t) =>
              (ribs ? b.cut.line * (0.6 + ribs * 0.8) : b.cut.hair * 0.9) *
              Math.sqrt(Math.sin(Math.PI * clamp(t, 0.03, 0.97))) *
              (0.5 + 0.7 * Math.abs(v)),
          );
        }
      },
    );
  }

  function flat(b: Bench): void {
    const turns = 3.2;
    const shrink = 0.6;
    /** Radius of the outer edge after `t` turns inwards. */
    const radius = (t: number) => disc * shrink ** t;
    const spin = (a: number, t: number): Point => [
      centre[0] + Math.cos(a) * radius(t),
      centre[1] + Math.sin(a) * radius(t) * 0.97,
    ];
    const rim = Array.from({ length: 73 }, (_, k) =>
      spin(Math.PI * 0.75 + (k / 72) * Math.PI * 2, k / 72),
    );
    // The last whorl ends in a round lip.
    const shell: Point[] = [
      ...rim,
      ...curve([rim[72], spin(Math.PI * 0.75 - 0.16, 0.42), rim[0]], 5).slice(1, -1),
    ];
    const lane = (x: number, y: number) => {
      const [dx, dy] = [x - centre[0], (y - centre[1]) / 0.97];
      const r = Math.hypot(dx, dy) || 1e-4;
      let a = Math.atan2(dy, dx) - Math.PI * 0.75;
      while (a < 0) a += Math.PI * 2;
      const t = Math.log(r / disc) / Math.log(shrink) - a / (Math.PI * 2);
      return [((t % 1) + 1) % 1, a, t] as const;
    };
    const marks = [
      {
        colour: INK,
        at: (x: number, y: number) =>
          0.34 * ramp(0.72, 1, lane(x, y)[0]) + 0.2 * ramp(0.12, 0, lane(x, y)[0]),
      },
      ...(look.pattern === "lateral-stripe"
        ? [
            {
              colour: accent,
              at: (x: number, y: number) =>
                ramp(0.1, 0.06, Math.abs(((lane(x, y)[0] * 3.2) % 1) - 0.5) / 2.2),
            },
          ]
        : [
            {
              colour: accent,
              at: (x: number, y: number) => 0.4 * ramp(0.5, 0.8, b.noise(lane(x, y)[1] * 9, 3)),
            },
          ]),
    ];
    b.part(
      shell,
      { colour: coat.body, marks: marks.toReversed(), round: 0.16, pale: 0.1 },
      (ink) => {
        ink.line(
          Array.from({ length: 220 }, (_, k) => {
            const t = (k / 219) * turns;
            return spin(Math.PI * 0.75 + t * Math.PI * 2, 1 + t);
          }),
          (t) => b.cut.outline * (1 - t * 0.5),
        );
        // Lines of growth across each whorl.
        const count = Math.min(150, Math.floor(b.scale / 3));
        for (let k = 0; k < count; k++) {
          const s = (k / count) * turns;
          const a = Math.PI * 0.75 + s * Math.PI * 2;
          const [r0, r1] = [radius(s) * 0.985, radius(s + 1) * 1.02];
          const long = 0.35 + 0.5 * b.noise(k * 1.7, 2);
          ink.line(
            [0, 0.5, 1].map((t): Point => {
              const r = lerp(r1, r0, t * long);
              return [
                centre[0] + Math.cos(a + 0.12 * t * t) * r,
                centre[1] + Math.sin(a + 0.12 * t * t) * r * 0.97,
              ];
            }),
            tail(b.cut.hair * 1.1),
          );
        }
      },
    );
  }

  function dome(b: Bench): void {
    const marks = [
      {
        colour: accent,
        at: (x: number, y: number) => {
          if (look.pattern !== "vertical-bars") return 0.3 * ramp(0.5, 0.8, b.noise(x * 9, y * 26));
          const a = Math.atan2(y - apex[1], x - apex[0]);
          const r = Math.hypot(x - apex[0], y - apex[1]);
          const wave = Math.sin(r * 46 + b.noise(r * 20, a * 3) * 2) * 0.07;
          const q = ((((a + wave) * 3.4) % 1) + 1) % 1;
          return ramp(0.27, 0.2, Math.abs(q - 0.5));
        },
      },
    ];
    b.part(cap, { colour: coat.body, marks, round: 0.32, pale: 0.12 }, (ink) => {
      const count = Math.min(46, Math.floor(b.scale / 7));
      for (let k = 0; k < count; k++) {
        const a = Math.PI * (0.86 + (k / count) * 1.05);
        const far = 0.62;
        ink.line(
          [0.2, 0.45, 0.7, 1].map((t): Point => [
            apex[0] + Math.cos(a + 0.24 * (1 - t)) * far * t,
            apex[1] + Math.sin(a + 0.24 * (1 - t)) * far * t,
          ]),
          (t) => b.cut.hair * (0.4 + 0.8 * t),
        );
      }
      const coil = Array.from({ length: 60 }, (_, k): Point => {
        const a = -2.4 + (k / 59) * Math.PI * 3.4;
        const r = 0.115 * 0.62 ** (k / 17);
        return [apex[0] - 0.012 + Math.cos(a) * r, apex[1] + Math.sin(a) * r * 0.86];
      });
      ink.line(coil, (t) => b.cut.outline * (1 - t * 0.55));
    });
  }
}

function clamPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const shell = blob(
    [
      [0.02, 0.06],
      [0.1, -0.12],
      [0.3, -0.27],
      [0.42, -0.31],
      [0.52, -0.27],
      [0.78, -0.14],
      [0.96, 0.04],
      [0.9, 0.2],
      [0.62, 0.3],
      [0.3, 0.29],
      [0.08, 0.2],
    ],
    7,
  );
  const umbo: Point = [0.42, -0.27];
  return {
    box: boxOf(shell, 0.01),
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      const accent = rgbOf(species.look.secondary);
      const ring = (x: number, y: number) => {
        const [dx, dy] = [x - umbo[0], y - umbo[1]];
        return Math.hypot(dx * 0.92, dy);
      };
      b.part(
        shell,
        {
          colour: coat.body,
          round: 0.26,
          marks: [
            {
              colour: accent,
              at: (x, y) =>
                0.7 * ramp(0.35, 0.75, b.noise(ring(x, y) * 34, 4)) * ramp(0.05, 0.3, ring(x, y)),
            },
          ],
        },
        (ink) => {
          const count = Math.min(26, Math.floor(scale / 11));
          for (let k = 1; k < count; k++) {
            const s = (k / count) ** 0.86;
            ink.line(
              shell.map(([x, y]): Point => [lerp(umbo[0], x, s), lerp(umbo[1], y, s)]),
              (t, _x, y) =>
                b.cut.line *
                (0.3 + 0.9 * ramp(-0.2, 0.2, y)) *
                (0.6 + 0.7 * b.noise(k * 3.1, t * 20)),
            );
          }
        },
      );
    },
  };
}

export function shellPlate(species: Subject): Plate {
  switch (species.group) {
    case "snail":
      return snailPlate(species);
    case "crab":
      return crabPlate(species);
    case "crayfish":
      return crayfishPlate(species);
    case "clam":
      return clamPlate(species);
    default:
      return species.id === "tadpole-shrimp" ? triopsPlate(species) : shrimpPlate(species);
  }
}

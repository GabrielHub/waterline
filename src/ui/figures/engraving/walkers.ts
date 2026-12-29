import { clamp, hash, lerp } from "../shapes";
import type { Point } from "../shapes";
import type { Subject } from "./builds";
import { css, curve, Ink, INK, lightness, mix, PAPER, ramp, rgbOf, swell, tail } from "./burin";
import type { Rgb } from "./burin";
import { coatOf } from "./markings";
import { Bench, blob, boxOf, sleeve } from "./parts";
import type { Plate } from "./plate";

/** Frogs, newts, turtles and rays. The unit is about the length of the animal, the head to the left. */

const GOLD: Rgb = [206, 164, 74];

/** A hand or foot: toes that spread from the wrist, with or without skin between them. */
function hand(
  b: Bench,
  [x, y]: Point,
  angle: number,
  length: number,
  toes: number,
  spread: number,
  colour: Rgb,
  web: number,
): void {
  const tips = Array.from({ length: toes }, (_, i): Point => {
    const a = angle + (i / (toes - 1) - 0.5) * spread;
    const reach = length * (0.82 + 0.18 * Math.sin((i / (toes - 1)) * Math.PI));
    return [x + Math.cos(a) * reach, y + Math.sin(a) * reach];
  });
  if (web) {
    const skin: Point[] = [[x, y]];
    tips.forEach((tip, i) => {
      if (i) {
        const last = tips[i - 1];
        skin.push([lerp(x, (tip[0] + last[0]) / 2, web), lerp(y, (tip[1] + last[1]) / 2, web)]);
      }
      skin.push(tip);
    });
    b.part(skin, { colour: mix(colour, PAPER, 0.25), line: 0.6, round: 0.2 });
  }
  for (const tip of tips)
    b.limb(
      [[x, y], [lerp(x, tip[0], 0.55), lerp(y, tip[1], 0.55) - length * 0.05], tip],
      (t) => length * 0.15 * (1 - t * 0.62),
      colour,
      0.7,
    );
}

function frogPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const clawed = species.id === "african-clawed-frog";
  const body = blob(
    [
      [0.0, 0.0],
      [0.05, -0.065],
      [0.14, -0.105],
      [0.28, -0.125],
      [0.44, -0.115],
      [0.58, -0.065],
      [0.66, 0.0],
      [0.6, 0.075],
      [0.44, 0.125],
      [0.26, 0.12],
      [0.1, 0.075],
      [0.02, 0.035],
    ],
    6,
  );
  const legs = [0, 1].map((far) => ({
    leg: curve(
      [
        [0.56, 0.05 - far * 0.05],
        [0.64, -0.03 - far * 0.045],
        [0.745, -0.085 - far * 0.045],
        [0.82, -0.04 - far * 0.05],
        [0.9, 0.055 - far * 0.06],
      ],
      7,
    ),
    arm: curve(
      [
        [0.2, 0.085],
        [0.23 - far * 0.05, 0.15],
        [0.15 - far * 0.07, 0.2 - far * 0.025],
      ],
      6,
    ),
  }));
  return {
    box: [-0.005, -0.21, 1.115, 0.29],
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      const accent = rgbOf(species.look.secondary);
      const over = (x: number, y: number) =>
        clawed ? 0.5 * ramp(0.52, 0.74, b.mottle(x, y, 13)) : ramp(0.56, 0.63, b.mottle(x, y, 24));
      const marks = [{ colour: clawed ? mix(accent, INK, 0.45) : accent, at: over }];
      const limb = (far: number): Rgb => mix(coat.body, far ? INK : PAPER, far ? 0.14 : 0.1);
      const thick = clawed ? 1.2 : 0.92;
      for (const far of [1, 0]) {
        const { leg, arm } = legs[far];
        const draw = () => {
          hand(b, leg[leg.length - 1], 0.32 - far * 0.35, 0.21, 5, 1.05, limb(far), 0.74);
          // Thick in the thigh and again in the calf, thin at knee and heel.
          b.limb(
            leg,
            (t) =>
              thick *
              (0.112 -
                0.07 * t -
                0.03 * ramp(0.12, 0, Math.abs(t - 0.52)) -
                0.012 * ramp(0.1, 0, t)),
            limb(far),
          );
          b.limb(arm, (t) => 0.044 * thick * (1.05 - 0.35 * t), limb(far));
          hand(b, arm[arm.length - 1], Math.PI * 0.78, 0.082, 4, 1.5, limb(far), 0);
        };
        if (far) draw();
        else {
          b.part(body, { colour: coat.body, marks, round: 0.3, grain: true, pale: 0.72 }, (ink) => {
            // The seam of stitches along the flank, and the mouth.
            if (scale > 120)
              for (let x = 0.17; x < 0.58; x += 0.026) {
                const y = -0.035 + 0.05 * Math.sin((x - 0.17) * 6);
                ink.line(
                  [
                    [x, y - 0.012],
                    [x + 0.005, y + 0.012],
                  ],
                  swell(b.cut.line * 1.1),
                );
              }
            ink.line(
              curve(
                [
                  [0.002, 0.012],
                  [0.06, 0.022],
                  [0.12, 0.008],
                ],
                5,
              ),
              tail(b.cut.outline),
            );
            ink.dot(0.02, -0.022, b.cut.line);
          });
          draw();
        }
      }
      b.part(
        blob(
          [
            [0.07, -0.082],
            [0.098, -0.12],
            [0.135, -0.118],
            [0.152, -0.09],
            [0.11, -0.072],
          ],
          4,
        ),
        { colour: coat.body, line: 0.7, round: 0.2 },
      );
      b.eye(0.11, -0.1, 0.0185, GOLD);
    },
  };
}

function newtPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const larva = species.id === "axolotl";
  const accent = rgbOf(species.look.secondary);
  const line = curve(
    [
      [0.0, 0.0],
      [0.08, -0.006],
      [0.16, 0.004],
      [0.28, 0.0],
      [0.42, 0.004],
      [0.54, 0.004],
      [0.72, -0.004],
      [0.88, 0.012],
      [1.0, 0.0],
    ],
    7,
  );
  const wide = larva
    ? [0.02, 0.066, 0.056, 0.066, 0.064, 0.05, 0.03, 0.014, 0.002]
    : [0.014, 0.044, 0.034, 0.05, 0.05, 0.036, 0.022, 0.011, 0.002];
  const half = (t: number) => {
    const j = clamp(t, 0, 1) * (wide.length - 1);
    const i = Math.min(wide.length - 2, Math.floor(j));
    const s = j - i;
    return lerp(wide[i], wide[i + 1], s * s * (3 - 2 * s));
  };
  const crest = larva ? 0.3 : 0.52;
  const sail = (t: number) =>
    (larva ? 0.052 : 0.032) * Math.sin(Math.PI * clamp(((t - crest) / (1 - crest)) ** 0.8, 0, 1)) +
    0.002;
  const at = (t: number): Point => {
    const j = clamp(t, 0, 1) * (line.length - 1);
    const i = Math.min(line.length - 2, Math.floor(j));
    return [lerp(line[i][0], line[i + 1][0], j - i), lerp(line[i][1], line[i + 1][1], j - i)];
  };
  const fin = sleeve(
    Array.from({ length: 30 }, (_, k) => at(lerp(crest, 1, k / 29))),
    (t) => {
      const s = lerp(crest, 1, t);
      return [half(s) + sail(s), s > 0.55 ? half(s) + sail(s) * 0.8 : half(s) * 0.8];
    },
  );
  const gills = [
    [0.14, -0.03, -1.9],
    [0.155, -0.03, -1.45],
    [0.17, -0.026, -1.0],
  ].map(([x, y, a]) =>
    curve(
      [
        [x, y],
        [x + Math.cos(a) * 0.07, y + Math.sin(a) * 0.07],
        [x + Math.cos(a + 0.35) * 0.14, y + Math.sin(a + 0.35) * 0.13],
      ],
      8,
    ),
  );
  const limbs = [
    [0.215, 0.03, -1],
    [0.5, 0.03, 1],
  ].flatMap(([x, y, s]) =>
    [0, 1].map((far) => ({
      far,
      points: curve(
        [
          [x + far * 0.03, y],
          [x + s * 0.045 + far * 0.03, y + 0.05],
          [x + s * 0.02 - 0.03 + far * 0.035, y + 0.1 - far * 0.012],
        ],
        5,
      ),
    })),
  );
  return {
    box: boxOf(
      [...line, ...fin, ...(larva ? gills.flat() : []), [0.08, -0.07], [0.1, 0.072], [0.1, 0.172]],
      0.012,
    ),
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      const { noise } = b;
      const belly = (x: number, y: number) => {
        const t = clamp(x, 0, 1);
        return (y - at(t)[1]) / (half(t) || 0.01);
      };
      const marks =
        species.look.pattern === "two-tone"
          ? [
              {
                colour: accent,
                at: (x: number, y: number) =>
                  ramp(0.42, 0.6, belly(x, y) + (noise(x * 40, y * 40) - 0.5) * 0.5),
              },
            ]
          : species.look.pattern === "spots"
            ? [
                {
                  colour: accent,
                  at: (x: number, y: number) =>
                    ramp(
                      0.02,
                      0.012,
                      Math.hypot(((((x * 15) % 1) + 1) % 1) - 0.5, (belly(x, y) + 0.12) * 0.9) *
                        0.062,
                    ),
                },
                {
                  colour: INK,
                  at: (x: number, y: number) => 0.5 * ramp(0.6, 0.76, noise(x * 30, y * 30)),
                },
              ]
            : [];
      const limb = (far: number) => mix(coat.body, far ? INK : PAPER, far ? 0.1 : 0.08);
      const leg = ({ far, points }: (typeof limbs)[number]) => {
        b.limb(points, (t) => (larva ? 0.032 : 0.027) * (1.05 - 0.35 * t), limb(far));
        hand(b, points[points.length - 1], Math.PI * 0.72, 0.045, larva ? 4 : 5, 1.7, limb(far), 0);
      };
      for (const l of limbs) if (l.far) leg(l);
      b.part(
        fin,
        {
          colour: mix(coat.body, larva ? accent : PAPER, larva ? 0.12 : 0.3),
          line: 0.6,
          round: 0.12,
          pale: 0.1,
        },
        (ink) => {
          for (let t = crest + 0.03; t < 0.985; t += Math.max(0.011, b.cut.px * 5)) {
            const [x, y] = at(t);
            const h = half(t);
            ink.line(
              [
                [x, y - h],
                [x + 0.016, y - h - sail(t) * 0.8],
              ],
              tail(b.cut.hair),
            );
          }
        },
      );
      if (larva)
        for (const g of gills) {
          b.limb(g, (t) => 0.017 * (1 - t * 0.6), accent);
          const fringe = new Ink(0);
          const count = Math.min(26, Math.floor(scale / 12));
          for (let i = 0; i < count; i++) {
            const [x, y] = g[Math.floor((0.2 + 0.8 * (i / count)) * (g.length - 1))];
            for (const s of [-1, 1]) {
              const a = -1.2 + s * 1.15 + (noise(i * 3.1, s) - 0.5) * 0.4;
              const r = 0.04 * (1 - (i / count) * 0.45);
              fringe.line(
                curve(
                  [
                    [x, y],
                    [x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.5],
                    [x + Math.cos(a) * r, y + Math.sin(a) * r],
                  ],
                  3,
                ),
                (t) => Math.max(b.cut.px, 0.0045) * (1 - t * 0.6),
              );
            }
          }
          fringe.print(c, css(mix(accent, PAPER, 0.12)));
        }
      const outline = sleeve(line, (t) => [half(t), half(t)]);
      b.part(
        outline,
        { colour: coat.body, marks, round: 0.34, grain: true, pale: larva ? 0.4 : 0.3 },
        (ink) => {
          // Folds between the ribs.
          for (let i = 0; i < 9; i++) {
            const [x, y] = at(0.27 + i * 0.03);
            const h = half(0.27 + i * 0.03);
            ink.line(
              curve(
                [
                  [x, y - h * 0.3],
                  [x + 0.008, y + h * 0.2],
                  [x, y + h * 0.75],
                ],
                4,
              ),
              swell(b.cut.hair * 1.1),
            );
          }
          ink.line(
            curve(
              [
                [0.0, 0.012],
                [0.05, 0.022],
                [0.1, 0.008],
              ],
              5,
            ),
            tail(b.cut.outline),
          );
          ink.dot(0.014, -0.006, b.cut.line * 0.8);
        },
      );
      for (const l of limbs) if (!l.far) leg(l);
      b.eye(
        larva ? 0.078 : 0.066,
        larva ? -0.026 : -0.022,
        larva ? 0.009 : 0.0105,
        larva ? null : GOLD,
      );
    },
  };
}

function turtlePlate(species: Subject): Plate {
  const coat = coatOf(species);
  const { id, look } = species;
  const accent = rgbOf(look.secondary);
  const sea = id === "fly-river-turtle";
  const high = id.includes("musk") ? 0.25 : sea ? 0.17 : 0.2;
  const shell = blob(
    [
      [0.22, 0.045],
      [0.24, -0.06],
      [0.34, -high * 0.86],
      [0.5, -high],
      [0.68, -high * 0.84],
      [0.84, -high * 0.36],
      [0.91, 0.035],
      [0.8, 0.075],
      [0.5, 0.09],
      [0.3, 0.08],
    ],
    7,
  );
  const plastron = blob(
    [
      [0.26, 0.06],
      [0.5, 0.075],
      [0.84, 0.05],
      [0.78, 0.11],
      [0.5, 0.13],
      [0.32, 0.115],
    ],
    5,
  );
  const neck = sleeve(
    curve(
      [
        [0.29, 0.02],
        [0.2, -0.012],
        [0.12, -0.04],
      ],
      6,
    ),
    (t) => [0.05 - t * 0.008, 0.052 - t * 0.012],
  );
  const head = blob(
    sea
      ? [
          [-0.035, -0.035],
          [0.0, -0.075],
          [0.07, -0.1],
          [0.14, -0.092],
          [0.17, -0.045],
          [0.14, 0.0],
          [0.06, 0.004],
          [0.0, -0.006],
          [-0.035, -0.014],
        ]
      : [
          [-0.01, -0.03],
          [0.012, -0.075],
          [0.075, -0.1],
          [0.14, -0.088],
          [0.165, -0.04],
          [0.13, 0.002],
          [0.06, 0.008],
          [0.004, -0.004],
        ],
    5,
  );
  const flippers = [0, 1].flatMap((far): Point[][] => [
    blob(
      [
        [0.3 + far * 0.05, 0.05],
        [0.4 + far * 0.03, 0.09],
        [0.34 + far * 0.04, 0.19 - far * 0.03],
        [0.22 + far * 0.05, 0.31 - far * 0.07],
        [0.17 + far * 0.06, 0.3 - far * 0.07],
        [0.24 + far * 0.05, 0.17],
      ],
      5,
    ),
    blob(
      [
        [0.72 + far * 0.04, 0.06],
        [0.82 + far * 0.03, 0.06],
        [0.92, 0.12],
        [1.0, 0.2 - far * 0.05],
        [0.95, 0.225 - far * 0.05],
        [0.8, 0.15],
      ],
      5,
    ),
  ]);
  const legs = [0, 1].flatMap((far) => [
    {
      far,
      points: curve(
        [
          [0.33 + far * 0.05, 0.07],
          [0.27 + far * 0.05, 0.13],
          [0.24 + far * 0.06, 0.2 - far * 0.02],
        ],
        5,
      ),
      wide: 0.082,
      turn: Math.PI * 0.7,
    },
    {
      far,
      points: curve(
        [
          [0.76 + far * 0.03, 0.06],
          [0.85 + far * 0.02, 0.11],
          [0.87 + far * 0.03, 0.19 - far * 0.02],
        ],
        5,
      ),
      wide: 0.084,
      turn: Math.PI * 0.4,
    },
  ]);
  return {
    box: boxOf(
      [
        ...shell,
        ...head,
        ...(sea ? flippers.flat() : [[0.14, 0.27] as Point, [0.98, 0.27] as Point]),
        [1.0, 0.1],
        [-0.01, 0],
      ],
      0.005,
    ),
    print(c, scale) {
      const b = new Bench(c, scale, hash(id));
      const { noise } = b;
      const skin = sea
        ? mix(coat.body, PAPER, 0.12)
        : mix(coat.body, look.pattern === "plain" ? accent : INK, 0.12);
      const lines = (x: number, y: number) => {
        const v = (y + 0.045) * 26 + x * 3.2;
        return ramp(0.24, 0.16, Math.abs((((v % 1) + 1) % 1) - 0.5)) * ramp(0.02, 0.05, x);
      };
      const stripes =
        look.pattern === "lateral-stripe"
          ? [
              {
                colour: mix([222, 204, 104], accent, id === "red-eared-slider" ? 0 : 0.6),
                at: lines,
              },
            ]
          : [];
      const ear =
        id === "red-eared-slider"
          ? [
              {
                colour: accent,
                at: (x: number, y: number) =>
                  ramp(1.1, 0.8, Math.hypot((x - 0.125) / 0.045, (y + 0.052) / 0.014)),
              },
            ]
          : [];
      const leg = (far: number) => {
        if (sea)
          flippers
            .slice(far * 2, far * 2 + 2)
            .forEach((f) =>
              b.part(f, { colour: mix(skin, INK, far * 0.16), round: 0.26, grain: true }),
            );
        else
          for (const { points, wide, turn, far: f } of legs) {
            if (f !== far) continue;
            const colour = mix(skin, far ? INK : PAPER, far ? 0.18 : 0.04);
            b.limb(points, (t) => wide * (1 - 0.3 * t), colour);
            hand(b, points[points.length - 1], turn, 0.06, 5, 1.2, colour, 0.7);
          }
      };
      leg(1);
      b.limb(
        curve(
          [
            [0.88, 0.05],
            [0.95, 0.08],
            [1.0, 0.1],
          ],
          4,
        ),
        (t) => 0.034 * (1 - t * 0.8),
        skin,
      );
      if (!sea) b.part(plastron, { colour: mix(accent, PAPER, 0.35), line: 0.8, round: 0.3 });
      b.part(neck, { colour: skin, marks: stripes, line: 0.85, round: 0.3 }, (ink) => {
        for (let i = 0; i < 6; i++)
          ink.line(
            curve(
              [
                [0.18 + i * 0.018, -0.06],
                [0.19 + i * 0.018, 0.0],
                [0.18 + i * 0.018, 0.05],
              ],
              4,
            ),
            swell(b.cut.hair),
          );
      });
      b.part(
        head,
        { colour: skin, marks: [...stripes, ...ear], round: 0.3, grain: true },
        (ink) => {
          ink.line(
            curve(
              [
                [-0.01, -0.024],
                [0.05, -0.026],
                [0.095, -0.012],
              ],
              5,
            ),
            tail(b.cut.outline),
          );
          ink.dot(sea ? -0.02 : 0.012, sea ? -0.03 : -0.055, b.cut.line);
        },
      );
      b.eye(0.056, -0.064, 0.0125, GOLD);
      leg(0);
      const ridges = [0.34, 0.46, 0.58, 0.7, 0.8];
      const roof = (x: number) => -high * Math.sin(Math.PI * clamp((x - 0.2) / 0.72, 0, 1)) ** 0.62;
      const seams: Point[][] = sea
        ? []
        : [
            curve(
              ridges.map((x): Point => [x, roof(x) * 0.62]),
              5,
            ),
            ...ridges.map((x): Point[] =>
              curve(
                [
                  [x + (x - 0.56) * 0.02, roof(x) * 0.62],
                  [x + (x - 0.56) * 0.18, roof(x) * 0.2],
                  [x + (x - 0.56) * 0.24, 0.03],
                ],
                5,
              ),
            ),
            ...ridges.slice(0, 4).map((x): Point[] => [
              [x + 0.06, roof(x + 0.06) * 0.64],
              [x + 0.055, roof(x + 0.06)],
            ]),
            curve(
              [
                [0.225, 0.02],
                [0.5, 0.045],
                [0.9, 0.012],
              ],
              8,
            ),
          ];
      const plates = [0.4, 0.52, 0.64, 0.75].map((x): Point => [x, roof(x) * 0.3]);
      const marks =
        look.pattern === "mottled"
          ? [
              {
                colour: accent,
                at: (x: number, y: number) => 0.7 * ramp(0.52, 0.6, b.mottle(x, y, 30)),
              },
            ]
          : [
              {
                colour: look.pattern === "plain" ? INK : mix(accent, coat.body, 0.4),
                at: (x: number, y: number) => (sea ? 0 : 0.4 * ramp(0.5, 0.62, b.mottle(x, y, 20))),
              },
            ];
      b.part(
        shell,
        {
          colour: sea ? coat.body : mix(coat.body, INK, 0.1),
          marks,
          round: 0.3,
          grain: sea,
          pale: 0.1,
        },
        (ink) => {
          for (const s of seams) ink.line(s, swell(b.cut.outline * 1.05));
          // Rings of growth in every plate.
          if (!sea && scale > 150)
            for (const [x, y] of plates)
              for (let k = 1; k < 5; k++) {
                const r = 0.012 + k * 0.0095;
                ink.line(
                  blob(
                    [
                      [x - r, y - r * 1.5],
                      [x + r, y - r * 1.5],
                      [x + r * 1.1, y + r * 1.6],
                      [x - r * 1.1, y + r * 1.6],
                    ],
                    5,
                  ),
                  (t) => b.cut.hair * (0.6 + 0.7 * noise(t * 9, k + x * 40)),
                );
              }
        },
      );
      if (lightness(coat.body) < 0.3) {
        const glint = new Ink(0);
        glint.line(
          curve(
            [
              [0.36, -high * 0.78],
              [0.5, -high * 0.9],
              [0.66, -high * 0.76],
            ],
            7,
          ),
          swell(b.cut.outline),
        );
        glint.print(c, css(PAPER, 0.35));
      }
    },
  };
}

/** Rays lie flat, so they are seen from above at a slant. */
function rayPlate(species: Subject): Plate {
  const coat = coatOf(species);
  const accent = rgbOf(species.look.secondary);
  const flat = 0.66;
  const press = ([x, y]: Point): Point => [x, y * flat];
  const disc = blob(
    (
      [
        [0.0, 0.0],
        [0.03, -0.12],
        [0.12, -0.24],
        [0.28, -0.32],
        [0.46, -0.29],
        [0.58, -0.17],
        [0.62, 0.0],
        [0.58, 0.17],
        [0.46, 0.29],
        [0.28, 0.32],
        [0.12, 0.24],
        [0.03, 0.12],
      ] as Point[]
    ).map(press),
    7,
  );
  const pelvic = [-1, 1].map((s) =>
    blob(
      (
        [
          [0.54, s * 0.03],
          [0.6, s * 0.15],
          [0.7, s * 0.14],
          [0.72, s * 0.05],
          [0.64, 0],
        ] as Point[]
      ).map(press),
      5,
    ),
  );
  const line = curve(
    [
      [0.58, 0],
      [0.74, 0.004],
      [0.92, -0.012],
      [1.1, -0.045],
    ],
    8,
  );
  const whip = sleeve(line, (t) => [
    0.036 * (1 - t) ** 0.7 + 0.003,
    0.036 * (1 - t) ** 0.7 + 0.003,
  ]);
  return {
    box: boxOf([...disc, ...pelvic.flat(), ...whip, [0.9, -0.09]], 0.004),
    print(c, scale) {
      const b = new Bench(c, scale, hash(species.id));
      const { noise } = b;
      const cells = new Map<number, readonly [number, number, number]>();
      const throwDot = (i: number, j: number) => {
        const key = i * 100 + j;
        let one = cells.get(key);
        if (!one) {
          one = [
            i + 0.5 + (j % 2) * 0.5 + (noise(i * 3.7, j * 2.1) - 0.5) * 0.4,
            j + 0.5 + (noise(i * 2.3, j * 5.9) - 0.5) * 0.4,
            0.23 + 0.11 * noise(i * 5.1, j * 1.3),
          ];
          cells.set(key, one);
        }
        return one;
      };
      // Rings around a dark middle on the motoro, plain dots on the black diamond ray.
      const ringed = species.id === "motoro-stingray";
      const dots = (x: number, y: number, ring: boolean) => {
        const [u, v] = [x * 13 + 40, (y / flat) * 13 + 40];
        let most = 0;
        for (let j = Math.floor(v) - 1; j <= v + 1; j++)
          for (let i = Math.floor(u) - 1; i <= u + 1; i++) {
            const [cx, cy, r] = throwDot(i, j);
            const d = Math.hypot(u - cx, v - cy);
            most = Math.max(most, ring ? ramp(r + 0.18, r + 0.1, d) : ramp(r + 0.05, r - 0.05, d));
          }
        return most;
      };
      const marks =
        species.look.pattern === "spots"
          ? ringed
            ? [
                {
                  colour: mix(coat.body, INK, 0.5),
                  at: (x: number, y: number) => dots(x, y, true),
                },
                { colour: accent, at: (x: number, y: number) => dots(x, y, false) },
              ]
            : [{ colour: accent, at: (x: number, y: number) => dots(x, y, false) }]
          : [
              {
                colour: accent,
                at: (x: number, y: number) =>
                  ramp(0.09, 0.05, Math.abs(noise(x * 13, (y / flat) * 13) - 0.5)),
              },
            ];
      for (const p of pelvic) b.part(p, { colour: coat.body, marks, line: 0.8, round: 0.25 });
      b.part(whip, { colour: coat.body, marks, line: 0.85, round: 0.4 });
      // The sting.
      b.limb(
        [
          [0.86, -0.012],
          [0.92, -0.04],
          [0.98, -0.052],
        ],
        (t) => 0.013 * (1 - t * 0.8),
        mix(PAPER, coat.body, 0.2),
      );
      b.part(disc, { colour: coat.body, marks, round: 0.2, grain: true, pale: 0.12 }, (ink) => {
        // Fin rays fan out all round the rim.
        const count = Math.min(170, Math.floor(scale / 4));
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const [ca, sa] = [Math.cos(a), Math.sin(a) * flat];
          const long = 0.06 + 0.05 * noise(i * 2.9, 3);
          ink.line(
            [
              [0.31 + ca * 0.315, sa * 0.32],
              [0.31 + ca * (0.315 - long), sa * (0.32 - long)],
            ],
            tail(b.cut.hair),
          );
        }
        // The raised body between the wings.
        for (const s of [-1, 1])
          ink.line(
            curve(
              (
                [
                  [0.08, s * 0.05],
                  [0.2, s * 0.115],
                  [0.4, s * 0.11],
                  [0.58, s * 0.035],
                ] as Point[]
              ).map(press),
              8,
            ),
            swell(b.cut.line * 1.3),
          );
        ink.line(
          curve(
            [
              [0.24, 0],
              [0.4, 0.002],
              [0.57, 0],
            ],
            6,
          ),
          swell(b.cut.hair),
        );
      });
      for (const s of [-1, 1]) {
        const [x, y] = press([0.15, s * 0.062]);
        b.part(
          blob(
            [
              [x - 0.026, y + 0.01],
              [x - 0.012, y - 0.022],
              [x + 0.02, y - 0.02],
              [x + 0.044, y + 0.012],
              [x + 0.01, y + 0.02],
            ],
            4,
          ),
          { colour: mix(coat.body, PAPER, 0.12), line: 0.8, round: 0.3 },
        );
        b.eye(x - 0.004, y - 0.006, 0.0115, GOLD);
        const hole = new Ink(0);
        hole.dot(x + 0.044, y + 0.006, 0.0085);
        hole.print(c, css(INK, 0.9));
      }
    },
  };
}

export function walkerPlate(species: Subject): Plate {
  if (species.group === "ray") return rayPlate(species);
  if (species.group === "turtle") return turtlePlate(species);
  return species.scientific.startsWith("Xenopus") || species.scientific.startsWith("Hymenochirus")
    ? frogPlate(species)
    : newtPlate(species);
}

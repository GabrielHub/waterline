import type { Species } from "../../../data/schema";
import { clamp, hash, random } from "../shapes";
import { lightness, makeNoise, mix, PAPER, ramp, rgbOf } from "./burin";
import type { Rgb } from "./burin";
import type { Subject } from "./builds";

/** The colours of a fish and where they lie. `u` runs from the snout (0) to the root of the tail (1), `v` from the back (-1) to the belly (1). */

export interface Mark {
  /** How much of the mark there is at a place, 0 to 1. */
  at: (u: number, v: number) => number;
  colour: Rgb;
  /** Large enough to be hatched. */
  solid?: boolean;
}

export type FinName = "dorsal" | "anal" | "tail" | "pelvic" | "pectoral" | "adipose";

export interface Coat {
  body: Rgb;
  /** 0: the belly has the colour of the flank, 1: it is as white as the paper. */
  pale: number;
  marks: readonly Mark[];
  fins: Readonly<Record<FinName, Rgb>>;
  /** A seam along the edge of the long fins. */
  seam: Rgb | null;
  /** Spots or bands on dorsal, anal and tail fin. */
  finMarks: { kind: "spots" | "bands"; colour: Rgb } | null;
  iris: Rgb;
  /** The body lets light through: spine and ribs show. */
  glass: boolean;
}

const has = (ids: string) => {
  const set = new Set(ids.split(/\s+/));
  return (id: string) => set.has(id);
};

/** Where the second of two tones lies. Everything not named here changes colour towards the tail. */
const TONES: readonly [Tone, (id: string) => boolean][] = [
  [
    "tail",
    has(
      "red-tail-shark redtail-garra red-tail-giant-gourami redtail-catfish asian-redtail-catfish yellow-tail-acei redtail-splitfin redtail-notho redtail-botia red-base-tetra flagtail-prochilodus silver-prochilodus arapaima liberty-molly pink-tail-chalceus true-rummy-nose-tetra",
    ),
  ],
  [
    "fins",
    has(
      "rainbow-shark bloodfin-tetra redeye-tetra redfin-notho red-fin-borleyi scarlet-cactus-pleco-l025 redhook-silver-dollar red-claw-crayfish lipstick-barb blue-eyed-redfin-pleco-l137 betta-brownorum betta-coccina betta-livida betta-uberis betta-siamorientalis kali-tawa-rainbowfish savage-tetra bala-shark fantastique-congo-tetra mascara-barb cherry-red-congo-tetra betta-albimarginata betta-channoides colombian-shark-catfish rosy-barb trewavasae-cichlid desert-goby colombian-tetra red-cherry-rasbora",
    ),
  ],
  [
    "belly",
    has(
      "firemouth-cichlid red-bellied-piranha red-bellied-pacu black-pacu bronze-puffer reedfish electric-eel three-spined-stickleback gulper-catfish paroon-shark celebes-halfbeak giant-krib subocellatus-krib red-eye-puffer rotkeil-severum sicyopus-exallisquamulus australian-lungfish kyoga-flameback nudiceps-dwarf-cichlid ghost-pleco-l141 flame-tetra",
    ),
  ],
  [
    "back",
    has(
      "aurora-cichlid mloto-cichlid hongi-cichlid spilonotus-hap taiwan-reef-hap sulphur-headed-hap sulfurhead-peacock ice-blue-zebra peacock-fugu skunk-loach blue-gold-peacock asian-sun-catfish chilumba-tropheops hap-nubilus",
    ),
  ],
  [
    "head",
    has(
      "red-shoulder-peacock lwanda-peacock freibergs-peacock ruby-red-peacock rummy-nose-tetra false-rummynose redhead-tapajos-eartheater redheaded-cichlid apistogramma-borellii goldhead-nannacara red-empress-cichlid blue-regal-peacock midnight-peacock red-cap-lethrinops oranda-goldfish sunshine-peacock yellow-regal-peacock christmas-fulu",
    ),
  ],
  ["wedge", has("harlequin-rasbora lambchop-rasbora")],
  ["belt", has("moors-tropheus duboiss-tropheus panda-loach saddle-back-loach chocolate-cichlid")],
  ["blotch", has("uaru panda-uaru pretty-tetra african-moon-tetra silvery-black-tail-tetra")],
];
type Tone = "tail" | "fins" | "belly" | "back" | "head" | "wedge" | "belt" | "blotch" | "rear";

/** How many bars or stripes an animal wears, where its group says it wrong. */
const COUNT: Record<string, number> = {
  "tiger-barb": 4,
  "five-banded-barb": 5,
  "six-banded-barb": 6,
  "eight-banded-false-barb": 8,
  "melon-barb": 3,
  "black-ruby-barb": 3,
  "narayan-barb": 2,
  "dwarf-barb": 3,
  "clown-loach": 3,
  "sumo-loach": 2,
  "three-banded-sumo-loach": 3,
  "sixbar-distichodus": 6,
  "four-banded-tiger-fish": 5,
  "siamese-tiger-fish": 5,
  "indonesian-tiger-fish": 7,
  "clown-killifish": 4,
  "gold-six-bar-cichlid": 6,
  "five-bar-cichlid": 5,
  "frontosa-cichlid": 6,
  "gibberosa-frontosa": 7,
  "convict-cichlid": 8,
  "saulosi-cichlid": 6,
  "bumblebee-goby": 4,
  "freshwater-bumblebee-goby": 4,
  mono: 2,
  "african-moony": 2,
  archerfish: 5,
  "banded-leporinus": 9,
  "altum-angelfish": 4,
  angelfish: 4,
  "long-nosed-angelfish": 4,
  "chinese-high-fin-banded-shark": 3,
  "bandit-cichlid": 1,
  "black-belt-cichlid": 1,
  "neet-cichlid": 1,
  "zebra-obliquidens": 5,
  "asian-bumblebee-catfish": 3,
  "south-american-bumblebee-catfish": 3,
  "zebra-danio": 4,
  "zebra-pleco-l046": 4,
  "striped-barb": 4,
  "lined-barb": 4,
  "regans-julie": 4,
  "dickfelds-julie": 3,
  "ornate-julie": 3,
  "vittatus-telmatochromis": 2,
  "marksmiths-julie": 4,
  "three-lined-pencilfish": 3,
  "dwarf-pencilfish": 1,
  "one-lined-pencilfish": 1,
  "golden-mbuna": 2,
  "johannii-cichlid": 2,
  "maingano-cichlid": 2,
  "chipokae-cichlid": 2,
  "striped-headstander": 4,
  "four-line-pim": 4,
  "duckbill-catfish": 1,
  "striped-raphael-catfish": 1,
  "royal-pleco-l190": 7,
  "broken-line-royal-pleco-l191": 7,
  "schwartz-cory": 2,
  "three-striped-croaking-gourami": 3,
  "striped-glass-catfish": 2,
  "indonesian-lake-rainbowfish": 1,
  "black-banded-rainbowfish": 1,
  "yellow-rainbowfish": 1,
  "forktail-loach": 2,
  "american-flagfish": 6,
  "fahaka-puffer": 5,
};
const BARS: Partial<Record<Species["group"], number>> = {
  loach: 9,
  pleco: 9,
  "malawi-cichlid": 7,
  "american-cichlid": 7,
  "tanganyika-cichlid": 8,
  "small-catfish": 4,
  "large-catfish": 11,
  gourami: 8,
  "angelfish-discus": 9,
  "monster-fish": 8,
  oddball: 7,
  barb: 4,
  killifish: 9,
  "danio-minnow": 10,
  livebearer: 8,
  "asian-cichlid": 7,
  "other-african-cichlid": 7,
  "dwarf-cichlid": 7,
  tetra: 9,
};
const STRIPES: Partial<Record<Species["group"], number>> = {
  rainbowfish: 5,
  "danio-minnow": 2,
  puffer: 4,
  corydoras: 1,
  pleco: 6,
};

/** Dark spots that sit at a fixed place, as "from snout, from back, size" in percent. */
const PLACED: readonly [spots: string, (id: string) => boolean][] = [
  ["46 -26 4 56 -6 5 69 -14 4 78 2 5 96 0 7", has("gold-barb")],
  [
    "31 -12 6",
    has(
      "black-phantom-tetra red-phantom-tetra strawberry-tetra yellow-phantom-tetra coffee-bean-tetra serpae-tetra lipstick-tetra kitty-tetra copes-tetra red-back-moon-tetra moenkhausia-rubra raccoon-tetra",
    ),
  ],
  ["42 0 7", has("bleeding-heart-tetra flameback-bleeding-heart-tetra")],
  ["97 0 9", has("buenos-aires-tetra bucktooth-tetra")],
  ["31 -8 5 97 0 9", has("head-and-tail-light-tetra silver-tetra veilfin-tetra bucktooth-tetra")],
  ["30 -8 6 92 0 7", has("ticto-barb cumings-barb")],
  ["34 -4 7 70 0 6", has("checker-barb everetts-barb")],
  ["34 -10 9 88 -4 7", has("bigspot-barb")],
  ["84 0 9", has("filament-barb diamond-barb kosuati-barb draped-fin-barb")],
  ["30 0 4 62 0 5 96 0 5", has("clipper-barb african-butterfly-barb")],
  [
    "28 0 6 58 0 7 92 0 6",
    has("clown-rasbora three-spot-dwarf-rasbora phoenix-rasbora dwarf-rasbora"),
  ],
  ["34 0 7", has("strawberry-rasbora")],
  [
    "54 -12 8 97 -18 7",
    has(
      "port-acara royal-acara three-spot-cichlid threespot-eartheater keyhole-cichlid red-tiger-motaguense wolf-cichlid yellow-firemouth ellioti-cichlid inca-stone-cichlid nichols-mouthbrooder threadfin-acara cupid-cichlid winemillers-eartheater geophagus-altifrons geophagus-sveni whitespot-eartheater red-hump-eartheater panda-dwarf-cichlid blue-acara green-terror silver-saum-green-terror jack-dempsey pearl-cichlid gold-dust-eartheater",
    ),
  ],
  [
    "32 -8 5 62 -6 6 97 -8 5",
    has(
      "five-star-general jewel-cichlid blood-red-jewel-cichlid african-jewelfish threespot-torpedo steindachners-dwarf-cichlid tetrastigma-hap",
    ),
  ],
  ["34 -30 7 58 -30 7 80 -30 6 98 0 7", has("bay-snook")],
  ["54 -20 11", has("bolivian-ram german-blue-ram")],
  ["52 -8 12", has("one-spot-synodontis two-spot-mystus")],
  ["52 -4 7 97 0 7", has("three-spot-gourami")],
  ["26 2 6", has("golden-wonder-panchax")],
  ["64 -20 8", has("orange-chromide")],
  ["34 -26 9 56 -26 9 78 -26 8", has("spotted-archerfish")],
];

/** Large blotches in place of many small dots. */
const BLOTCHED = has(
  "topaz-puffer spotted-congo-puffer pea-pufferfish spotted-raphael-catfish leopard-ctenopoma jaguar-cichlid polystigma-hap ocellated-snakehead hoplo-catfish leopard-cactus-pleco-l114 clown-knifefish royal-knifefish snowball-baryancistrus-lda33 giraffe-danio horsefaced-loach spined-loach malawi-sand-diver channel-catfish red-scat checkerboard-cichlid spade-tailed-checkerboard-cichlid galaxy-loach",
);

const shade = (c: Rgb, by: number): Rgb => mix(c, [20, 26, 28], by);

function stripes(count: number, width: number, wave: (u: number) => number): Mark["at"] {
  return (u, v) => {
    if (u < 0.05) return 0;
    const at = v - wave(u);
    // The outer lines lie closer together, as they do on something round.
    const around = Math.asin(Math.min(1, Math.max(-1, at))) / (Math.PI / 2);
    const lane = count === 1 ? around / 0.62 : around * (count / 2 + 0.3);
    const nearest = count === 1 ? 0 : count % 2 ? Math.round(lane) : Math.floor(lane) + 0.5;
    if (Math.abs(nearest) > (count - 1) / 2 + 0.01) return 0;
    return ramp(width + 0.07, width - 0.05, Math.abs(lane - nearest));
  };
}

function marksOf(species: Subject, second: Rgb, noise: ReturnType<typeof makeNoise>): Mark[] {
  const { id, group, look, bodyShape } = species;
  const light = lightness(second) > lightness(rgbOf(look.primary));
  const next = random(hash(id));
  const mark = (at: Mark["at"], colour = second): Mark => ({ at, colour });
  const solid = (at: Mark["at"]): Mark => ({ at, colour: second, solid: true });
  const named = PLACED.find(([, of]) => of(id))?.[0]
    .split(" ")
    .map(Number);
  const placed = (dark: Rgb): Mark[] => {
    if (!named) return [];
    const spots = Array.from({ length: named.length / 3 }, (_, i) =>
      [0, 1, 2].map((k) => named[i * 3 + k] / 100),
    );
    return [
      mark((u, v) => {
        let most = 0;
        for (const [x, y, r] of spots) {
          const d = Math.hypot((u - x) / r, ((v - y) * 0.42) / r);
          most = Math.max(most, ramp(1.12, 0.82, d + (noise(u * 40, v * 9) - 0.5) * 0.3));
        }
        return most;
      }, dark),
    ];
  };
  /** Dots in slightly loose rows, `rows` from back to belly. */
  const dots = (rows: number, size: number, from = 0.03): Mark => {
    const [ox, oy] = [next() * 50, next() * 50];
    const long = rows * (bodyShape === "eel" ? 9 : bodyShape === "deep" ? 1.7 : 3.2);
    // Every dot is thrown once: its middle and its radius.
    const thrown = new Map<number, readonly [number, number, number]>();
    const dot = (i: number, j: number) => {
      const key = i * 64 + j;
      let one = thrown.get(key);
      if (!one) {
        one = [
          i + (j % 2 ? 1 : 0.5) + (noise(i * 3.1 + ox, j * 5.3) - 0.5) * 0.7,
          j + 0.5 + (noise(i * 4.7, j * 2.9 + oy) - 0.5) * 0.7,
          size * (0.7 + noise(i * 1.7 + oy, j * 3.3) * 0.6),
        ];
        thrown.set(key, one);
      }
      return one;
    };
    const at = (u: number, v: number) => {
      if (u < from) return 0;
      const y = (Math.asin(clamp(v, -0.999, 0.999)) / Math.PI + 0.5) * rows;
      const x = u * long;
      let most = 0;
      for (let j = Math.max(0, Math.floor(y - 0.6)); j <= Math.floor(y + 0.6); j++)
        for (let i = Math.floor(x - 1.2); i <= Math.floor(x + 0.4); i++) {
          const [cx, cy, r] = dot(i, j);
          most = Math.max(most, ramp(r + 0.09, r - 0.09, Math.hypot(x - cx, y - cy)));
        }
      return most;
    };
    return { at, colour: second, solid: size > 0.3 };
  };
  const clouds = (across: number, along: number, share: number, soft: number): Mark => {
    const [ox, oy] = [next() * 90, next() * 90];
    return solid((u, v) => {
      const wx = u * along + ox + noise(u * along * 1.7, v * across * 1.7 + oy) * 1.1;
      const wy = v * across + oy + noise(u * along * 1.7 + ox, v * across * 1.7) * 1.1;
      const n = noise(wx, wy) * 0.68 + noise(wx * 2.3, wy * 2.3) * 0.32;
      return ramp(1 - share - soft, 1 - share + soft, n) * ramp(1.05, 0.72, v);
    });
  };

  switch (look.pattern) {
    case "plain":
    case "translucent":
      return [];
    case "neon-stripe": {
      const bright: Rgb = mix(second, PAPER, 0.18);
      const upper = group === "corydoras" ? -0.62 : -0.14;
      const reach = group === "goby" ? 1.02 : 0.97;
      const line = mark((u, v) =>
        u < 0.07 || u > reach ? 0 : ramp(0.17, 0.09, Math.abs(v - upper)) * ramp(0.07, 0.12, u),
      );
      const under = mark(
        (u, v) => (u < 0.1 ? 0 : ramp(0.12, 0.05, Math.abs(v - upper - 0.25)) * 0.75),
        shade(rgbOf(look.primary), 0.55),
      );
      return [under, { ...line, colour: bright }];
    }
    case "lateral-stripe": {
      const count = COUNT[id] ?? STRIPES[group] ?? 1;
      if (group === "corydoras")
        return [
          mark(stripes(1, 0.24, (u) => 0.02 - 0.1 * u)),
          mark((u, v) => ramp(-0.72, -0.86, v) * ramp(0.2, 0.3, u) * 0.8),
          mark((u) => ramp(0.03, 0.015, Math.abs(u - 0.16)) * 0.8),
        ];
      // The body stripe of the head-up tetras runs down into the lower half of the tail.
      const down = has(
        "penguin-tetra redfin-penguin-tetra oblique-penguin-tetra hockeystick-pencilfish",
      )(id);
      return [
        solid(
          stripes(count, count === 1 ? 0.24 : 0.24, (u) =>
            down ? 0.05 + 0.75 * ramp(0.7, 1.15, u) : count === 1 ? 0.04 - u * 0.03 : 0,
          ),
        ),
      ];
    }
    case "vertical-bars": {
      const count = COUNT[id] ?? BARS[group] ?? (bodyShape === "eel" ? 14 : 5);
      const bars = bodyShape === "eel" ? Math.max(count, 13) : count;
      const [first, last] = count === 1 ? [0.45, 0.45] : count === 2 ? [0.13, 0.33] : [0.12, 0.96];
      const gap = bars > 1 ? (last - first) / (bars - 1) : 0.3;
      const wide = gap * (light ? 0.2 : 0.27);
      const cichlid = group.endsWith("cichlid") || group === "gourami";
      const at = Array.from(
        { length: bars },
        (_, i) => first + gap * i + (bars > 4 ? (next() - 0.5) * gap * 0.18 : 0),
      );
      return [
        solid((u, v) => {
          const bend = u + 0.03 * v * v + (noise(u * 9, v * 5) - 0.5) * gap * 0.16;
          let most = 0;
          for (const x of at) {
            const w = wide * (1 - 0.32 * ramp(0, 1, v)) * (0.86 + 0.28 * noise(x * 31, 3));
            const edge = Math.min(0.012, w * 0.5);
            most = Math.max(most, ramp(w + edge, w - edge, Math.abs(bend - x)));
          }
          return (
            most * (cichlid ? ramp(1.02, 0.45, v) : ramp(1.15, 0.86, v)) * (cichlid ? 0.88 : 1)
          );
        }),
      ];
    }
    case "spots": {
      // The dark spots of cichlids are dark whatever their second colour is.
      if (named && group.endsWith("cichlid"))
        return [...(light ? [dots(11, 0.24, 0.05)] : []), ...placed([34, 36, 38])];
      if (named && !light) return placed(second);
      if (named)
        // Bright spangles on every scale, with the dark spots of the family.
        return group === "tetra" || group === "barb" || group === "gourami"
          ? placed(second)
          : [dots(11, 0.27, 0.05), ...placed([28, 30, 32])];
      if (BLOTCHED(id)) return [dots(bodyShape === "eel" ? 3 : 4, 0.34)];
      if (group === "pleco") return [dots(8, 0.27, 0)];
      if (group === "corydoras")
        return [dots(9, 0.28), mark((u) => ramp(0.034, 0.014, Math.abs(u - 0.16)) * 0.7)];
      if (bodyShape === "eel") return [dots(5, 0.28)];
      if (group === "danio-minnow") return [dots(7, 0.27, 0.2)];
      if (group === "killifish" || group === "livebearer") return [dots(7, 0.25, 0.14)];
      return [dots(9, 0.26, 0.12)];
    }
    case "marbled":
      return [clouds(bodyShape === "deep" ? 3.4 : 2.6, bodyShape === "eel" ? 22 : 9, 0.47, 0.05)];
    case "mottled":
      return [clouds(3, bodyShape === "eel" ? 26 : 10, 0.42, 0.13)];
    case "two-tone":
      return twoTone(species, second, noise);
  }
}

const toneOf = (species: Subject): Tone => TONES.find(([, of]) => of(species.id))?.[0] ?? "rear";

function twoTone(species: Subject, second: Rgb, noise: ReturnType<typeof makeNoise>): Mark[] {
  const rough = (u: number, v: number) => (noise(u * 14, v * 6) - 0.5) * 0.12;
  const mark = (at: Mark["at"], strength = 0.92): Mark => ({
    at: (u, v) => at(u, v) * strength,
    colour: second,
    solid: true,
  });
  if (species.group === "corydoras") {
    if (lightness(second) > 0.62)
      return [mark((u, v) => ramp(-0.42, -0.66, v + rough(u, v)) * ramp(0.12, 0.26, u))];
    // A mask over the eye and a dark back, as Adolfo's, the bandit and the panda wear it.
    const patch = /panda|two-saddle|saddled/.test(species.id);
    return [
      mark((u, v) => ramp(0.04, 0.022, Math.abs(u - 0.165 - v * 0.015))),
      mark((u, v) =>
        patch
          ? Math.max(
              ramp(0.1, 0.07, Math.abs(u - 0.42)) * ramp(-0.2, -0.45, v),
              ramp(0.07, 0.045, Math.abs(u - 0.95)),
            )
          : ramp(-0.5, -0.66, v + rough(u, v) - ramp(0.6, 1, u) * 0.35) * ramp(0.3, 0.37, u),
      ),
    ];
  }
  switch (toneOf(species)) {
    case "tail":
      return [mark((u) => ramp(0.97, 1.03, u))];
    case "fins":
      return [];
    case "belly":
      return [mark((u, v) => ramp(0.12, 0.44, v + rough(u, v)) * ramp(1, 0.8, u))];
    case "back":
      return [mark((u, v) => ramp(-0.4, -0.64, v + rough(u, v)))];
    case "head":
      return [mark((u, v) => ramp(0.36, 0.24, u + v * 0.04 + rough(u, v)))];
    case "wedge":
      return [
        mark((u, v) => (u < 0.43 ? 0 : ramp(0.04, -0.04, Math.abs(v - 0.08) - (1.02 - u) * 1.05))),
      ];
    case "belt":
      return [mark((u, v) => ramp(0.13, 0.09, Math.abs(u - 0.42 + v * 0.03)))];
    case "blotch":
      return [
        mark((u, v) =>
          ramp(1.05, 0.9, Math.hypot((u - 0.72) / 0.24, (v - 0.12) / 0.66) + rough(u, v)),
        ),
      ];
    case "rear":
      return [mark((u, v) => ramp(0.44, 0.66, u + rough(u, v)))];
  }
}

const BRIGHT_FINS = has("tinfoil-barb red-tailed-tinfoil-barb");

export function coatOf(species: Subject): Coat {
  const { look, group, id, name } = species;
  const noise = makeNoise(hash(id));
  const body = rgbOf(look.primary);
  const second = rgbOf(look.secondary);
  const tone = look.pattern === "two-tone" && group !== "corydoras" ? toneOf(species) : null;
  // Dark animals have dark fins.
  const quiet = mix(body, PAPER, 0.12 + 0.34 * ramp(0.12, 0.5, lightness(body)));
  const few = PLACED.some(([, of]) => of(id));
  // Fins of one colour with the body, or with the accent of a plain fish: red on a tinfoil barb.
  const accent = BRIGHT_FINS(id)
    ? second
    : mix(quiet, second, look.pattern === "plain" ? 0.42 : few ? 0.34 : 0.14);
  const all = (colour: Rgb): Record<FinName, Rgb> => ({
    dorsal: colour,
    anal: colour,
    tail: colour,
    pelvic: colour,
    pectoral: mix(colour, PAPER, 0.3),
    adipose: colour,
  });
  const fins = all(tone === "fins" ? mix(second, PAPER, 0.16) : accent);
  if (tone === "tail" || tone === "rear" || tone === "wedge")
    fins.tail = mix(second, PAPER, tone === "wedge" ? 0.6 : 0.16);
  if (tone === "belly") fins.anal = fins.pelvic = mix(second, PAPER, 0.2);
  if (tone === "back") fins.dorsal = mix(second, PAPER, 0.16);
  if (id === "bala-shark") fins.pectoral = quiet;
  const long = look.fins === "long" || look.fins === "flowing" || group === "killifish";
  const spotted =
    look.pattern === "spots" || look.pattern === "mottled" || look.pattern === "marbled";
  const onFins =
    group === "pleco" ||
    group === "killifish" ||
    group === "small-catfish" ||
    group === "large-catfish" ||
    id === "pearl-gourami" ||
    group.endsWith("cichlid");
  const red = /red.?ey|rubra|discus|roseline/i.test(name);
  const blue = /blue.?ey/i.test(name);
  return {
    body,
    pale: /pleco|loach|catfish|goby|puffer|corydoras/.test(group)
      ? 0.62
      : look.pattern === "plain" && lightness(body) < 0.45
        ? 0.12
        : 0.72,
    marks: marksOf(species, second, noise),
    fins,
    seam: long && tone !== "fins" ? second : null,
    finMarks:
      spotted && onFins && !few
        ? { kind: "spots", colour: second }
        : look.pattern === "vertical-bars" && /pleco|loach|large-catfish/.test(group)
          ? { kind: "bands", colour: second }
          : null,
    iris: red ? [196, 62, 44] : blue ? [92, 150, 196] : mix(body, [214, 168, 74], 0.62),
    glass: look.pattern === "translucent",
  };
}

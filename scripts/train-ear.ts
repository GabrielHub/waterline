/**
 * Trains the ear of the Ask page: the small model that tells which meaning of src/advisor/meanings.ts a question has.
 *
 *   node scripts/train-ear.ts            learn, report on a held-out tenth, write src/advisor/ear/model.json
 *   node scripts/train-ear.ts --report   the same without writing
 *   node scripts/train-ear.ts --wrong    also list every held-out question that got another meaning
 *   node scripts/train-ear.ts --check    only read the examples, name mistakes and count them, which takes a second
 *
 * It learns from research/questions/*.txt and from the questions on the buttons. The order of everything is fixed by a
 * seed, so the same examples give the same model.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import type { Kb } from "../src/data/kb.ts";
import type { Feature } from "../src/advisor/ear/features.ts";
import type { ModelFile } from "../src/advisor/ear/model.ts";
import type { Heard } from "../src/advisor/ear/tokens.ts";

// The app is bundled and leaves out the endings of its files. Node wants them.
registerHooks({
  resolve(name, context, next) {
    const endings = /^\.\.?\//.test(name) && !/\.\w+$/.test(name) ? [".ts", "/index.ts"] : [""];
    for (const [i, ending] of endings.entries())
      try {
        return next(name + ending, context);
      } catch (error) {
        if (i === endings.length - 1) throw error;
      }
    return next(name, context);
  },
});
const { createKb, emptyKbData, KB_KINDS } = await import("../src/data/kb.ts");
const { LONG_TEXTS, withTexts } = await import("../src/data/parts.ts");
const { MEANINGS, meaningOf } = await import("../src/advisor/meanings.ts");
const { heardIn, isClass } = await import("../src/advisor/ear/tokens.ts");
const { featuresOf, hashOf } = await import("../src/advisor/ear/features.ts");
const { aroundIn } = await import("../src/advisor/ear/around.ts");
const { byteFor, MOST_CHOICES, openModel, stepOf, SURE, WORTH_ASKING } =
  await import("../src/advisor/ear/model.ts");

const FOLDER = "research/questions";
const MODEL = "src/advisor/ear/model.json";
const SEED = 7;
const DIMENSIONS = 96;
/** Keeps the file below 1 MB: a feature takes 4 bytes for its hash, 1 for its step and 24 for its row, a third more as text. */
const MOST_FEATURES = 24_500;
const SEEN_AT_LEAST = 2;
const ROUNDS = 20;
const RATE = 0.25;
/** After `ROUNDS` the features that matter least are dropped, and the rest learns to do without them, in round numbers. */
const LAST_ROUNDS = 3;
const LAST_RATE = 0.05;
/** The share of words left out while it learns, so that no single word decides. */
const FORGET = 0.12;
/** The share of words that get a typing slip. */
const SLIP = 0.05;
/** The share of questions that come with small talk, which is about anything and decides nothing. */
const CHATTY = 0.15;
/** The share of questions without a mark that are heard as if another one had come before. */
const OUT_OF_NOWHERE = 0.15;
/** From about this many examples on, a meaning is heard in most of its wordings. */
const ENOUGH = 40;
const STATES = ["planning", "cycling", "running"] as const;
type Status = (typeof STATES)[number];

/* ------------------------------------------------------------ the examples */

interface Example {
  file: string;
  line: number;
  meaning: string;
  text: string;
  status?: Status;
  toxic?: boolean;
  after?: string;
}

const MARKS: Record<string, Partial<Example>> = {
  planned: { status: "planning" },
  cycling: { status: "cycling" },
  running: { status: "running" },
  toxic: { toxic: true },
};

const mistakes: string[] = [];

function readExamples(file: string): Example[] {
  const examples: Example[] = [];
  let meaning = "";
  for (const [i, whole] of readFileSync(`${FOLDER}/${file}`, "utf8").split(/\r?\n/).entries()) {
    const line = whole.trim();
    const wrong = (what: string) => mistakes.push(`${file}:${i + 1} ${what}: ${line}`);
    if (!line || line.startsWith("#")) continue;
    const head = /^==\s*(\S+)$/.exec(line);
    if (head) {
      meaning = head[1];
      const known = meaningOf(meaning);
      if (!known) wrong("There is no such meaning");
      else if (`${known.group}.txt` !== file) wrong(`It belongs in ${known.group}.txt`);
      continue;
    }
    const [, marks = "", text] = /^(?:\[([^\]]*)\]\s*)?(.*)$/.exec(line) ?? [];
    const example: Example = { file, line: i + 1, meaning, text };
    for (const mark of marks.split(";").map((m) => m.trim())) {
      const [, before] = /^after (\S+)$/.exec(mark) ?? [];
      if (before && meaningOf(before)) example.after = before;
      else if (mark in MARKS) Object.assign(example, MARKS[mark]);
      else if (mark) wrong("This mark is unknown");
    }
    if (!text) wrong("There is no question");
    else if (!meaningOf(meaning)) wrong("It stands under no meaning");
    else examples.push(example);
  }
  return examples;
}

/* ------------------------------------------------------------- the names */

const everyday = (names: string): readonly string[] => names.split(", ");
const FISH = everyday(
  "neon tetra, guppy, molly, platy, angelfish, discus, gourami, tiger barb, cherry barb, zebra danio, harlequin rasbora, pleco, kuhli loach, clown loach, oscar, rainbowfish, swordtail, otocinclus, cardinal tetra, honey gourami, ember tetra, betta, betta, betta, goldfish, goldfish, goldfish, cory, cory",
);
const SHRIMP = everyday("shrimp, cherry shrimp, amano shrimp, ghost shrimp, crystal shrimp");
const SNAIL = everyday("snail, nerite snail, mystery snail, ramshorn snail");
/** What a gap in braces can stand for. All of them turn into the same few classes, so everyday names do. */
const GAPS: Record<string, readonly string[]> = {
  animal: [...FISH, ...SHRIMP, ...SNAIL],
  fish: FISH,
  shrimp: SHRIMP,
  snail: SNAIL,
  plant: everyday(
    "java fern, anubias, java moss, amazon sword, vallisneria, hornwort, cryptocoryne, rotala, monte carlo",
  ),
  material: everyday(
    "driftwood, slate, lava rock, dragon stone, marble, sea shells, coral, pvc pipe, copper",
  ),
  illness: everyday("ich, fin rot, velvet, dropsy, columnaris, popeye, camallanus worms"),
  number: everyday("2, 3, 4, 5, 6, 8, 10, 12, 20"),
};
const GAP = /\{(\w+)\}/g;
const COPIES = 3;

/* ----------------------------------------------------------------- chance */

function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const oneOf = <T>(items: readonly T[], random: () => number): T =>
  items[Math.floor(random() * items.length)];

/* ------------------------------------------------------------ the learning */

interface Lesson extends Example {
  heard: Heard;
  target: number;
}

/** What stands around a question that says nothing about it: any tank, and now and then any question before. */
function aroundFor(lesson: Lesson, random: () => number): string[] {
  return aroundIn({
    status: lesson.status ?? (lesson.toxic ? "running" : oneOf(STATES, random)),
    toxic: lesson.toxic ?? random() < 0.08,
    after: lesson.after ?? (random() < OUT_OF_NOWHERE ? oneOf(ids, random) : undefined),
  });
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const LONG_ENOUGH = 4;

/** The word with two letters swapped, one left out, one doubled or one wrong. */
function slippedIn(word: string, random: () => number): string {
  if (word.length < LONG_ENOUGH || isClass(word)) return word;
  const at = Math.floor(random() * (word.length - 1));
  const [before, letter, after] = [word.slice(0, at), word[at], word.slice(at + 1)];
  const chance = random();
  if (chance < 0.3) return `${before}${after[0]}${letter}${after.slice(1)}`;
  if (chance < 0.6) return before + after;
  if (chance < 0.8) return before + letter + letter + after;
  return before + oneOf([...LETTERS], random) + after;
}

/** What people say before they ask, and after. */
const BEFORE_ASKING = [
  "hi i have a question",
  "hey quick question",
  "okay so um",
  "so basically",
  "sorry if this is a stupid question but",
  "im new to this and",
  "i am a complete beginner",
  "this is my first tank and",
  "i have a {number} litre tank and",
  "my tank has been running for {number} months and",
  "we bought {number} {fish} last week and",
  "i have these two {fish} right and",
  "i have {fish} and {shrimp} in there and",
  "my son has a tank in his room and",
  "i looked everywhere but cant find an answer",
  "not sure if this is the right place but",
  "just wondering",
  "please help me",
  "maybe its nothing but",
  "i got my tank for christmas and",
  "the man in the shop told me something else so",
  "ok next one",
  "random thought",
  "i noticed something today",
  "came home from work and",
];
const AFTER_ASKING = [
  "please help",
  "thanks",
  "thank you so much",
  "any ideas",
  "im not sure",
  "im not sure if thats new",
  "is that normal",
  "i dont know what to do",
  "im really worried",
  "just asking",
  "or am i wrong",
  "if that makes sense",
  "i have had them for {number} weeks",
  "its a {number} litre tank",
  "lol",
  "what do you think",
];

/** The question with some of its words left out, but never all, some mistyped, and now and then in the middle of small talk. */
function halfHeard(heard: Heard, random: () => number): Heard {
  const talk = random();
  const said = [
    ...(talk < CHATTY / 2 ? oneOf(BEFORE, random) : []),
    ...heard.words,
    ...(talk > 1 - CHATTY / 2 ? oneOf(AFTER, random) : []),
  ];
  const kept = said.filter(() => random() >= FORGET);
  const words = (kept.length ? kept : heard.words).map((word) =>
    random() < SLIP ? slippedIn(word, random) : word,
  );
  return { ...heard, words };
}

/** Every feature that more than one example has, and how many have it. A rarer one teaches nothing about new questions. */
function vocabularyOf(lessons: readonly Lesson[]): [hash: number, times: number][] {
  const seen = new Map<number, number>();
  const count = (features: readonly Feature[]) => {
    for (const hash of new Set(features.map((f) => f.hash)))
      seen.set(hash, (seen.get(hash) ?? 0) + 1);
  };
  for (const lesson of lessons) count(featuresOf(lesson.heard, []));
  const around = [
    ...STATES.flatMap((status) => aroundIn({ status, toxic: true })),
    ...ids.flatMap((after) => aroundIn({ after })),
  ].map((text) => hashOf(`a:${text}`));
  for (const hash of around) seen.set(hash, Infinity);
  return [...seen].filter(([, times]) => times >= SEEN_AT_LEAST).sort((a, b) => a[0] - b[0]);
}

function train(lessons: readonly Lesson[], temperature: number): ModelFile {
  const random = randomFrom(SEED);
  const vocabulary = vocabularyOf(lessons);
  const rowOf = new Map(vocabulary.map(([hash], row) => [hash, row]));
  const D = DIMENSIONS;
  const rows = Float64Array.from({ length: vocabulary.length * D }, () => (random() - 0.5) / D);
  const outputs = new Float64Array(ids.length * D);
  const biases = new Float64Array(ids.length);
  // Adagrad: what has moved far moves less, so that rare words learn as well as common ones.
  const rowsMoved = new Float64Array(rows.length).fill(1e-4);
  const outputsMoved = new Float64Array(outputs.length).fill(1e-4);
  const biasesMoved = new Float64Array(ids.length).fill(1e-4);

  const each = new Float64Array(ids.length);
  for (const { target } of lessons) each[target]++;
  const usual = lessons.length / ids.length;
  /** A meaning with few examples counts more, though not as much as one with many. */
  const weights = each.map((n) => Math.min(3, Math.max(0.5, Math.sqrt(usual / Math.max(1, n)))));

  const order = lessons.map((_, i) => i);
  const hidden = new Float64Array(D);
  const back = new Float64Array(D);
  const chances = new Float64Array(ids.length);
  /** Leaves the rows that move the answer most: long ones, and those of common features. */
  const dropTheLeast = (): void => {
    const matters = vocabulary.map(([hash, times], row) => ({
      hash,
      matters: Math.hypot(...rows.subarray(row * D, (row + 1) * D)) * Math.sqrt(times),
    }));
    matters.sort((a, b) => b.matters - a.matters || a.hash - b.hash);
    for (const { hash } of matters.slice(MOST_FEATURES)) rowOf.delete(hash);
  };
  /** The rows that the scores come from: at the end those of the file, so that the outputs learn to live with them. */
  let used = rows;
  const roundOff = (): void => {
    used = Float64Array.from(rows);
    for (const row of rowOf.values()) {
      const { numbers, byte } = inTwoBits(rows.subarray(row * D, (row + 1) * D));
      used.set(
        numbers.map((n) => n * stepOf(byte)),
        row * D,
      );
    }
  };
  for (let round = 0; round < ROUNDS + LAST_ROUNDS; round++) {
    if (round === ROUNDS) dropTheLeast();
    if (round >= ROUNDS) roundOff();
    const isLast = round === ROUNDS + LAST_ROUNDS - 1;
    const rate =
      round < ROUNDS
        ? RATE * (1 - round / ROUNDS)
        : LAST_RATE * (1 - (round - ROUNDS) / LAST_ROUNDS);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const index of order) {
      const lesson = lessons[index];
      const met = featuresOf(halfHeard(lesson.heard, random), aroundFor(lesson, random)).flatMap(
        ({ hash, weight }) => {
          const row = rowOf.get(hash);
          return row === undefined ? [] : [{ at: row * D, weight }];
        },
      );
      if (!met.length) continue;
      hidden.fill(0);
      for (const { at, weight } of met)
        for (let d = 0; d < D; d++) hidden[d] += weight * used[at + d];
      let most = -Infinity;
      for (let m = 0; m < chances.length; m++) {
        let score = biases[m];
        for (let d = 0; d < D; d++) score += hidden[d] * outputs[m * D + d];
        chances[m] = score;
        if (score > most) most = score;
      }
      let all = 0;
      for (let m = 0; m < chances.length; m++) all += chances[m] = Math.exp(chances[m] - most);
      back.fill(0);
      for (let m = 0; m < chances.length; m++) {
        const slope = (chances[m] / all - (m === lesson.target ? 1 : 0)) * weights[lesson.target];
        if (Math.abs(slope) < 1e-5) continue;
        biasesMoved[m] += slope * slope;
        biases[m] -= (rate * slope) / Math.sqrt(biasesMoved[m]);
        for (let d = 0, at = m * D; d < D; d++, at++) {
          back[d] += slope * outputs[at];
          const step = slope * hidden[d];
          outputsMoved[at] += step * step;
          outputs[at] -= (rate * step) / Math.sqrt(outputsMoved[at]);
        }
      }
      if (isLast) continue;
      for (const { at, weight } of met)
        for (let d = 0; d < D; d++) {
          const step = weight * back[d];
          rowsMoved[at + d] += step * step;
          rows[at + d] -= (rate * step) / Math.sqrt(rowsMoved[at + d]);
        }
    }
  }
  const kept = [...rowOf].sort((a, b) => a[0] - b[0]);
  const features = kept.map(([, row]) => inTwoBits(rows.subarray(row * D, (row + 1) * D)));
  const meanings = ids.map((_, m) => inEightBits(outputs.subarray(m * D, (m + 1) * D)));
  return {
    meanings: ids.join(" "),
    dimensions: D,
    temperature,
    hashes: base64(Uint32Array.from(kept, ([hash]) => hash)),
    features: base64(
      Uint8Array.from(
        features.flatMap(({ numbers }) =>
          Array.from({ length: D / 4 }, (_, i) =>
            numbers
              .slice(4 * i, 4 * i + 4)
              .reduce((four, number, at) => four + (((number + 3) / 2) << (2 * at)), 0),
          ),
        ),
      ),
    ),
    featureSteps: base64(Uint8Array.from(features, ({ byte }) => byte)),
    outputs: base64(Int8Array.from(meanings.flatMap(({ numbers }) => numbers))),
    outputSteps: base64(Uint8Array.from(meanings, ({ byte }) => byte)),
    biases: base64(Float32Array.from(biases)),
  };
}

const base64 = (table: Uint8Array | Int8Array | Uint32Array | Float32Array): string =>
  Buffer.from(table.buffer).toString("base64");

/** A row as whole numbers times one step. */
interface Rounded {
  numbers: number[];
  /** The step, as `stepOf` reads it. */
  byte: number;
}

/** Whole numbers for a row, with the step that loses the least. */
function rounded(
  row: Float64Array,
  most: number,
  shares: readonly number[],
  nearest: (value: number) => number,
): Rounded {
  const largest = Math.max(...row.map(Math.abs)) || 1;
  let best: Rounded = { numbers: [], byte: 0 };
  let least = Infinity;
  for (const share of shares) {
    const byte = byteFor((share * largest) / most);
    const step = stepOf(byte);
    const numbers = Array.from(row, (value) =>
      Math.max(-most, Math.min(most, nearest(value / step))),
    );
    const loss = numbers.reduce((sum, n, i) => sum + (n * step - row[i]) ** 2, 0);
    if (loss < least) [best, least] = [{ numbers, byte }, loss];
  }
  return best;
}

/** -3, -1, 1 or 3. */
const inTwoBits = (row: Float64Array): Rounded =>
  rounded(
    row,
    3,
    Array.from({ length: 18 }, (_, i) => 0.9 ** i),
    (value) => 2 * Math.floor(value / 2) + 1,
  );
/** -127 to 127. */
const inEightBits = (row: Float64Array): Rounded => rounded(row, 127, [1], Math.round);

/* -------------------------------------------------------------- the report */

const share = (part: number, whole: number): string =>
  whole ? `${((100 * part) / whole).toFixed(1)}%` : "none";

function judge(file: ModelFile, asked: readonly Lesson[], showWrong: boolean): void {
  const random = randomFrom(SEED);
  const model = openModel(file);
  const results = asked.map((lesson) => {
    const guesses = model.guess(featuresOf(lesson.heard, aroundFor(lesson, random)));
    return { lesson, guesses, rank: guesses.findIndex((g) => g.meaning === lesson.meaning) };
  });
  type Result = (typeof results)[number];
  const first = ({ rank }: Result) => rank === 0;
  const count = (of: readonly Result[], test: (r: Result) => boolean) => of.filter(test).length;
  console.log(
    `Right at first: ${share(count(results, first), results.length)}, among the first three: ${share(
      count(results, (r) => r.rank < 3),
      results.length,
    )}`,
  );
  const sure = results.filter((r) => r.guesses[0].chance >= SURE);
  const asks = results.filter((r) => !sure.includes(r));
  const offered = ({ rank, guesses }: Result) =>
    rank < MOST_CHOICES && guesses[rank].chance >= WORTH_ASKING;
  console.log(
    `Answered at once: ${share(sure.length, results.length)}, right in ${share(count(sure, first), sure.length)}`,
  );
  console.log(
    `Asked back: ${share(asks.length, results.length)}, the right one offered in ${share(count(asks, offered), asks.length)}`,
  );
  console.log("\nHow sure it is, and how often it is right:");
  for (let low = 0; low < 1; low += 0.2) {
    const band = results.filter(
      ({ guesses: [{ chance }] }) => chance >= low && (chance < low + 0.2 || low + 0.2 >= 1),
    );
    console.log(
      `  ${low.toFixed(1)} to ${(low + 0.2).toFixed(1)}: ${share(count(band, first), band.length)} of ${band.length}`,
    );
  }
  console.log("\nBy group:");
  for (const group of new Set(MEANINGS.map((m) => m.group))) {
    const own = results.filter((r) => meaningOf(r.lesson.meaning)?.group === group);
    console.log(`  ${group.padEnd(8)} ${share(count(own, first), own.length)} of ${own.length}`);
  }
  const mixed = new Map<string, number>();
  const wrong = results.filter((r) => !first(r));
  for (const { lesson, guesses } of wrong) {
    const pair = `${lesson.meaning} heard as ${guesses[0].meaning}`;
    mixed.set(pair, (mixed.get(pair) ?? 0) + 1);
  }
  console.log("\nMost often mixed up:");
  for (const [pair, times] of [...mixed].sort((a, b) => b[1] - a[1]).slice(0, 25))
    console.log(`  ${times} x ${pair}`);
  if (!showWrong) return;
  console.log("\nHeard wrong:");
  for (const { lesson, guesses } of wrong)
    console.log(
      `  ${lesson.file}:${lesson.line} "${lesson.text}" is ${lesson.meaning}, heard ${guesses
        .slice(0, 3)
        .map((g) => `${g.meaning} ${g.chance.toFixed(2)}`)
        .join(", ")}`,
    );
}

/** The temperature that makes the held-out questions likeliest. */
function temperatureFor(file: ModelFile, asked: readonly Lesson[]): number {
  const random = randomFrom(SEED);
  const features = asked.map((l) => featuresOf(l.heard, aroundFor(l, random)));
  const surprise = (temperature: number): number => {
    const model = openModel({ ...file, temperature });
    return asked.reduce(
      (sum, { meaning }, i) =>
        sum -
        Math.log((model.guess(features[i]).find((g) => g.meaning === meaning)?.chance ?? 0) + 1e-9),
      0,
    );
  };
  const steps = Array.from({ length: 21 }, (_, i) => Number((0.4 * 1.12 ** i).toFixed(3)));
  const losses = steps.map(surprise);
  return steps[losses.indexOf(Math.min(...losses))];
}

/* ------------------------------------------------------------------ the run */

const options = new Set(process.argv.slice(2));
const data = emptyKbData();
const rowsOf = (file: string): { id: string }[] =>
  JSON.parse(readFileSync(`src/data/kb/${file}.json`, "utf8")) as { id: string }[];
for (const kind of KB_KINDS)
  Object.assign(data, {
    [kind]: kind in LONG_TEXTS ? withTexts(rowsOf(kind), rowsOf(`${kind}-texts`)) : rowsOf(kind),
  });
const kb: Kb = createKb(data);
const ids = MEANINGS.map((m) => m.id);
const indexOf = new Map(ids.map((id, i) => [id, i]));

const written = readdirSync(FOLDER)
  .filter((f) => f.endsWith(".txt"))
  .sort()
  .flatMap(readExamples);
const seenIn = new Map<string, Example>();
for (const example of written) {
  const key = [example.text.toLowerCase(), example.status, example.toxic, example.after].join("|");
  const twin = seenIn.get(key);
  if (twin && twin.meaning !== example.meaning)
    mistakes.push(
      `${example.file}:${example.line} also stands under ${twin.meaning} (${twin.file}:${twin.line}): ${example.text}`,
    );
  seenIn.set(key, twin ?? example);
  for (const [, gap] of example.text.matchAll(GAP))
    if (!(gap in GAPS)) mistakes.push(`${example.file}:${example.line} unknown gap {${gap}}`);
}
if (mistakes.length) {
  console.error(mistakes.join("\n"));
  process.exit(1);
}
const examples = [...seenIn.values()];

const names = randomFrom(SEED);
const lessonOf = (example: Example, text: string): Lesson => ({
  ...example,
  text,
  heard: heardIn(kb, text),
  target: indexOf.get(example.meaning) ?? 0,
});
const filled = (text: string): string =>
  text.replace(GAP, (_, gap: string) => oneOf(GAPS[gap], names));
/** A question with gaps teaches more than once, each time with other names. */
const lessonsFrom = (example: Example): Lesson[] =>
  Array.from({ length: example.text.includes("{") ? COPIES : 1 }, () =>
    lessonOf(example, filled(example.text)),
  );
const [BEFORE, AFTER] = [BEFORE_ASKING, AFTER_ASKING].map((said) =>
  said.map((text) => heardIn(kb, filled(text)).words),
);
/** The questions on the buttons, with their gaps filled. */
const buttons = MEANINGS.flatMap(({ id, group, ask, askAll, variants = [] }) =>
  [ask, askAll, ...variants.map((v) => v.ask)].flatMap((text) =>
    text === undefined
      ? []
      : lessonsFrom({
          file: `${group}.txt`,
          line: 0,
          meaning: id,
          text: text
            .replace("{other}", "{fish}")
            .replace("{mine}", "my {fish}")
            .replace("{problem}", "{illness}")
            .replace("{term}", "KH")
            .replace("{value}", "nitrate"),
        }),
  ),
);

const isHeldOut = ({ text }: Example): boolean => hashOf(text.toLowerCase()) % 10 === 0;
const learned = examples.filter((e) => !isHeldOut(e)).flatMap(lessonsFrom);
const asked = examples.filter(isHeldOut).map((e) => lessonsFrom(e)[0]);
console.log(
  `${examples.length} examples for ${ids.length} meanings, ${asked.length} of them held out`,
);
const counted = MEANINGS.map(({ id, group }) => ({
  id,
  group,
  count: examples.filter((e) => e.meaning === id).length,
}));
if (options.has("--check")) {
  for (const group of new Set(counted.map((c) => c.group)))
    console.log(
      `\n${group}: ${counted.flatMap((c) => (c.group === group ? `${c.id} ${c.count}` : [])).join(", ")}`,
    );
  process.exit(0);
}
const few = counted.filter((c) => c.count < ENOUGH).sort((a, b) => a.count - b.count);
if (few.length)
  console.log(
    `${few.length} meanings have fewer than ${ENOUGH} examples: ${few
      .slice(0, 12)
      .map((c) => `${c.id} ${c.count}`)
      .join(", ")}${few.length > 12 ? " and more" : ""}`,
  );

const trial = train([...learned, ...buttons], 1);
const temperature = temperatureFor(trial, asked);
console.log(`Temperature ${temperature}\n`);
judge({ ...trial, temperature }, asked, options.has("--wrong"));

if (!options.has("--report")) {
  const everything = [...learned, ...examples.filter(isHeldOut).flatMap(lessonsFrom), ...buttons];
  // The shape that vp fmt gives it, so that formatting changes nothing.
  const file = JSON.stringify(train(everything, temperature), null, 2);
  writeFileSync(MODEL, `${file}\n`);
  console.log(`\n${MODEL}: ${(file.length / 1024).toFixed(0)} KB`);
}

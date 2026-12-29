import { beforeAll, describe, expect, it } from "vite-plus/test";

import { readKb } from "../../data";
import type { Kb } from "../../data";
import { MEANINGS } from "../meanings";
import { aroundIn } from "./around";
import { featuresOf, hashOf } from "./features";
import { loadEar } from "./index";
import type { Ear } from "./index";
import { byteFor, openModel } from "./model";
import type { ModelFile } from "./model";
import { heardIn } from "./tokens";

let kb: Kb;
beforeAll(async () => {
  kb = await readKb();
});

const base64 = (bytes: Iterable<number>): string => btoa(String.fromCharCode(...bytes));

describe("what is heard", () => {
  const heard = (question: string): string => heardIn(kb, question).words.join(" ");

  it.each([
    ["how big do angelfish get", "how big do xanimal get"],
    ["how big do guppies get", "how big do xanimal get"],
    ["can a betta live with cherry shrimp", "can a xbetta live with xshrimp"],
    ["will java fern grow in 60 litres", "will xrhizome grow in xlitre"],
    ["do i need a 100w heater", "do i need a xwatt heater"],
    ["can i keep 6 corys", "can i keep xnumber xcory"],
  ])("puts a class in place of names and numbers: %s", (question, words) => {
    expect(heard(question)).toBe(words);
  });

  it("keeps the words for materials and illnesses, and marks them", () => {
    expect(heardIn(kb, "is slate safe").marks).toContain("xmaterial");
    expect(heardIn(kb, "is slate safe").words).toContain("slate");
    expect(heardIn(kb, "how do i treat ich").marks).toContain("xillness");
  });

  it("keeps something of a question without a single known word", () => {
    expect(heardIn(kb, "why").words.length).toBeGreaterThan(0);
  });

  it("gives a word and its other forms something in common", () => {
    const parts = (word: string) =>
      new Set(featuresOf({ words: [word], marks: [] }, []).map((f) => f.hash));
    const [one, other] = [parts("feeding"), parts("feed")];
    expect([...one].filter((hash) => other.has(hash)).length).toBeGreaterThan(2);
  });

  it("knows the state of the tank and the question before", () => {
    expect(aroundIn({ status: "cycling", toxic: true, after: "lifespan" })).toEqual([
      "state:cycling",
      "state:toxic",
      "after:lifespan",
      "after-group:life",
    ]);
    expect(aroundIn({ after: "no-such-meaning" })).toEqual([]);
  });
});

const floats = (...values: number[]): string =>
  base64(new Uint8Array(Float32Array.from(values).buffer));

describe("the model", () => {
  const hashes = ["w:big", "w:old"].map(hashOf).sort((a, b) => a - b);
  // Four numbers share a byte, the first in the lowest two bits. 0 to 3 stand for -3, -1, 1 and 3.
  const rowFor = (word: string): number => (word === "w:big" ? 0b0111 : 0b1101);
  const byHash = new Map(["w:big", "w:old"].map((w) => [hashOf(w), rowFor(w)]));
  const quarter = byteFor(1 / 4);
  const file: ModelFile = {
    meanings: "adult-size lifespan",
    dimensions: 4,
    temperature: 1,
    hashes: base64(new Uint8Array(Uint32Array.from(hashes).buffer)),
    features: base64(hashes.flatMap((h) => byHash.get(h) ?? [])),
    featureSteps: base64([quarter, quarter]),
    outputs: base64([100, 0, 0, 0, 0, 100, 0, 0]),
    outputSteps: base64([byteFor(0.04), byteFor(0.04)]),
    biases: floats(0, 0),
  };

  it("gives chances that add up, the likeliest first", () => {
    const guesses = openModel(file).guess([{ hash: hashOf("w:old"), weight: 1 }]);
    expect(guesses[0].meaning).toBe("lifespan");
    // Steps are rounded to one of 256 sizes, which moves a score of 4 by a few hundredths.
    expect(guesses[0].chance).toBeCloseTo(1 / (1 + Math.exp(-4)), 2);
    expect(guesses[0].chance + guesses[1].chance).toBeCloseTo(1);
  });

  it("takes nothing from words it has never met", () => {
    const [guess] = openModel(file).guess([{ hash: hashOf("w:zebra"), weight: 1 }]);
    expect(guess.chance).toBeCloseTo(0.5);
  });

  it("refuses a damaged file", () => {
    expect(() => openModel({ ...file, features: "AAAA" })).toThrow("damaged");
  });
});

describe("the trained ear", () => {
  let ear: Ear;
  beforeAll(async () => {
    const loaded = await loadEar();
    if (!loaded) throw new Error("There is no model. Run node scripts/train-ear.ts");
    ear = loaded;
  });

  it("knows every meaning, and no other", () => {
    const guesses = ear.hear(kb, "how long do they live", []);
    expect(guesses.map((g) => g.meaning).sort()).toEqual(MEANINGS.map((m) => m.id).sort());
  });

  it("hears the same wherever a name stands", () => {
    const around = aroundIn({ status: "running" });
    const [a, b] = ["how old do guppies get", "how old do mollies get"].map(
      (q) => ear.hear(kb, q, around)[0],
    );
    expect(a).toEqual(b);
    expect(a.meaning).toBe("lifespan");
  });
});

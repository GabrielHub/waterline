import type { Kb } from "../../data/kb";
import { featuresOf } from "./features";
import { openModel } from "./model";
import type { Guess, ModelFile } from "./model";
import { heardIn } from "./tokens";

export type { Guess } from "./model";

/** Tells which of the meanings in `meanings.ts` a question has. */
export interface Ear {
  /** All meanings, the likeliest first. */
  hear(kb: Kb, question: string, around: readonly string[]): Guess[];
}

export function openEar(file: ModelFile): Ear {
  const model = openModel(file);
  return {
    hear: (kb, question, around) => model.guess(featuresOf(heardIn(kb, question), around)),
  };
}

/** A chunk of its own, like the files of the library. A glob keeps TypeScript from inferring a type for it. */
const files = import.meta.glob<unknown>("./model.json", { import: "default" });

let pending: Promise<Ear | null> | null = null;

/** Reads the model once. Without it the rules answer alone, and the next question tries again. */
export function loadEar(): Promise<Ear | null> {
  pending ??= readEar().catch(() => {
    pending = null;
    return null;
  });
  return pending;
}

async function readEar(): Promise<Ear | null> {
  const load = files["./model.json"];
  // scripts/train-ear.ts wrote it, and `openModel` checks the sizes.
  return load ? openEar((await load()) as ModelFile) : null;
}

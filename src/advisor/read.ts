import type { Kb } from "../data/kb";
import { recentReadings } from "../domain/readings";
import type { TankDesign } from "../domain/types";
import type { Topic } from "./types";
import { understand } from "./understand";
import type { Query } from "./understand";

/** A temperature says how cold the tank is, not what the question is about. */
export const hasValues = ({ readings }: Query): boolean =>
  Object.keys(readings).some((key) => key !== "tempC");

/** "Is 2 ppm bad", in a tank whose last test showed 2 ppm ammonia, is about that ammonia. */
export function withToxin(question: string, design: TankDesign, now: Date): string {
  if (
    /\b(ammonia|nitrites?|nitrates?|co2|chlor\w*|copper|iron|tds|ppm (mean|stand))\b/i.test(
      question,
    )
  )
    return question;
  const last = recentReadings(design, now);
  return question.replace(/\b(\d+(?:\.\d+)?) ?ppm\b/i, (text, value: string) => {
    const toxin = (["ammonia", "nitrite", "nitrate"] as const).find(
      (key) => last?.[key] === Number(value),
    );
    return toxin ? `${text} ${toxin}` : text;
  });
}

/** Only ammonia or only nitrite was named, and it takes both to know. */
const isHalf = ({ readings }: Query): boolean =>
  (readings.ammonia === undefined) !== (readings.nitrite === undefined);
const IS_DONE = /\b(done|finished|cycled|ready|complete|over)\b/;

/** Reads a question by the rules. */
export function read(
  question: string,
  design: TankDesign,
  kb: Kb,
  topic: Topic | null,
  now: Date,
): Query {
  const q = understand(withToxin(question, design, now), design, kb, topic);
  // One zero does not end the cycle, whatever it says about today.
  return design.status !== "running" && IS_DONE.test(q.text) && isHalf(q)
    ? { ...q, intent: "cycle", readings: {}, basic: undefined, animals: [] }
    : q;
}

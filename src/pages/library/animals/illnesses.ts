import type { Species } from "../../../data";

/* The illnesses that a care text names, so that their pages are one step away. Chosen by hand, as in
   lib/problemGuides.ts: a search for every name would link a "velvet black" cichlid to velvet. */

const RIFT_LAKES: readonly Species["group"][] = ["malawi-cichlid", "tanganyika-cichlid"];

interface Named {
  /** Id of the problem. */
  problem: string;
  says: RegExp;
  /** Groups it is about, where the same word means something else for the others. */
  only?: readonly Species["group"][];
}

const NAMED: readonly Named[] = [
  { problem: "neon-tetra-disease", says: /neon tetra disease/i },
  { problem: "ich", says: /\b(?:ich|white ?spot)\b/i },
  { problem: "velvet", says: /\bvelvet\b(?! black)/i },
  { problem: "columnaris", says: /\bcolumnaris\b/i },
  { problem: "fin-rot", says: /\bfin rot\b/i },
  { problem: "dropsy", says: /\bdropsy\b/i },
  { problem: "dwarf-gourami-iridovirus", says: /\bdwarf gourami iridovirus\b/i },
  { problem: "hole-in-the-head", says: /\bhole[- ]in[- ]the[- ]head\b|\bpitting on the head\b/i },
  { problem: "skin-and-gill-flukes", says: /\b(?:skin|gill) flukes\b/i },
  { problem: "cotton-wool-fungus", says: /(?<!\bskin )\bfungus\b|\bfungal infections?\b/i },
  { problem: "malawi-bloat", says: /\bbloat\b/i, only: RIFT_LAKES },
  {
    problem: "swim-bladder-disorder",
    says: /\bfloating trouble\b|\bswim bladder (?:problems?|trouble)\b/i,
  },
  {
    problem: "wasting",
    says: /\bwasting\b|\binternal parasites\b|\bhollow[- ]bell(?:y|ies|ied)\b/i,
  },
  { problem: "clamped-fins", says: /\bclamped fins\b/i },
  {
    problem: "shrimp-failed-molt",
    says: /\bfailed moults?\b|\bmoult cleanly\b/i,
    only: ["shrimp"],
  },
  { problem: "snail-shell-erosion", says: /\bshell from pitting\b/i, only: ["snail"] },
];

/** Every illness named here, so that a test can compare them with the library. */
export const NAMED_ILLNESSES: readonly string[] = NAMED.map(({ problem }) => problem);

export interface Piece {
  text: string;
  /** Id of the problem these words name. */
  problem?: string;
}

/** A care text cut at the words that name an illness. Each illness is marked once, where it comes up first. */
export function markIllnesses(care: string, group: Species["group"]): Piece[] {
  const found = NAMED.flatMap(({ problem, says, only }) => {
    const match = only && !only.includes(group) ? null : says.exec(care);
    return match ? [{ problem, from: match.index, text: match[0] }] : [];
  }).sort((a, b) => a.from - b.from);
  const pieces: Piece[] = [];
  let read = 0;
  for (const { problem, from, text } of found) {
    if (from < read) continue;
    if (from > read) pieces.push({ text: care.slice(read, from) });
    pieces.push({ text, problem });
    read = from + text.length;
  }
  if (read < care.length) pieces.push({ text: care.slice(read) });
  return pieces;
}

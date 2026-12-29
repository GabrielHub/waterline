import { CircleCheck, CircleHelp, Info, OctagonX, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { common } from "../copy/common";
import type { AnswerKind } from "../domain/answer";
import type { StockingBand } from "../domain/stocking";
import type { Severity } from "../domain/types";

/** Status colours. Always shown together with a word or an icon. */
export type Tone = "fern" | "amber" | "cardinal" | "water" | "silt";
export type VerdictKind = "yes" | "maybe" | "no" | "info";

/** For icons and type. Every tone reaches 4.5:1 on the ground of every stratum. */
export const TONE_TEXT: Record<Tone, string> = {
  fern: "text-fern",
  amber: "text-amber",
  cardinal: "text-cardinal",
  water: "text-ink",
  silt: "text-silt",
};

export const TONE_FILL: Record<Tone, string> = {
  fern: "bg-fern",
  amber: "bg-amber",
  cardinal: "bg-cardinal",
  water: "bg-water",
  silt: "bg-silt",
};

export const SEVERITY: Record<Severity, { tone: Tone; icon: LucideIcon }> = {
  stop: { tone: "cardinal", icon: OctagonX },
  warn: { tone: "amber", icon: TriangleAlert },
  note: { tone: "silt", icon: Info },
};

export const VERDICT: Record<VerdictKind, { tone: Tone; icon: LucideIcon }> = {
  yes: { tone: "fern", icon: CircleCheck },
  maybe: { tone: "amber", icon: CircleHelp },
  no: { tone: "cardinal", icon: OctagonX },
  info: { tone: "silt", icon: Info },
};

/**
 * The mark of each stocking level. It belongs to the level only: a problem between animals never changes it. The words
 * are `stockingCopy.bands`. See LevelMark.
 */
export const LEVEL: Record<StockingBand, { tone: Tone; icon: LucideIcon }> = {
  comfortable: { tone: "fern", icon: CircleCheck },
  moderate: { tone: "fern", icon: CircleCheck },
  full: { tone: "amber", icon: TriangleAlert },
  high: { tone: "cardinal", icon: OctagonX },
  severe: { tone: "cardinal", icon: OctagonX },
};

/** The mark of an answer, with its label for screen readers: how serious the problem is, or else the verdict. */
export const markOf = (
  verdict: VerdictKind,
  severity?: Severity,
): { tone: Tone; icon: LucideIcon; label: string } =>
  severity
    ? { ...SEVERITY[severity], label: common.issues.severity[severity] }
    : { ...VERDICT[verdict], label: common.verdict[verdict] };

/** The mark of the one answer about an animal and a tank (src/domain/answer.ts). A caution never gets a check. */
export const ANSWER: Record<AnswerKind, ReturnType<typeof markOf>> = {
  yes: markOf("yes"),
  maybe: markOf("maybe", "warn"),
  no: markOf("no"),
  wait: markOf("info"),
  kept: markOf("info"),
};

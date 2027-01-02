import { advisorCopy } from "../copy/advisor";
import type { Severity } from "../domain/types";
import { dropDoses, withoutOpenDose } from "./doses";
import type { Answer, AnswerVerdict, Reason, Section } from "./types";

/** An answer in the plain form that Claude writes it in. worker/lib/prompt.ts describes the form. */
export interface Written extends Pick<Answer, "verdict" | "severity" | "headline"> {
  steps: Reason[];
  reasons: Reason[];
  sections: Section[];
  /** Records named as sources, as "species/betta". */
  records: string[];
  followUps: string[];
}

/** What the first line can say. Danger is neither a yes nor a no, so it takes the place of "info". */
const VERDICTS: readonly (readonly [string, AnswerVerdict, Severity?])[] = [
  ["yes", "yes"],
  ["maybe", "maybe"],
  ["no", "no"],
  ["info", "info"],
  ["act today", "info", "warn"],
  ["act now", "info", "stop"],
];

const { why, next, seeVet } = advisorCopy.health;
const { labelDose } = advisorCopy.medicines;
/** The only headings, the same ones that the built-in answers use. */
export const HEADINGS: readonly string[] = [why, next, seeVet];

const STEP = /^\d+[.)]\s/;

/** Takes out Markdown and the long dashes that the rest of the app does without. */
const plain = (text: string): string =>
  text
    .replace(/\*\*|`/g, "")
    .replace(/\s*\u2014\s*/g, ", ")
    .trim();

/** Reads an answer, or as much of it as has arrived. */
export function readWritten(text: string, finished: boolean): Written {
  const out: Written = {
    verdict: "info",
    headline: "",
    steps: [],
    reasons: [],
    sections: [],
    records: [],
    followUps: [],
  };
  /** The points under the last heading. Without one, or below a heading of Claude's own, they are reasons. */
  let under: Reason[] | null = null;
  const take = (line: string): void => {
    const [, key, value] = /^(verdict|source|next):\s*(.*)$/i.exec(line) ?? [];
    switch (key?.toLowerCase()) {
      case "verdict":
        [, out.verdict, out.severity] = VERDICTS.find(([name]) => name === value.toLowerCase()) ?? [
          "",
          "info",
        ];
        return;
      case "source":
        out.records.push(value.trim());
        return;
      case "next":
        out.followUps.push(plain(value));
        return;
    }
    if (out.headline && line.startsWith("#")) {
      const heading = plain(line.replace(/^#+/, "")).toLowerCase();
      const title = HEADINGS.find((h) => h.toLowerCase() === heading);
      const known = out.sections.find((section) => section.title === title);
      under = title ? (known?.points ?? []) : null;
      if (title && under && !known) out.sections.push({ title, points: under });
      return;
    }
    const said = plain(line.replace(/^([-*!]|#+|\d+[.)])\s+/, ""));
    if (!said) return;
    // Claude is told to give no doses of medicines. This makes sure of it.
    const point = dropDoses(said) || labelDose;
    if (!out.headline) out.headline = point;
    else
      (under ?? (STEP.test(line) ? out.steps : out.reasons)).push(
        line.startsWith("!") ? { text: point, severity: "warn" } : { text: point },
      );
  };

  const lines = text.split("\n").map((line) => line.trim());
  const last = finished ? "" : (lines.pop() ?? "");
  for (const line of lines) if (line) take(line);
  // An unfinished line could still turn into "source:", so it only shows where text has to come next.
  const started = lines.some((line) => line !== "");
  if (/^([-!]|\d+[.)]) ./.test(last) || (started && !out.headline)) take(withoutOpenDose(last));
  return { ...out, sections: out.sections.filter((section) => section.points.length > 0) };
}

/** The same form for an answer that is there already, so that Claude finds the conversation in the form it writes. */
export function asWritten({
  verdict,
  severity,
  headline,
  steps = [],
  reasons,
  sections = [],
}: Answer): string {
  const [first] = VERDICTS.find(([, v, s]) => v === verdict && s === severity) ?? [verdict];
  const whole = ({ text, detail }: Reason): string => (detail ? `${text} ${detail}` : text);
  const point = (r: Reason): string =>
    `${r.severity === "stop" || r.severity === "warn" ? "!" : "-"} ${whole(r)}`;
  return [
    `verdict: ${first}`,
    headline,
    ...steps.map((step, index) => `${index + 1}. ${whole(step)}`),
    ...reasons.map(point),
    ...sections.flatMap(({ title, points }) => [`# ${title}`, ...points.map(point)]),
  ].join("\n");
}

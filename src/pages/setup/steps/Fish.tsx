import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Species } from "../../../data/schema";
import { lowerName } from "../../../domain/names";
import type { Look } from "../../../domain/recommend";
import { fmtLength } from "../../../domain/units";
import { SpeciesFigure } from "../../../ui";
import { atHome, bestOf, LOOK_SCORE, showcase, suits } from "../design";
import { Picks } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.fish;
const LOOKS: readonly Look[] = [
  "colourful",
  "shoal",
  "centrepiece",
  "natural",
  "tiny",
  "large",
  "unusual",
];

/** From this score on an animal is what the answer means. */
const MATCHES = 0.6;

export function Fish({ form, patch, design, kb, prefs }: StepProps) {
  // The pictures are chosen from what suits the earlier answers, and stay put while looks are ticked.
  const { looks: _looks, ...others } = form;
  const key = JSON.stringify(others);
  const examples = useMemo(() => {
    const out = new Map<Look, Species>();
    if (!kb) return out;
    const suited = kb.species.filter(
      (s) => s.kind === "fish" && atHome(s, form) && suits(s, form, design),
    );
    const used = new Set<string>();
    for (const look of LOOKS) {
      const rank = (s: Species): number => showcase(s) + 3 * LOOK_SCORE[look](s);
      const best = bestOf(
        suited.filter((s) => !used.has(s.id) && LOOK_SCORE[look](s) > MATCHES),
        rank,
      );
      if (!best) continue;
      used.add(best.id);
      out.set(look, best);
    }
    return out;
    // `key` holds every answer but this one, and the design follows from the answers.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [kb, key]);
  return (
    <Picks
      legend={copy.legend}
      tall
      values={form.looks}
      onChange={(looks) => patch({ looks })}
      options={LOOKS.map((look) => {
        const example = examples.get(look);
        return {
          value: look,
          title: copy.looks[look],
          hint: example
            ? copy.such(lowerName(example.name), fmtLength(example.sizeCm, prefs))
            : kb && copy.noneSuit,
          figure: example && (
            <SpeciesFigure
              species={example}
              decorative
              className="max-h-24 w-full max-sm:max-h-18"
            />
          ),
        };
      })}
    />
  );
}

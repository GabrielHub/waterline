import { useMemo } from "react";
import { useKb } from "../../../data";
import type { Species } from "../../../data";
import { TextLink } from "../../../ui";
import { libraryPath } from "../lib/paths";
import { markIllnesses } from "./illnesses";

const PROBLEMS = ["problems"] as const;

/** The care advice, with the illnesses it names as links. They arrive after the page and move nothing. */
export function CareText({ species: { care, group } }: { species: Species }) {
  const problems = useKb(PROBLEMS)?.problemsById;
  const pieces = useMemo(() => markIllnesses(care, group), [care, group]);
  return pieces.map(({ text, problem }, i) =>
    problem && problems?.has(problem) ? (
      <TextLink key={i} to={libraryPath("problems", problem)}>
        {text}
      </TextLink>
    ) : (
      text
    ),
  );
}

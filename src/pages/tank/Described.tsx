import { useMemo } from "react";
import { useKb } from "../../data";
import { useDesign, usePrefs } from "../../domain/store";
import { describe, DESCRIBED } from "./describe";

/** The picture in words. The canvas points to it. */
export function Described() {
  const design = useDesign();
  const kb = useKb();
  const prefs = usePrefs();
  const text = useMemo(() => describe(design, kb, prefs), [design, kb, prefs]);
  return (
    <p id={DESCRIBED} className="sr-only">
      {text}
    </p>
  );
}

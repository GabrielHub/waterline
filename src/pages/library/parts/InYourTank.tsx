import type { ReactNode } from "react";
import { library } from "../../../copy/library";
import type { Kb } from "../../../data";
import { waterLitres } from "../../../domain/geometry";
import { useApp, useDesign, usePrefs } from "../../../domain/store";
import { waterHeld } from "../../../domain/tankSize";
import type { Issue, Livestock } from "../../../domain/types";
import { fmtWater } from "../../../domain/units";
import { Cutaway, Disclosure, IssueList, TextLink } from "../../../ui";
import { Outsize } from "./Outsize";

/** Which tank an answer is about: the reader's own by name, or the sample tank and the way to an own one. */
export function WhichTank() {
  const design = useDesign();
  const prefs = usePrefs();
  const own = useApp((s) => s.hasOwnTank);
  if (own) return library.yours.tankLine(design.name, waterHeld(design, prefs));
  return (
    <>
      {library.yours.sampleLine(fmtWater(waterLitres(design), prefs))}{" "}
      <TextLink to="/setup">{library.yours.setUp}</TextLink>
    </>
  );
}

/** The same beside an answer that is about the animals in it. */
export function Checked() {
  const own = useApp((s) => s.hasOwnTank);
  if (own) return library.yours.checked(library.yours.here.own);
  return (
    <>
      {library.yours.checked(library.yours.here.sample)}{" "}
      <TextLink to="/setup">{library.yours.setUp}</TextLink>
    </>
  );
}

interface InYourTankProps {
  kb: Kb;
  /** Animals being considered, drawn into the tank. */
  preview: Livestock;
  children: ReactNode;
}

/** The reader's tank to scale with the animals being considered in it, and what speaks for and against them beside it. */
export function InYourTank({ kb, preview, children }: InYourTankProps) {
  const design = useDesign();
  const own = useApp((s) => s.hasOwnTank);
  const considered = kb.speciesById.get(preview.speciesId);
  const outsize = considered && considered.sizeCm > design.tank.lengthCm ? considered : null;
  return (
    <section
      aria-labelledby="in-your-tank"
      className="grid items-center gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"
    >
      <div className="min-w-0">
        {outsize ? (
          <Outsize species={outsize} tank={design.tank} />
        ) : (
          <Cutaway design={design} kb={kb} preview={preview} maxHeight={480} />
        )}
      </div>
      <div className="max-lg:order-first">
        <h2 id="in-your-tank" className="text-2xl max-md:text-xl">
          {own ? library.yours.title : library.yours.titleSample}
        </h2>
        <p className="mt-2 text-silt">
          <WhichTank />
        </p>
        {children}
      </div>
    </section>
  );
}

/** Problems and cautions in full, with the smaller points folded away. */
export function Findings({ issues, className }: { issues: readonly Issue[]; className?: string }) {
  const main = issues.filter((i) => i.severity !== "note");
  const notes = issues.filter((i) => i.severity === "note");
  if (!issues.length) return null;
  return (
    <div className={className ?? "mt-6"}>
      {main.length > 0 && <IssueList issues={main} />}
      {notes.length > 0 && (
        <Disclosure
          summary={library.yours.notes(notes.length)}
          className={main.length > 0 ? "mt-5" : undefined}
        >
          <IssueList issues={notes} className="pt-2" />
        </Disclosure>
      )}
    </div>
  );
}

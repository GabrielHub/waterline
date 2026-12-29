import { planCopy } from "../../copy/plan";
import { PageBar, SectionLinks, useCurrentSection } from "../../ui";
import type { SectionId } from "./logic/places";

const copy = planCopy.sections;
const SECTIONS = [
  "water",
  "forecast",
  "equipment",
  "plants",
  "ground",
  "costs",
  "jobs",
] as const satisfies readonly SectionId[];
const LINKS = [{ id: "", label: copy.top }, ...SECTIONS.map((id) => ({ id, label: copy[id] }))];

/** Where you are in the plan, once its title has gone. */
export function SectionNav() {
  const [here, aim] = useCurrentSection(SECTIONS);
  return (
    <PageBar>
      <SectionLinks label={copy.label} links={LINKS} here={here} onAim={aim} />
    </PageBar>
  );
}

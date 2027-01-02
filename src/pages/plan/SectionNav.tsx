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
  "diary",
] as const satisfies readonly SectionId[];
/** Before there is water there is something to buy. */
const PLANNED = ["shopping", ...SECTIONS] as const;
const linksTo = (ids: readonly SectionId[]) => [
  { id: "", label: copy.top },
  ...ids.map((id) => ({ id, label: copy[id] })),
];
const LINKS = linksTo(SECTIONS);
const PLANNED_LINKS = linksTo(PLANNED);

/** Where you are in the plan, once its title has gone. */
export function SectionNav({ planning }: { planning: boolean }) {
  const [here, aim] = useCurrentSection(planning ? PLANNED : SECTIONS);
  return (
    <PageBar>
      <SectionLinks
        label={copy.label}
        links={planning ? PLANNED_LINKS : LINKS}
        here={here}
        onAim={aim}
      />
    </PageBar>
  );
}

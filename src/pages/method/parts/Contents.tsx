import { method } from "../../../copy/method";
import { PageBar, SectionLinks, useCurrentSection, useMedia } from "../../../ui";
import { CHAPTERS } from "../lib/chapters";

const LINKS = CHAPTERS.map((id) => ({ id, label: method[id].title }));

/** What is on the page and where you are in it: beside the text, or in the bar of the page on small screens. */
export function Contents() {
  const [here, aim] = useCurrentSection(CHAPTERS);
  const narrow = useMedia("(width < 64rem)");
  const links = (
    <SectionLinks
      label={method.contents}
      links={LINKS}
      here={here}
      onAim={aim}
      column={!narrow}
      className={narrow ? undefined : "sticky top-[calc(var(--bar-top)+2rem)] self-start"}
    />
  );
  return narrow ? <PageBar>{links}</PageBar> : links;
}

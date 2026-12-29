import { tank as copy } from "../../copy/tank";
import { useKb } from "../../data";
import { useDesign } from "../../domain/store";
import { Button, ButtonLink, Cutaway, Page, useMedia } from "../../ui";
import { useTankPrefs } from "./store";
import type { Phase } from "./store";

const reload = { label: copy.still.reload, run: () => window.location.reload() };
/** What can be done about it, for the reasons that leave something to do. */
const WAY_BACK: Partial<Record<Phase, { label: string; run: () => void }>> = {
  "data-saver": {
    label: copy.still.load,
    run: () => useTankPrefs.setState({ loadAnyway: true }),
  },
  failed: reload,
  lost: reload,
};

/** Shown when the 3D view is not running: the same tank as a drawing, afloat like on the other pages. */
export function Still({ reason }: { reason: Exclude<Phase, "loading" | "ready"> }) {
  const design = useDesign();
  const kb = useKb();
  const { title, body } = copy.still[reason];
  const back = WAY_BACK[reason];
  const wide = useMedia("(width >= 1024px)");
  const short = useMedia("(height < 850px)");
  const reasons = (
    <div role="alert" className={wide ? "pt-32" : undefined}>
      <p className="max-w-[48ch] text-lg">{body}</p>
      <div className="mt-6 flex flex-wrap gap-2">
        {back && (
          <Button variant="primary" onClick={back.run}>
            {back.label}
          </Button>
        )}
        <ButtonLink to="/stock" variant={back ? "secondary" : "primary"}>
          {copy.still.stock}
        </ButtonLink>
        <ButtonLink to="/ask">{copy.still.ask}</ButtonLink>
      </div>
    </div>
  );
  return (
    <div
      // This page scrolls by itself, and the water looks at the window.
      onScroll={() => window.dispatchEvent(new Event("scroll"))}
      className="air absolute inset-0 flex flex-col overflow-y-auto overscroll-contain pt-(--bar-top) pb-(--bar-bottom)"
    >
      {/* Beside the tank there is room for the reason. On small screens it comes before everything else. */}
      <Page title={title} titleMax={wide ? 132 : 104} flush beside={wide ? undefined : reasons}>
        <div className="lg:grid lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] lg:gap-x-12">
          <Cutaway design={design} kb={kb} afloat maxHeight={wide && !short ? 560 : 420} />
          {wide && reasons}
        </div>
      </Page>
    </div>
  );
}

import { common } from "../../copy/common";
import { tools as copy } from "../../copy/tools";
import { Cutaway, Page, TextLink, useMedia } from "../../ui";
import type { ToolContext } from "./context";
import { GLANCE } from "./glance";
import { NoLibrary } from "./parts/NoLibrary";
import { BESIDE, Placed } from "./parts/Placed";
import { Reading } from "./parts/Reading";
import { TOOL_IDS } from "./registry";
import type { ToolId } from "./registry";

/** Shown at their place: in the water, above it, under the tank and beside it. */
const IN_PLACE: readonly ToolId[] = ["volume", "light", "weight", ...BESIDE];
const OTHERS = TOOL_IDS.filter((id) => !IN_PLACE.includes(id));

/** The person's tank with what each tool reads at the place it is about, and the other tools under it. */
export function ToolIndex({ ctx }: { ctx: ToolContext }) {
  const narrow = useMedia("(width < 1024px)");
  const tall = useMedia("(height >= 1000px)");
  const [water] = GLANCE.volume(ctx);
  const light = <Reading id="light" ctx={ctx} large />;
  return (
    <Page
      title={water}
      name={common.pages.tools.title}
      spokenTitle={copy.index.title(water)}
      titleMax={236}
      steady
      flush
      above={
        <>
          {!ctx.kb && <NoLibrary />}
          <p className="max-w-[62ch] text-lg text-silt">
            {ctx.ownTank ? copy.index.intro(ctx.design.name) : copy.index.introSample}
          </p>
          {narrow && <div className="mt-6">{light}</div>}
          <TextLink to="/tools/volume" className="title mt-6 block w-fit text-lg">
            {copy.items.volume.name}
          </TextLink>
        </>
      }
      beside={!narrow && light}
    >
      <div className="lg:pr-76">
        <Cutaway
          design={ctx.design}
          kb={ctx.kb}
          afloat
          emptyNote={false}
          needsNote={false}
          // What the drawing itself has to say goes under the weight.
          className="lg:[&>div+div]:pt-22"
          maxHeight={narrow ? 420 : tall ? 640 : 500}
          notes={narrow ? undefined : (at) => <Placed ctx={ctx} at={at} />}
        />
      </div>
      {narrow && (
        <ul className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {(["weight", ...BESIDE] as const).map((id) => (
            <li key={id}>
              <Reading id={id} ctx={ctx} large />
            </li>
          ))}
        </ul>
      )}
      <h2 className="title mt-20 text-2xl max-md:mt-14">{copy.index.more}</h2>
      <ul className="mt-7 gap-x-16 space-y-5 max-md:mt-5 xl:columns-2">
        {OTHERS.map((id) => (
          <li key={id} className="break-inside-avoid">
            <Reading id={id} ctx={ctx} row />
          </li>
        ))}
      </ul>
    </Page>
  );
}

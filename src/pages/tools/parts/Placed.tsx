import type { CSSProperties } from "react";
import type { DrawnTank } from "../../../ui";
import type { ToolContext } from "../context";
import type { ToolId } from "../registry";
import { Reading } from "./Reading";

/** The tools about a part that can be seen in the drawing, from the top down. */
export const BESIDE = ["filter", "heater", "glass", "substrate"] as const satisfies ToolId[];

const PIECE = { filter: /filter|canister/, heater: /heater/ };
/** From the glass to the words, past the ruler. */
const REACH = 62;
/** From the top of a reading to the middle of its first line. */
const LINE = 13;
/** The least from one reading to the next. */
const STEP = 92;

type Point = readonly [x: number, y: number];

/** What the line of a tool points at, for a line that comes in at the height `y`. Null when it cannot be seen there. */
function targetOf(
  id: (typeof BESIDE)[number],
  { design }: ToolContext,
  at: DrawnTank,
  y: number,
): Point | null {
  const { items, substrate } = design.scene;
  if (id === "glass") return [at.right + at.wall / 2, Math.min(y, at.floor)];
  if (id === "substrate")
    return substrate.frontCm > 0
      ? [at.right - 16, at.floor - (substrate.frontCm * at.pxPerCm) / 2]
      : null;
  const piece = items.find((item) => item.kind === "equipment" && PIECE[id].test(item.asset));
  const thing = at.things.find((one) => one.id === piece?.id);
  // On the far side the line would run through all the animals.
  if (!thing || thing.x < design.tank.lengthCm / 2) return null;
  const foot = at.floor - thing.y * at.pxPerCm;
  const top = foot - thing.height * at.pxPerCm;
  return [at.left + thing.x * at.pxPerCm, Math.min(foot - 10, Math.max(top + 10, y))];
}

/** A thin line from the words to the thing they are about. It runs out from the words when the page opens. */
function Lead({ from, to, bend }: { from: Point; to: Point; bend: number }) {
  const [x, y] = [from[0] - to[0], from[1] - to[1]];
  return (
    <svg
      width={x}
      height={1}
      aria-hidden
      className="pointer-events-none absolute overflow-visible opacity-60 transition-[clip-path,opacity] delay-300 duration-700 ease-settle [clip-path:inset(-99rem_0_-99rem_-1rem)] group-focus-within/at:opacity-100 group-hover/at:opacity-100 starting:[clip-path:inset(-99rem_0_-99rem_100%)]"
      style={{ left: to[0], top: to[1] }}
    >
      <path d={`M0 0L${bend - to[0]} ${y}H${x}`} fill="none" className="stroke-ink" />
      <circle r={3} className="fill-ink" />
    </svg>
  );
}

/** Tools beside the drawing of the tank, each at the part it is about, and the weight under it. */
export function Placed({ ctx, at }: { ctx: ToolContext; at: DrawnTank }) {
  const bed = (ctx.design.scene.substrate.frontCm * at.pxPerCm) / 2;
  const left = at.right + at.wall + REACH;
  const first = at.surface + 42;
  const step = Math.max(STEP, (at.floor - bed - LINE - first) / (BESIDE.length - 1));
  const under: CSSProperties = { left: at.left, width: at.right - at.left, top: at.foot + 4 };
  return (
    <ul>
      {BESIDE.map((id, i) => {
        const top = first + step * i;
        const target = targetOf(id, ctx, at, top + LINE);
        return (
          <li key={id} className="group/at contents">
            {target && (
              <Lead from={[left - 12, top + LINE]} to={target} bend={at.right + at.wall + 12} />
            )}
            <div className="absolute w-68" style={{ left, top }}>
              <Reading id={id} ctx={ctx} large />
            </div>
          </li>
        );
      })}
      <li className="absolute flex justify-center text-center" style={under}>
        <Reading id="weight" ctx={ctx} large />
      </li>
    </ul>
  );
}

import clsx from "clsx";
import { Link } from "react-router";
import { tools as copy } from "../../../copy/tools";
import type { ToolContext } from "../context";
import { GLANCE } from "../glance";
import type { ToolId } from "../registry";

interface ReadingProps {
  id: ToolId;
  ctx: ToolContext;
  /** For a place in the drawing of the tank. */
  large?: boolean;
  /** For a list: from tablets up the figures stand beside the names, all along one line. */
  row?: boolean;
}

/** A tool with its answer for this tank already worked out. All of it leads to the tool. */
export function Reading({ id, ctx, large = false, row = false }: ReadingProps) {
  const [value, rest] = GLANCE[id](ctx);
  return (
    <Link
      to={`/tools/${id}`}
      className={clsx(
        "group block w-fit max-w-full rounded-sm outline-offset-8",
        row && "md:grid md:grid-cols-[17.5rem_1fr] md:items-baseline md:gap-x-6",
      )}
    >
      <span className="title block text-lg text-balance">
        <span className="underline decoration-rim underline-offset-4 group-hover:decoration-ink">
          {copy.items[id].name}
        </span>
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className={clsx("title whitespace-nowrap", large ? "text-2xl" : "text-xl")}>
          {value}
        </span>
        <span>{rest}</span>
      </span>
    </Link>
  );
}

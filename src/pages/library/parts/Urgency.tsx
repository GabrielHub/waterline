import clsx from "clsx";
import { CalendarClock, Eye, Siren } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { library } from "../../../copy/library";
import type { Problem } from "../../../data";

const LOOK: Record<Problem["urgency"], { icon: LucideIcon; tone: string }> = {
  "act-today": { icon: Siren, tone: "text-cardinal" },
  "act-this-week": { icon: CalendarClock, tone: "text-amber" },
  watch: { icon: Eye, tone: "text-silt" },
};

/** How quickly to act, in an icon and three words. */
export function Urgency({
  urgency,
  size = "sm",
}: {
  urgency: Problem["urgency"];
  size?: "sm" | "lg";
}) {
  const { icon: Icon, tone } = LOOK[urgency];
  return (
    <span
      className={clsx(
        "inline-flex items-center",
        size === "lg" ? "title gap-3 text-3xl max-md:text-2xl" : "gap-1.5",
      )}
    >
      <Icon
        className={clsx("shrink-0", tone, size === "lg" ? "size-9 max-md:size-7" : "size-4")}
        aria-hidden
      />
      {library.problem.urgency[urgency]}
    </span>
  );
}

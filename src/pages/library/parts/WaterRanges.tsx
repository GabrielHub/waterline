import clsx from "clsx";
import { CircleCheck, TriangleAlert } from "lucide-react";
import type { CSSProperties } from "react";
import { estimatedValues } from "../../../copy/chemistry";
import { library } from "../../../copy/library";
import { waterAsRead } from "../../../domain/readings";
import { useDesign, usePrefs } from "../../../domain/store";
import { isMeasured } from "../../../domain/water";
import { readWater } from "../lib/water";
import type { WaterNeeds } from "../lib/water";

/** What something needs from the water, each on its own scale with the water of the reader's tank marked on it. */
export function WaterRanges({ needs }: { needs: WaterNeeds }) {
  const design = useDesign();
  const prefs = usePrefs();
  const estimated = estimatedValues(
    (["ph", "gh"] as const).filter((key) => !isMeasured(design, key)),
  );
  return (
    <>
      <ul className="space-y-10">
        {readWater(needs, waterAsRead(design), prefs).map((row) => {
          const Icon = row.inside ? CircleCheck : TriangleAlert;
          return (
            <li
              key={row.key}
              className="grid gap-x-10 gap-y-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-center"
            >
              <p>
                <span className="block text-sm text-silt">{row.label}</span>
                <span className="title mt-0.5 block text-xl">{row.range}</span>
                <span className="block text-silt">{row.words}</span>
              </p>
              <div>
                <div className="@container relative h-9" aria-hidden>
                  <span className="absolute inset-x-0 top-1/2 h-3.5 -translate-y-1/2 rounded-full bg-edge" />
                  <span
                    className="absolute top-1/2 h-3.5 min-w-3.5 -translate-y-1/2 rounded-full bg-silt forced-colors:bg-[Highlight]"
                    style={{ left: `${row.from * 100}%`, width: `${(row.to - row.from) * 100}%` }}
                  />
                  <span
                    className={clsx(
                      "wl-reading absolute inset-y-0 left-0 w-1.5 rounded-full ring-3 ring-paper forced-colors:bg-[CanvasText]",
                      row.inside ? "bg-ink" : "bg-cardinal",
                    )}
                    style={{ "--at": row.at * 100 } as CSSProperties}
                  />
                </div>
                <p className="mt-1.5 flex gap-2">
                  <Icon
                    className={clsx(
                      "mt-0.5 size-5 shrink-0",
                      row.inside ? "text-fern" : "text-amber",
                    )}
                    aria-hidden
                  />
                  {row.yours}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      {estimated && (
        <p className="mt-8 max-w-[68ch] text-sm text-silt">
          {estimated} {library.water.confirm}
        </p>
      )}
    </>
  );
}

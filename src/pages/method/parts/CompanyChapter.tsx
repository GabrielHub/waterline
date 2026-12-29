import { useMemo } from "react";
import { common } from "../../../copy/common";
import { method } from "../../../copy/method";
import type { Kb } from "../../../data";
import { usePrefs } from "../../../domain/store";
import { IssueList, SpeciesFigure } from "../../../ui";
import { BAD_MIX, exampleMessages } from "../lib/examples";
import { Chapter, Part } from "./Chapter";

const copy = method.company;

export function CompanyChapter({ kb }: { kb: Kb }) {
  return (
    <Chapter id="company" limits={copy.limits}>
      <Messages kb={kb} />
      <Part title={copy.checksTitle}>
        <dl className="grid gap-x-16 gap-y-8 lg:grid-cols-2">
          {Object.entries(copy.checks).map(([id, { name, body }]) => (
            <div key={id}>
              <dt className="title text-lg">{name}</dt>
              <dd className="mt-1 max-w-[56ch]">{body}</dd>
            </div>
          ))}
        </dl>
      </Part>
    </Chapter>
  );
}

/** One real message of each kind, as Stock shows it, about a large fish and the small ones it would eat. */
function Messages({ kb }: { kb: Kb }) {
  const prefs = usePrefs();
  const messages = useMemo(() => exampleMessages(kb, prefs), [kb, prefs]);
  const [large, small] = BAD_MIX.map(({ speciesId }) => kb.speciesById.get(speciesId));
  if (!large || !small || !messages.length) return null;
  return (
    <Part title={copy.levelsTitle} note={copy.levelsNote}>
      {/* All at one scale. */}
      <div className="@container max-w-[44rem]" aria-hidden>
        <div className="flex items-center gap-[4cqw]">
          <SpeciesFigure species={large} decorative className="w-[60cqw] shrink-0" />
          <div className="flex flex-wrap gap-x-[3cqw] gap-y-[4cqw]">
            {Array.from({ length: BAD_MIX[1].count }, (_, i) => (
              <span
                key={i}
                className={i % 2 ? "translate-y-1/2" : undefined}
                style={{ width: `${(small.sizeCm / large.sizeCm) * 60}cqw` }}
              >
                <SpeciesFigure species={small} decorative className="w-full" />
              </span>
            ))}
          </div>
        </div>
      </div>
      <ul className="mt-10 space-y-12 lg:space-y-14">
        {messages.map((issue) => (
          <li
            key={issue.id}
            className="grid gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]"
          >
            <p>
              <span className="title block text-2xl">{common.issues.severity[issue.severity]}</span>
              <span className="mt-1 block max-w-[40ch] text-silt">
                {copy.levels[issue.severity]}
              </span>
            </p>
            <IssueList issues={[issue]} />
          </li>
        ))}
      </ul>
    </Part>
  );
}

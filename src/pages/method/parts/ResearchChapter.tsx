import { useMemo } from "react";
import { method } from "../../../copy/method";
import type { Kb, ModelParameter } from "../../../data";
import { Disclosure, SourceList } from "../../../ui";
import { evidenceOf, sitesOf } from "../lib/evidence";
import type { Site } from "../lib/evidence";
import { figure, rangeOf, whole } from "../lib/numbers";
import { SECOND_CHECK } from "../lib/secondCheck";
import { Chapter, Part } from "./Chapter";
import { Table } from "./Table";

const copy = method.research;
const TOP_SITES = 12;

export function ResearchChapter({ kb }: { kb: Kb }) {
  const evidence = useMemo(() => evidenceOf(kb), [kb]);
  const { sites, pages } = useMemo(() => sitesOf(kb), [kb]);
  const { columns } = copy;
  return (
    <Chapter id="research" limits={copy.limits}>
      <Table
        caption={copy.recordsTitle}
        note={copy.confidenceNote}
        columns={[columns.kind, columns.records, columns.high, columns.medium, columns.low]}
        rows={evidence.map(({ kind, records, confidence }) => ({
          key: kind,
          cells: [
            copy.kinds[kind],
            whole(records),
            ...(confidence
              ? [confidence.high, confidence.medium, confidence.low].map(whole)
              : [
                  <span key="none" className="text-silt">
                    {copy.noConfidence}
                  </span>,
                  "",
                  "",
                ]),
          ],
        }))}
      />
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
        <Part title={copy.checkTitle}>
          <p className="max-w-[56ch]">
            {copy.check(
              whole(SECOND_CHECK.checked),
              whole(SECOND_CHECK.records),
              whole(SECOND_CHECK.corrections),
            )}
          </p>
        </Part>
        <Part title={copy.estimatesTitle}>
          <p className="max-w-[56ch]">{copy.estimates}</p>
        </Part>
      </div>
      {sites.length > 0 && (
        <Part title={copy.sitesTitle} note={copy.sitesNote(whole(sites.length), whole(pages))}>
          <SiteList sites={sites.slice(0, TOP_SITES)} />
          {sites.length > TOP_SITES && (
            <Disclosure summary={copy.allSites(whole(sites.length))} lazy className="mt-6">
              <SiteList sites={sites} />
            </Disclosure>
          )}
        </Part>
      )}
      {kb.parameters.length > 0 && (
        <Disclosure summary={copy.parametersTitle(whole(kb.parameters.length))} look="heading" lazy>
          <Parameters rows={kb.parameters} />
        </Disclosure>
      )}
    </Chapter>
  );
}

function SiteList({ sites }: { sites: readonly Site[] }) {
  return (
    <ul className="gap-x-16 md:columns-2">
      {sites.map(({ host, records }) => (
        <li
          key={host}
          className="grid break-inside-avoid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-x-4 py-1.5"
        >
          <span className="title text-right text-xl">{whole(records)}</span>
          <a
            href={`https://${host}`}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 py-1 break-words underline decoration-rim underline-offset-4 hover:decoration-ink"
          >
            {host}
            <span className="sr-only"> ({copy.newTab})</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Parameters({ rows }: { rows: readonly ModelParameter[] }) {
  return (
    <ul className="mt-4 space-y-8">
      {rows.map((p) => (
        <li key={p.id} className="grid gap-x-10 gap-y-1 md:grid-cols-[14rem_minmax(0,1fr)]">
          <p className="md:text-right">
            <span className="title text-xl">{figure(p.value)}</span> {p.unit}
            <span className="block text-sm text-silt">{rangeOf(p.low, p.high)}</span>
          </p>
          <div>
            <p className="font-semibold">{p.name}</p>
            <p className="max-w-[60ch] text-silt">{p.usedFor}</p>
            <SourceList sources={p.sources} confidence={p.confidence} />
          </div>
        </li>
      ))}
    </ul>
  );
}

import { library } from "../../../copy/library";
import type { Article, Kb } from "../../../data";
import { readOne, useFilterParams } from "../lib/params";
import { libraryPath } from "../lib/paths";
import { GUIDE_PLATES } from "../lib/plates";
import { useRecords } from "../lib/useRecords";
import { facet } from "../parts/filterParts";
import { IndexFrame } from "../parts/IndexFrame";
import { Plate } from "../parts/Plate";
import { Row, RowGroup } from "../parts/Rows";

const copy = library.guide;

const CATEGORIES = [
  "getting-started",
  "water",
  "fish-care",
  "plants",
  "equipment",
  "aquascaping",
  "maintenance",
  "health",
  "special-tanks",
  "ethics-safety",
  "costs",
] as const satisfies readonly Article["category"][];

export function GuideIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const query = params.get("q")?.trim() ?? "";
  const topic = readOne(params, "topic", CATEGORIES);
  const found = useRecords(kb, "articles", query);
  const items = found.filter((a) => topic === null || a.category === topic);

  return (
    <IndexFrame
      kb={kb}
      kind="articles"
      count={items.length}
      query={query}
      searchPlaceholder={copy.placeholder}
      onChange={change}
      clear={{ q: null, topic: null }}
      parts={[
        facet({
          label: copy.topic,
          words: topic ? copy.categories[topic] : copy.allTopics,
          all: copy.allTopics,
          options: CATEGORIES,
          labels: copy.categories,
          count: (t) => found.filter((a) => t === null || a.category === t).length,
          value: topic,
          onChange: (next) => change({ topic: next }),
        }),
      ]}
    >
      {query ? (
        <RowGroup>
          {items.map((a) => (
            <GuideRow key={a.id} guide={a} />
          ))}
        </RowGroup>
      ) : (
        CATEGORIES.map((c) => {
          const own = items.filter((a) => a.category === c);
          return own.length ? (
            <RowGroup key={c} title={copy.categories[c]} figure={<Plate file={GUIDE_PLATES[c]} />}>
              {own.map((a) => (
                <GuideRow key={a.id} guide={a} />
              ))}
            </RowGroup>
          ) : null;
        })
      )}
    </IndexFrame>
  );
}

const GuideRow = ({ guide: a }: { guide: Article }) => (
  <Row
    to={libraryPath("articles", a.id)}
    title={a.title}
    detail={a.summary}
    meta={<span className="text-silt">{copy.minutes(a.minutes)}</span>}
  />
);

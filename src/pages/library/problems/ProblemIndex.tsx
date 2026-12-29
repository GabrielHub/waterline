import { library } from "../../../copy/library";
import type { Kb, Problem } from "../../../data";
import { sentence } from "../../../domain/names";
import { readOne, useFilterParams } from "../lib/params";
import { libraryPath } from "../lib/paths";
import { PROBLEM_PLATES } from "../lib/plates";
import { useRecords } from "../lib/useRecords";
import { facet } from "../parts/filterParts";
import { IndexFrame } from "../parts/IndexFrame";
import { Plate } from "../parts/Plate";
import { Row, RowGroup } from "../parts/Rows";
import { Urgency } from "../parts/Urgency";

const copy = library.problem;

const CATEGORIES = [
  "water-quality",
  "disease",
  "parasite",
  "behaviour",
  "algae",
  "plant-deficiency",
  "pest",
  "equipment",
] as const satisfies readonly Problem["category"][];
const URGENCIES = [
  "act-today",
  "act-this-week",
  "watch",
] as const satisfies readonly Problem["urgency"][];

export function ProblemIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const query = params.get("q")?.trim() ?? "";
  const category = readOne(params, "category", CATEGORIES);
  const urgency = readOne(params, "urgency", URGENCIES);
  const found = useRecords(kb, "problems", query);
  const fits = (p: Problem, c: Problem["category"] | null, u: Problem["urgency"] | null): boolean =>
    (c === null || p.category === c) && (u === null || p.urgency === u);
  const items = found.filter((p) => fits(p, category, urgency));

  return (
    <IndexFrame
      kb={kb}
      kind="problems"
      count={items.length}
      query={query}
      searchPlaceholder={copy.placeholder}
      onChange={change}
      clear={{ q: null, category: null, urgency: null }}
      parts={[
        facet({
          label: copy.category,
          words: category ? copy.categories[category] : copy.now.allCategories,
          all: copy.allCategories,
          options: CATEGORIES,
          labels: copy.categories,
          count: (c) => found.filter((p) => fits(p, c, urgency)).length,
          value: category,
          onChange: (next) => change({ category: next }),
        }),
        facet({
          label: copy.urgencyFilter,
          words: copy.now.urgency[urgency ?? "any"],
          before: " ",
          all: copy.anyUrgency,
          options: URGENCIES,
          labels: copy.urgency,
          count: (u) => found.filter((p) => fits(p, category, u)).length,
          value: urgency,
          onChange: (next) => change({ urgency: next }),
        }),
      ]}
      table={() => ({
        heads: [copy.table.name, copy.table.signs, copy.urgencyFilter],
        rows: items
          .toSorted((a, b) => URGENCIES.indexOf(a.urgency) - URGENCIES.indexOf(b.urgency))
          .map((p) => [p.name, signsOf(p), copy.urgency[p.urgency]]),
      })}
    >
      {query ? (
        <RowGroup>
          {items.map((p) => (
            <ProblemRow key={p.id} problem={p} />
          ))}
        </RowGroup>
      ) : (
        CATEGORIES.map((c) => {
          const own = items
            .filter((p) => p.category === c)
            .sort((a, b) => URGENCIES.indexOf(a.urgency) - URGENCIES.indexOf(b.urgency));
          return own.length ? (
            <RowGroup
              key={c}
              title={copy.categories[c]}
              figure={<Plate file={PROBLEM_PLATES[c]} />}
            >
              {own.map((p) => (
                <ProblemRow key={p.id} problem={p} />
              ))}
            </RowGroup>
          ) : null;
        })
      )}
    </IndexFrame>
  );
}

const signsOf = (p: Problem): string => sentence(p.signs.slice(0, 3).join(", "));

function ProblemRow({ problem: p }: { problem: Problem }) {
  return (
    <Row
      to={libraryPath("problems", p.id)}
      title={p.name}
      detail={signsOf(p)}
      meta={<Urgency urgency={p.urgency} />}
    />
  );
}

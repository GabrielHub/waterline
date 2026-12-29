import { Link } from "react-router";
import { method } from "../../../copy/method";
import { stockingCopy } from "../../../copy/stocking";
import type { Kb } from "../../../data";
import { waterLitres } from "../../../domain/geometry";
import { FILTER_BONUS, litresEach, PLANT_BONUS, stocking } from "../../../domain/stocking";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import { SpeciesFigure } from "../../../ui";
import { libraryPath } from "../../library/lib/paths";
import { countOf, displayName } from "../../library/lib/text";
import { bandRanges } from "../lib/bands";
import { exampleAnimals } from "../lib/examples";
import { share } from "../lib/numbers";
import { useTankName } from "../lib/tankName";
import { Chapter, Part } from "./Chapter";
import { Table } from "./Table";
import type { TableRow } from "./Table";

const copy = method.stocking;

const link = (id: string, text: string) => (
  <Link
    to={libraryPath("species", id)}
    className="underline decoration-rim underline-offset-4 hover:decoration-ink"
  >
    {text}
  </Link>
);

export function StockingChapter({ kb }: { kb: Kb }) {
  return (
    <Chapter id="stocking" limits={copy.limits}>
      <div>
        <dl className="grid gap-x-16 gap-y-8 lg:grid-cols-2">
          <div>
            <dt className="title text-xl">{copy.waste}</dt>
            <dd className="mt-2 max-w-[56ch]">{copy.wasteBody}</dd>
          </div>
          <div>
            <dt className="title text-xl">{copy.room}</dt>
            <dd className="mt-2 max-w-[56ch]">{copy.roomBody}</dd>
          </div>
        </dl>
        <p className="mt-8 max-w-[64ch]">{copy.sum}</p>
      </div>
      <Comparison kb={kb} />
      <Worked kb={kb} />
      <Part title={copy.bandsTitle}>
        <dl className="space-y-6">
          {bandRanges().map(({ band, from, to }) => (
            <div
              key={band}
              className="grid gap-x-10 gap-y-1 md:grid-cols-[20rem_minmax(0,1fr)] md:items-baseline"
            >
              <dt className="title text-2xl whitespace-nowrap max-md:text-xl">
                {copy.range(from, to)}
              </dt>
              <dd className="max-w-[60ch]">
                <span className="font-semibold">{stockingCopy.bands[band]}.</span>{" "}
                {copy.bands[band]}
              </dd>
            </div>
          ))}
        </dl>
      </Part>
    </Chapter>
  );
}

/** The same animals under this model and under a length rule. */
function Comparison({ kb }: { kb: Kb }) {
  const prefs = usePrefs();
  const animals = exampleAnimals(kb);
  if (!animals.length) return null;
  const rule = prefs.volume === "gal" ? "inch-per-gallon" : "cm-per-litre";
  const [oscar, neon] = [kb.speciesById.get("oscar"), kb.speciesById.get("neon-tetra")];
  const ratio = (by: "bioload" | typeof rule): string =>
    oscar && neon ? String(Math.round(litresEach(oscar, by) / litresEach(neon, by))) : "";
  const longest = Math.max(...animals.map((s) => s.sizeCm));
  return (
    <Part
      title={copy.compareTitle}
      note={oscar && neon && copy.compareNote(ratio("bioload"), ratio(rule))}
    >
      <table className="w-full max-w-[60rem]">
        <caption className="sr-only">{copy.compareTitle}</caption>
        <thead>
          <tr className="text-left align-bottom text-sm text-silt">
            <th scope="col" className="w-[38%] pb-3 font-normal max-md:w-[34%]">
              <span className="sr-only">{copy.compareColumns.animal}</span>
            </th>
            <th scope="col" className="pb-3 text-right font-normal">
              {copy.compareColumns.size}
            </th>
            <th scope="col" className="pb-3 pl-4 text-right font-normal">
              {copy.compareColumns.model}
            </th>
            <th scope="col" className="pb-3 pl-4 text-right font-normal">
              {copy.compareColumns.rule[prefs.volume]}
            </th>
          </tr>
        </thead>
        <tbody>
          {animals.map((s) => (
            <tr key={s.id}>
              <th scope="row" className="py-3 text-left font-normal">
                {/* All at one scale. */}
                <span className="block" style={{ width: `${(s.sizeCm / longest) * 100}%` }}>
                  <SpeciesFigure species={s} decorative className="w-full" />
                </span>
                <span className="mt-1 block">{link(s.id, displayName(s.name))}</span>
              </th>
              <td className="py-3 text-right align-bottom">{fmtLength(s.sizeCm, prefs)}</td>
              <td className="title py-3 pl-4 text-right align-bottom text-xl leading-6 whitespace-nowrap md:text-2xl md:leading-6">
                {share(litresEach(s, "bioload"), prefs)}
              </td>
              <td className="py-3 pl-4 text-right align-bottom whitespace-nowrap">
                {share(litresEach(s, rule), prefs)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Part>
  );
}

/** The whole sum for the reader's own tank. */
function Worked({ kb }: { kb: Kb }) {
  const design = useDesign();
  const prefs = usePrefs();
  const result = stocking(design, kb, prefs);
  const caption = copy.yoursTitle(useTankName());
  if (!result.perSpecies.length)
    return (
      <Part title={caption}>
        <p className="max-w-[56ch]">{copy.emptyTank}</p>
      </Part>
    );

  const waterL = waterLitres(design);
  const filter = FILTER_BONUS[design.equipment.filterStrength];
  const plants = PLANT_BONUS[design.plantLevel];
  const litres = (value: number): string => share(value, prefs);
  const rows: TableRow[] = result.perSpecies.map(({ speciesId, name, count, usedL }) => ({
    key: speciesId,
    cells: [link(speciesId, countOf({ name }, count)), litres(usedL / count), litres(usedL)],
  }));
  rows.push(
    { key: "all", cells: [copy.animals, "", litres(result.usedL)], strong: true },
    { key: "water", cells: [copy.water, "", litres(waterL)] },
  );
  if (filter)
    rows.push({
      key: "filter",
      cells: [copy.filter(Math.round(filter * 100)), "", litres(waterL * filter)],
    });
  if (plants)
    rows.push({
      key: "plants",
      cells: [copy.plants(Math.round(plants * 100)), "", litres(waterL * plants)],
    });
  rows.push(
    { key: "capacity", cells: [copy.capacity, "", litres(result.capacityL)], strong: true },
    {
      key: "level",
      cells: [
        copy.level,
        "",
        `${Math.round(result.percent)}%, ${stockingCopy.bands[result.band].toLowerCase()}`,
      ],
      strong: true,
    },
  );
  return (
    <Table
      caption={caption}
      note={
        result.method === "bioload"
          ? undefined
          : copy.lengthRule(stockingCopy.methods[result.method])
      }
      columns={[copy.compareColumns.animal, copy.each, copy.together]}
      rows={rows}
    />
  );
}

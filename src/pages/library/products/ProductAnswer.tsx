import { library } from "../../../copy/library";
import type { Kb, Product } from "../../../data";
import { heatersFor } from "../../../domain/budget";
import { filterFlow } from "../../../domain/calculators";
import { checkFlow, flowNeed } from "../../../domain/flow";
import { grossLitres } from "../../../domain/geometry";
import { listNames, pluralName } from "../../../domain/names";
import { productFit } from "../../../domain/productFit";
import { useDesign, usePrefs } from "../../../domain/store";
import type { Preferences, TankDesign } from "../../../domain/types";
import { fmtLength, fmtRange, fmtVolume } from "../../../domain/units";
import { markOf } from "../../../ui";
import { fitText } from "../lib/productFit";
import { makerTank, sizeText } from "../lib/products";
import { Answer } from "../parts/Answer";
import { WhichTank } from "../parts/InYourTank";

const { why } = library.products;

interface AnswerProps {
  kb: Kb;
  item: Product;
}

/** Whether it suits the open tank. Nothing is said where the tank makes no difference. */
export function ProductAnswer({ kb, item }: AnswerProps) {
  const design = useDesign();
  const fit = productFit(item, design, kb);
  if (!fit) return null;
  return (
    <Answer
      mark={markOf(fit.level)}
      headline={`${fitText(fit)}.`}
      detail={<ProductDetail kb={kb} item={item} />}
    />
  );
}

/** The figures behind the answer: what the tank needs, and what the box says. */
export function ProductDetail({ kb, item }: AnswerProps) {
  const design = useDesign();
  const prefs = usePrefs();
  const fit = productFit(item, design, kb);
  if (!fit) return null;
  return (
    <>
      {reasons(item, fit.byMaker ?? false, design, kb, prefs).join(" ")}
      <span className="mt-2 block">
        <WhichTank />
      </span>
    </>
  );
}

function reasons(
  p: Product,
  byMaker: boolean,
  design: TankDesign,
  kb: Kb,
  prefs: Preferences,
): string[] {
  const { tank, equipment } = design;
  const litres = grossLitres(tank);
  const maker = p.makerTankL ? [why.maker(makerTank(p.makerTankL, prefs))] : [];
  const holds = why.tank(fmtVolume(litres, prefs));
  if (p.kind === "filter" && p.ratedLph) {
    const { calm } = checkFlow(design, kb);
    const need = filterFlow(litres, flowNeed(design, kb));
    return [
      why.flow(fmtVolume(p.ratedLph, prefs), fmtRange("volume", need, prefs)),
      ...(calm.length ? [why.calm(listNames(calm.map((s) => pluralName(s.name))))] : []),
    ];
  }
  if (p.kind === "heater" && !byMaker) {
    const { count, eachW } = heatersFor(design);
    return [why.heat(count, eachW)];
  }
  if (p.kind === "light")
    return [
      why.light(library.values.light[equipment.lightLevel]),
      why.length(fmtLength(tank.lengthCm, prefs)),
    ];
  if (p.kind === "conditioner") return [why.chloramine];
  if (p.sizeCm)
    return [
      why.piece(
        sizeText(p.sizeCm, prefs),
        sizeText([tank.lengthCm, tank.widthCm, tank.heightCm], prefs),
      ),
    ];
  return byMaker || p.kind === "kit" ? [...maker, holds] : [];
}

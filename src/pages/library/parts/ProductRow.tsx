import type { ReactNode } from "react";
import type { Kb, Product } from "../../../data";
import { useDesign, usePrefs } from "../../../domain/store";
import type { TankDesign } from "../../../domain/types";
import { libraryPath } from "../lib/paths";
import { marksOf } from "../lib/productFit";
import { keyFigures, treatsText } from "../lib/products";
import { moneyRange } from "../lib/text";
import { LevelWords } from "./FitMark";
import { Row } from "./Rows";

/** Whether it suits the tank, or for a medicine whom it may harm. A medicine is never said to suit. */
export function ProductMark({
  product,
  design,
  kb,
}: {
  product: Product;
  design: TankDesign;
  kb: Kb;
}) {
  return marksOf(product, design, kb).map(({ level, text }) => (
    <LevelWords key={text} level={level} words={text} />
  ));
}

interface ProductRowProps {
  kb: Kb;
  product: Product;
  figure?: ReactNode;
  /** Under the name, in place of its key figures. */
  detail?: string;
}

/** One product in a list: its name, the figures that tell it from the next, the price and whether it suits the tank. */
export function ProductRow({ kb, product: p, figure, detail }: ProductRowProps) {
  const design = useDesign();
  const prefs = usePrefs();
  const own = p.kind === "medicine" ? treatsText(p, kb) || p.summary : keyFigures(p, prefs, kb);
  return (
    <Row
      to={libraryPath("products", p.id)}
      title={p.name}
      figure={figure}
      detail={detail ?? own}
      meta={
        <>
          <span className="font-medium">{moneyRange(p.priceUsd)}</span>
          <ProductMark product={p} design={design} kb={kb} />
        </>
      }
    />
  );
}

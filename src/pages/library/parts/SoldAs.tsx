import { library } from "../../../copy/library";
import { FACTS, useKb } from "../../../data";
import type { Product } from "../../../data";
import { listNames } from "../../../domain/names";
import { gentlestFirst } from "../../../domain/productRisks";
import { useDesign } from "../../../domain/store";
import type { TankDesign } from "../../../domain/types";
import { TextLink } from "../../../ui";
import { libraryPath } from "../lib/paths";
import { bestFirst } from "../lib/products";
import { ProductRow } from "./ProductRow";
import { RowGroup } from "./Rows";
import { Chapter } from "./Section";

const copy = library.products;
/** The page does not wait for these. They come in below what it is about, with the notes that the warnings are read from. */
const PRODUCTS = [...FACTS, "products", "products-texts"] as const;
const SHOWN = 6;
const IN_VAIN = 6;

interface SoldAsProps {
  of: Pick<Product, "equipmentId"> | Pick<Product, "materialId">;
}

/** Real products of a type or a material, the one that suits the open tank first. */
export function SoldAs({ of }: SoldAsProps) {
  const kb = useKb(PRODUCTS);
  const design = useDesign();
  const [field, id] = Object.entries(of)[0] as ["equipmentId" | "materialId", string];
  const own = kb?.products.filter((p) => p[field] === id) ?? [];
  if (!kb || !own.length) return null;
  const judged = bestFirst(own, design, kb);
  const { kind } = own[0];
  return (
    <Chapter
      title={copy.soldAs}
      note={judged.some(({ fit }) => fit) ? copy.soldAsNote : copy.soldAsPlain}
    >
      <RowGroup>
        {judged.slice(0, SHOWN).map(({ product }) => (
          <ProductRow key={product.id} kb={kb} product={product} />
        ))}
      </RowGroup>
      <p className="mt-9">
        <TextLink to={`${libraryPath("products")}?kind=${kind}`}>
          {copy.allSold(kb.products.filter((p) => p.kind === kind).length, copy.kinds[kind])}
        </TextLink>
      </p>
    </Chapter>
  );
}

/** Medicines that are sold for a problem, each with whom it may harm in the open tank, and those bought in vain. */
export function MedicinesFor({ problemId }: { problemId: string }) {
  const kb = useKb(PRODUCTS);
  const design: TankDesign = useDesign();
  if (!kb) return null;
  const treats = kb.products.filter((p) => p.treats?.includes(problemId));
  const inVain = kb.products.filter((p) => p.notFor?.includes(problemId));
  if (!treats.length && !inVain.length) return null;
  const say = copy.forProblem;
  return (
    <Chapter title={say.title} note={treats.length ? say.note : undefined}>
      {treats.length > 0 && (
        <RowGroup>
          {gentlestFirst(treats, design, kb).map(({ product: p }) => (
            <ProductRow key={p.id} kb={kb} product={p} detail={p.summary} />
          ))}
        </RowGroup>
      )}
      {inVain.length > 0 && (
        <p className={treats.length ? "mt-9 max-w-[68ch]" : "max-w-[68ch]"}>
          {say.notFor(
            listNames(
              inVain.map((p) => p.name),
              IN_VAIN,
            ),
          )}
        </p>
      )}
    </Chapter>
  );
}

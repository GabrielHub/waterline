import { useMemo } from "react";
import type { ReactNode } from "react";
import { library } from "../../../copy/library";
import type { Kb, Product } from "../../../data";
import { TextLink, useIsPhone } from "../../../ui";
import { sentence } from "../../../domain/names";
import { harmsOf } from "../../../domain/productRisks";
import { useDesign, usePrefs } from "../../../domain/store";
import { fmtLength, fmtVolume } from "../../../domain/units";
import { guidesForProduct, useGuides } from "../lib/guides";
import type { Sold } from "../lib/guides";
import { libraryPath } from "../lib/paths";
import { bestFirst, makerTank, monthOf, sizeText, typeName } from "../lib/products";
import { moneyRange } from "../lib/text";
import { AnswerDetail } from "../parts/Answer";
import { DetailFrame } from "../parts/DetailFrame";
import { Fact, Facts } from "../parts/Facts";
import { DetailFoot } from "../parts/Foot";
import { ProductPicture } from "../parts/ProductPicture";
import { ProductRow } from "../parts/ProductRow";
import { READING } from "../parts/Prose";
import { RowGroup } from "../parts/Rows";
import { Chapter } from "../parts/Section";
import { useProductLook } from "../parts/useProductLook";
import { BeforeUse, Harms, MedicineAnswer, MedicineDetail, Uses } from "./Medicine";
import { ProductAnswer, ProductDetail } from "./ProductAnswer";

const copy = library.products;
const ALTERNATIVES = 6;
/** Each of these does a job of its own, so without a type nothing says which of them are alike. */
const MIXED: ReadonlySet<Product["kind"]> = new Set<Product["kind"]>(["water-additive", "media"]);

export function ProductPage({ kb, item: p }: { kb: Kb; item: Product }) {
  const sold = useMemo(
    (): Sold => ({
      product: p,
      type: kb.equipmentById.get(p.equipmentId ?? ""),
      material: kb.materialsById.get(p.materialId ?? ""),
    }),
    [kb, p],
  );
  const guides = useGuides(guidesForProduct, sold);
  const medicine = p.kind === "medicine";
  const listed = `${libraryPath("products")}?kind=${p.kind}`;
  return (
    <DetailFrame
      kind="products"
      title={p.name}
      subtitle={<p className="text-silt">{copy.kindOne[p.kind]}</p>}
      doubt={p.confidence === "low" ? copy.lowConfidence : null}
      answer={medicine ? <MedicineAnswer kb={kb} item={p} /> : <ProductAnswer kb={kb} item={p} />}
      after={
        <DetailFoot
          guides={guides}
          more={{ to: listed, label: library.animal.more(copy.kinds[p.kind]) }}
          sources={p.sources}
          confidence={p.confidence}
        />
      }
    >
      <About kb={kb} sold={sold}>
        <AnswerDetail>
          {medicine ? <MedicineDetail kb={kb} item={p} /> : <ProductDetail kb={kb} item={p} />}
        </AnswerDetail>
      </About>
      <div className="mt-20 space-y-20 max-md:mt-14 max-md:space-y-14">
        {medicine ? (
          <>
            <Harms kb={kb} item={p} />
            <BeforeUse item={p} />
            <Uses kb={kb} item={p} />
          </>
        ) : (
          <OtherHarms kb={kb} item={p} />
        )}
        <Chapter title={copy.watchOut}>
          <p className={READING}>{p.watchOut}</p>
        </Chapter>
        <Chapter title={copy.goodFor}>
          <p className={READING}>{p.goodFor}</p>
        </Chapter>
        <Details item={p} />
        {!medicine && <Alternatives kb={kb} item={p} listed={listed} />}
      </div>
    </DetailFrame>
  );
}

/** Bottles other than medicines rarely harm anything. The chapter is there for those that can. */
function OtherHarms({ kb, item }: { kb: Kb; item: Product }) {
  const design = useDesign();
  return harmsOf(item, design, kb).length > 0 && <Harms kb={kb} item={item} />;
}

/** What it is in a sentence or two, beside a picture where one honestly stands for it. */
function About({
  kb,
  sold: { product: p, type, material },
  children,
}: {
  kb: Kb;
  sold: Sold;
  children: ReactNode;
}) {
  const look = useProductLook(kb)(p);
  const phone = useIsPhone();
  return (
    <div
      className={
        look
          ? "grid gap-x-16 gap-y-10 pt-24 max-md:pt-18 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
          : "pt-24 max-md:pt-18"
      }
    >
      <div>
        {children}
        <p className="title max-w-[26em] text-2xl font-normal max-md:text-xl">{p.summary}</p>
        {type && (
          <p className="mt-6">
            <TextLink to={libraryPath("equipment", type.id)}>{copy.aboutType(type.name)}</TextLink>
          </p>
        )}
        {material && (
          <p className="mt-6">
            <TextLink to={libraryPath("materials", material.id)}>
              {copy.aboutMaterial(material.name)}
            </TextLink>
          </p>
        )}
      </div>
      {look && (
        <figure className="max-lg:order-first">
          <div className="flex justify-center">
            <ProductPicture look={look} width={phone ? 300 : 440} height={phone ? 240 : 360} />
          </div>
          <figcaption className="mt-4 text-center text-sm text-silt">
            {look.shows === "type" ? copy.typePicture : copy.piecePicture}
          </figcaption>
        </figure>
      )}
    </div>
  );
}

/** Price and figures. What the maker says about tank sizes is called a claim. */
function Details({ item: p }: { item: Product }) {
  const prefs = usePrefs();
  return (
    <Chapter title={copy.facts}>
      <Facts>
        <Fact label={copy.price} note={copy.priceNote(monthOf(p.checked))} large>
          {moneyRange(p.priceUsd)}
        </Fact>
        {p.ratedLph && (
          <Fact label={copy.flow} note={copy.flowNote} large>
            {copy.flowValue(fmtVolume(p.ratedLph, prefs))}
          </Fact>
        )}
        {p.watts && <Fact label={copy.watts}>{copy.wattsValue(p.watts)}</Fact>}
        {p.sizeCm && (
          <Fact label={copy.size} note={copy.sizeNote}>
            {sizeText(p.sizeCm, prefs)}
          </Fact>
        )}
        {p.openingCm && <Fact label={copy.opening}>{fmtLength(p.openingCm, prefs)}</Fact>}
        {p.pack && <Fact label={copy.pack}>{p.pack}</Fact>}
        {p.makerTankL && (
          <Fact label={copy.makerTank} note={copy.makerTankNote}>
            {sentence(makerTank(p.makerTankL, prefs))}
          </Fact>
        )}
        {p.packTreatsL && (
          <Fact label={copy.lasts} note={copy.lastsNote}>
            {fmtVolume(p.packTreatsL, prefs)}
          </Fact>
        )}
        {p.active && p.active.length > 0 && (
          <Fact label={copy.active} wide>
            {sentence(p.active.join(", "))}
          </Fact>
        )}
      </Facts>
    </Chapter>
  );
}

/** Others of the same type, those that suit the tank first. Medicines have none: they are chosen by the problem. */
function Alternatives({ kb, item, listed }: { kb: Kb; item: Product; listed: string }) {
  const design = useDesign();
  const type = typeName(item, kb);
  if (type === null && MIXED.has(item.kind)) return null;
  const others = bestFirst(
    kb.products.filter(
      (p) =>
        p.id !== item.id &&
        p.kind === item.kind &&
        typeName(p, kb) === type &&
        (type !== null || p.materialId === item.materialId),
    ),
    design,
    kb,
  ).slice(0, ALTERNATIVES);
  return (
    others.length > 0 && (
      <Chapter title={copy.alternatives}>
        <RowGroup>
          {others.map(({ product }) => (
            <ProductRow key={product.id} kb={kb} product={product} />
          ))}
        </RowGroup>
        <p className="mt-9">
          <TextLink to={listed}>
            {copy.allSold(
              kb.products.filter((p) => p.kind === item.kind).length,
              copy.kinds[item.kind],
            )}
          </TextLink>
        </p>
      </Chapter>
    )
  );
}

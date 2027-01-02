import { MessageCircleQuestion } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import type { Kb } from "../../../data";
import { sentence } from "../../../domain/names";
import { useDesign } from "../../../domain/store";
import {
  ButtonLink,
  ChoicePhrase,
  DeviceFigure,
  EmptyState,
  PlantFigure,
  SpeciesFigure,
  TextLink,
} from "../../../ui";
import { askUrl } from "../../../ui/asking";
import { effectLine } from "../lib/materials";
import type { Offer } from "../lib/offers";
import { useFilterParams } from "../lib/params";
import { LIBRARY_KINDS, libraryPath } from "../lib/paths";
import { displayName } from "../lib/text";
import { Borrowed } from "../parts/Borrowed";
import { Lying } from "../parts/Lying";
import { ProductPicture } from "../parts/ProductPicture";
import { ProductMark } from "../parts/ProductRow";
import { Urgency } from "../parts/Urgency";
import { useProductLook } from "../parts/useProductLook";
import { fitted, usePieces } from "../parts/useShapes";
import { HouseMark } from "../plants/PlantCell";
import { SHOWN } from "./useHits";
import type { Found, Hit } from "./useHits";

const copy = library.search;
const ALL = "all";

const nameOf = (hit: Hit): string =>
  hit.kind === "species" || hit.kind === "plants" ? displayName(hit.title) : hit.title;

/** What matches a search, whatever kind it is. The best one is as large as an answer. */
export function SearchResults({ kb, query, found }: { kb: Kb; query: string; found: Found }) {
  const [params, change] = useFilterParams();
  const { hits, kind, matching, title, offer } = found;
  const ask = (
    <ButtonLink to={askUrl(query)} icon={MessageCircleQuestion}>
      {copy.ask}
    </ButtonLink>
  );
  if (!hits.length)
    return (
      <EmptyState
        // Light plays right under the surface, so the text there is as bright as it gets.
        title={copy.noneTitle(query)}
        body={copy.noneBody}
        action={ask}
      />
    );

  const offered = kind === null || kind === offer?.kind ? offer : null;
  const shown = matching.slice(0, SHOWN);
  // A list that is what was asked for leads. Otherwise the best single result does.
  const [best, others] = offered ? [null, shown] : [shown[0], shown.slice(1)];
  const from = params.toString();
  return (
    <section aria-label={copy.results(query)}>
      <p role="status" className="sr-only">
        {title}
      </p>
      {/* Floats like the bar of a list, clear of the light under the surface. */}
      <div className="pane -mx-1.5 flex items-center justify-between gap-x-4 rounded-[1.875rem] py-1.5 pr-1.5 pl-6 text-lg max-md:pl-5 max-md:text-base">
        <div className="min-w-0 leading-6">
          {copy.from}{" "}
          <ChoicePhrase
            label={copy.filterLabel}
            options={[
              { value: ALL, label: copy.all, count: hits.length },
              ...LIBRARY_KINDS.map((k) => ({
                value: k,
                label: library.kinds[k],
                count: hits.filter((hit) => hit.kind === k).length,
              })),
            ]}
            value={kind ?? ALL}
            onChange={(next) => change({ in: next === ALL ? null : next })}
          >
            {kind ? copy.kindNow[kind] : copy.allNow}
          </ChoicePhrase>
        </div>
        {ask}
      </div>

      {offered && <Offered offer={offered} />}
      {best && (
        <Link
          to={libraryPath(best.kind, best.id)}
          state={{ from }}
          className="group mt-12 flex items-center gap-x-14 gap-y-6 rounded-sm outline-offset-8 max-md:mt-9 max-md:flex-col max-md:items-start"
        >
          <Picture kb={kb} hit={best} large />
          <span className="block min-w-0">
            <span className="title block max-w-[22em] text-3xl leading-[1.08] text-balance decoration-rim decoration-2 underline-offset-6 group-hover:underline max-md:text-2xl">
              {nameOf(best)}
            </span>
            <span className="mt-3 block max-w-[58ch] text-lg">{detailOf(best)}</span>
            <Whose hit={best} />
            <Warning kb={kb} hit={best} />
          </span>
        </Link>
      )}
      {others.length > 0 && (
        <ul className="mt-16 grid gap-x-16 gap-y-8 max-md:mt-12 lg:grid-cols-2">
          {others.map((hit) => (
            <li key={`${hit.kind}:${hit.id}`}>
              <Link
                to={libraryPath(hit.kind, hit.id)}
                state={{ from }}
                className="group grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-x-6 rounded-sm outline-offset-6 max-md:grid-cols-[5.5rem_minmax(0,1fr)] max-md:gap-x-4"
              >
                <Picture kb={kb} hit={hit} />
                <span className="min-w-0">
                  <span className="title block text-lg leading-6 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
                    {nameOf(hit)}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-silt">{detailOf(hit)}</span>
                  <Whose hit={hit} />
                  <Warning kb={kb} hit={hit} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The list that the search describes, as large as an answer, with the first of it. */
const Offered = ({ offer: { to, text, first, also } }: { offer: Offer }) => (
  <>
    <Link to={to} className="group mt-12 block w-fit rounded-sm outline-offset-8 max-md:mt-9">
      {first.length > 0 && (
        <span className="mb-6 flex h-52 items-end gap-x-10 max-md:h-32 max-md:gap-x-5">
          {first.map((one) => (
            <span key={one.id} className="flex h-full items-end max-md:nth-[n+4]:hidden">
              {"form" in one ? (
                <PlantFigure plant={one} decorative className="max-h-full w-44 max-md:w-26" />
              ) : (
                <SpeciesFigure species={one} decorative className="max-h-full w-44 max-md:w-26" />
              )}
            </span>
          ))}
        </span>
      )}
      <span className="title block text-3xl leading-[1.08] text-balance decoration-rim decoration-2 underline-offset-6 group-hover:underline max-md:text-2xl">
        {text}
      </span>
    </Link>
    {also && (
      <p className="mt-4 text-lg">
        <TextLink to={also.to}>{also.text}</TextLink>
      </p>
    )}
  </>
);

const Whose = ({ hit }: { hit: Hit }) =>
  hit.kind === "species" ? (
    <Borrowed subject={hit.item} variety={hit.variety} />
  ) : (
    hit.kind === "plants" && !hit.item.underwater && <Borrowed subject={hit.item} />
  );

/** What nobody should find out a page later: a plant that drowns, and whom a medicine may harm in the open tank. */
function Warning({ kb, hit }: { kb: Kb; hit: Hit }) {
  const design = useDesign();
  if (hit.kind === "plants" && hit.item.underwater)
    return <HouseMark underwater={hit.item.underwater} />;
  if (hit.kind !== "products" || hit.item.kind !== "medicine") return null;
  return (
    <span className="mt-1.5 block space-y-1">
      <ProductMark product={hit.item} design={design} kb={kb} />
    </span>
  );
}

function detailOf(hit: Hit): ReactNode {
  switch (hit.kind) {
    case "species":
      return hit.variety ? copy.variety(hit.variety) : <i>{hit.subtitle}</i>;
    case "plants":
      return <i>{hit.subtitle}</i>;
    case "materials":
      return effectLine(hit.item);
    case "equipment":
    case "products":
    case "articles":
      return hit.item.summary;
    case "problems":
      return sentence(hit.item.signs.slice(0, 3).join(", "));
    case "glossary":
      return hit.item.definition;
  }
}

/** The thing itself, or for pages that show nothing the word for what they are. */
function Picture({ kb, hit, large = false }: { kb: Kb; hit: Hit; large?: boolean }) {
  const pieceOf = usePieces();
  const lookOf = useProductLook(kb);
  const box = large
    ? "w-[26rem] max-w-full shrink-0 justify-center max-md:w-64 max-md:justify-start"
    : "w-full justify-center";
  if (hit.kind === "species")
    return (
      <span className={`flex items-center ${box}`}>
        <SpeciesFigure
          species={hit.item}
          variety={hit.variety}
          decorative
          className={large ? "max-h-72 w-full max-md:max-h-52" : "max-h-20 w-full"}
        />
      </span>
    );
  // A house plant borrows the drawing of a water plant, and that would be false.
  if (hit.kind === "plants" && !hit.item.underwater)
    return (
      <span className={`flex items-end ${box}`}>
        <PlantFigure
          plant={hit.item}
          decorative
          className={large ? "h-72 max-w-full max-md:h-52" : "h-20 max-w-full"}
        />
      </span>
    );
  const piece = hit.kind === "materials" && pieceOf(hit.item);
  if (piece)
    return (
      <span className={`flex items-end ${box}`}>
        <Lying
          piece={piece}
          size={large ? fitted(piece.aspect, 256, 220) : fitted(piece.aspect, 88, 76)}
        />
      </span>
    );
  if (hit.kind === "equipment")
    return (
      <span className={`flex items-end ${box}`}>
        <DeviceFigure
          id={hit.item.id}
          className={large ? "max-h-72 max-w-full max-md:max-h-52" : "max-h-20 max-w-full"}
        />
      </span>
    );
  const look = hit.kind === "products" && lookOf(hit.item);
  if (look)
    return (
      <span className={`flex items-end ${box}`}>
        <ProductPicture look={look} width={large ? 300 : 104} height={large ? 240 : 80} />
      </span>
    );
  if (large) return null;
  return (
    <span className="flex flex-col items-start gap-1 self-start pt-0.5 text-sm">
      {hit.kind === "problems" ? (
        <Urgency urgency={hit.item.urgency} />
      ) : hit.kind === "products" ? (
        library.products.kindOne[hit.item.kind]
      ) : hit.kind === "plants" ? (
        living.housePlant.kind
      ) : (
        library.kindOne[hit.kind]
      )}
    </span>
  );
}

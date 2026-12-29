import clsx from "clsx";
import { Link, useSearchParams } from "react-router";
import { library } from "../../../copy/library";
import type { Kb, Material } from "../../../data";
import { useCarried, useIsPhone } from "../../../ui";
import type { Piece } from "../lib/materialPictures";
import { EFFECTS, effectLine, hasEffect, MATERIAL_TYPES } from "../lib/materials";
import type { Effect } from "../lib/materials";
import { readOne, useFilterParams } from "../lib/params";
import { libraryPath } from "../lib/paths";
import { useRecords } from "../lib/useRecords";
import { facet } from "../parts/filterParts";
import { IndexFrame } from "../parts/IndexFrame";
import { Lying } from "../parts/Lying";
import { Row, RowGroup } from "../parts/Rows";
import { Handful } from "../parts/Stand";
import { fitted, usePieces } from "../parts/useShapes";

const copy = library.material;

export function MaterialIndex({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const query = params.get("q")?.trim() ?? "";
  const type = readOne(params, "type", MATERIAL_TYPES);
  const effect = readOne(params, "effect", EFFECTS);
  const found = useRecords(kb, "materials", query);

  const fits = (m: Material, t: Material["type"] | null, e: Effect | null): boolean =>
    (t === null || m.type === t) && (e === null || hasEffect(m, e));
  const items = found.filter((m) => fits(m, type, effect));

  return (
    <IndexFrame
      kb={kb}
      kind="materials"
      count={items.length}
      query={query}
      searchPlaceholder={copy.placeholder}
      onChange={change}
      clear={{ q: null, type: null, effect: null }}
      parts={[
        facet({
          label: copy.typeFilter,
          words: type ? copy.types[type] : copy.now.allTypes,
          all: copy.allTypes,
          options: MATERIAL_TYPES,
          labels: copy.types,
          count: (t) => found.filter((m) => fits(m, t, effect)).length,
          value: type,
          onChange: (next) => change({ type: next }),
        }),
        facet({
          label: copy.effectFilter,
          words: copy.now.effects[effect ?? "any"],
          before: " ",
          all: copy.effects.any,
          options: EFFECTS,
          labels: copy.effects,
          count: (e) => found.filter((m) => fits(m, type, e)).length,
          value: effect,
          onChange: (next) => change({ effect: next }),
        }),
      ]}
      table={() => ({
        heads: [library.kinds.materials, copy.does],
        rows: items.map((m) => [m.name, effectLine(m)]),
      })}
    >
      {query ? (
        <RowGroup>
          {items.map((m) => (
            <MaterialRow key={m.id} material={m} figured />
          ))}
        </RowGroup>
      ) : (
        MATERIAL_TYPES.map((t) => {
          const own = items.filter((m) => m.type === t);
          return own.length ? <Kind key={t} title={copy.types[t]} materials={own} /> : null;
        })
      )}
    </IndexFrame>
  );
}

/** One type: what there is a picture of lies side by side, and the rest follows as text. */
function Kind({ title, materials }: { title: string; materials: readonly Material[] }) {
  const pieceOf = usePieces();
  const others = materials.filter((m) => !pieceOf(m));
  return (
    <section className="mt-24 first:mt-0 max-md:mt-16">
      <h2 className="mb-8 text-2xl max-md:mb-6 max-md:text-xl">{title}</h2>
      {others.length < materials.length && (
        <ul className="grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3 md:gap-x-14 md:gap-y-14 xl:grid-cols-4">
          {materials.map((m) => {
            const piece = pieceOf(m);
            return piece && <MaterialCell key={m.id} material={m} piece={piece} />;
          })}
        </ul>
      )}
      {others.length > 0 && (
        <div className={clsx(others.length < materials.length && "mt-14")}>
          <RowGroup>
            {others.map((m) => (
              <MaterialRow key={m.id} material={m} />
            ))}
          </RowGroup>
        </div>
      )}
    </section>
  );
}

/** All heaps are as wide as each other, so that their grains compare. Stones and branches show their size. */
function MaterialCell({ material: m, piece }: { material: Material; piece: Piece }) {
  const [params] = useSearchParams();
  const phone = useIsPhone();
  const picture = useCarried<HTMLSpanElement>(`material ${m.id}`);
  const loose = m.type === "substrate";
  const wide = phone
    ? Math.min(loose ? 160 : 140, Math.max(piece.widthCm * 6, 90))
    : Math.min(260, Math.max(piece.widthCm * (loose ? 11 : 7.5), 130));
  const size = fitted(piece.aspect, wide, phone ? 150 : 240);
  return (
    <li className="row-span-2 grid grid-rows-subgrid">
      <Link
        to={libraryPath("materials", m.id)}
        state={{ from: params.toString() }}
        className="group row-span-2 grid grid-rows-subgrid gap-y-4 rounded-sm outline-offset-8"
      >
        <span className="relative block self-end justify-self-start" style={{ width: size.width }}>
          <span
            ref={picture}
            className={clsx(
              "block transition-transform duration-500 ease-float",
              !loose && "group-hover:-translate-y-1.5",
            )}
          >
            <Lying piece={piece} size={size} />
          </span>
          {!loose && <Handful width={size.width * 0.9} />}
        </span>
        <span className="block">
          <span className="title block text-lg leading-6 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
            {m.name}
          </span>
          <span className="mt-1 block text-sm">{effectLine(m)}</span>
          <span className="mt-1.5 block text-sm text-silt max-md:hidden">{m.bestFor}</span>
        </span>
      </Link>
    </li>
  );
}

/** `figured` shows a picture where there is one, for a list in which both kinds are mixed. */
function MaterialRow({ material: m, figured }: { material: Material; figured?: boolean }) {
  const piece = usePieces()(m);
  return (
    <Row
      to={libraryPath("materials", m.id)}
      title={m.name}
      figure={
        figured && (
          <span className="flex w-34 justify-center max-md:w-22">
            {piece && <Lying piece={piece} size={fitted(piece.aspect, 88, 80)} />}
          </span>
        )
      }
      detail={m.bestFor}
      meta={<span>{effectLine(m)}</span>}
    />
  );
}

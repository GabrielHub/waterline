import { useMemo } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { library } from "../../../copy/library";
import { KB_COUNTS } from "../../../data";
import type { Kb } from "../../../data";
import { usePrefs } from "../../../domain/store";
import { fmtLength } from "../../../domain/units";
import { Band, KbGate, PlantFigure, TextLink, usePlantExtent, useWidth } from "../../../ui";
import { byLetter, letterId } from "../lib/letters";
import { effectLine } from "../lib/materials";
import { libraryPath } from "../lib/paths";
import { firstGuides, plantRow, sampleBoard } from "../lib/picks";
import { scaleToFit } from "../lib/scale";
import { displayName } from "../lib/text";
import { Lying } from "../parts/Lying";
import { usePieces } from "../parts/useShapes";

const copy = library.home;
const GUIDES = ["articles"] as const;
const WORDS = ["glossary"] as const;
/** What most people come for. The list of products has the others. */
const SOLD = [
  "filter",
  "heater",
  "kit",
  "light",
  "medicine",
  "test",
  "conditioner",
  "food",
  "substrate",
  "ornament",
] as const;

/** Px of the tallest plant in the row, and with it the water that has to stand over the bed. */
const TALLEST = 420;
const LABEL = 118;
const GAP = 22;
/** Neighbours grow into one another by half their width, as they do in a planted tank. */
const OWN = 0.5;

/** The plants of the front page with how wide each stands, at one scale for all. */
function usePlants(kb: Kb, room: number) {
  const plants = useMemo(() => plantRow(kb), [kb]);
  const extent = usePlantExtent();
  const tallest = Math.max(...plants.map((p) => p.heightCm[1]));
  const widths = plants.map((p) => extent(p).widthCm * OWN);
  const scale = scaleToFit(widths, {
    width: room,
    gap: GAP,
    label: LABEL,
    min: room < 700 ? 6 : 4,
    max: TALLEST / tallest,
  });
  return { scale, rows: plants.map((plant, i) => ({ plant, room: widths[i] * scale })) };
}

/** Everything that lies on or in the bottom of the tank: plants with their roots in it, stones, wood and sand. */
export function Bed({ kb }: { kb: Kb }) {
  return (
    // Isolated, so that the plants can stand behind the edge of the bed and still in front of the water.
    <Band kind="bed" className="isolate">
      <Rooted kb={kb} />
      <Materials kb={kb} />
      <Quiet kb={kb} />
    </Band>
  );
}

function Rooted({ kb }: { kb: Kb }) {
  const prefs = usePrefs();
  const [box, room] = useWidth<HTMLDivElement>();
  const { scale, rows } = usePlants(kb, room);
  return (
    <div
      ref={box}
      // Reaches up into the water, because whatever scrolls sideways also cuts off at its top.
      className="hide-scrollbar pointer-events-none relative left-[calc(-1*var(--gutter))] -mt-[27rem] w-screen overflow-x-auto px-(--gutter) pt-[27rem] [contain:inline-size]"
    >
      {room > 0 && (
        <ul
          aria-label={copy.plants}
          className="flex w-max justify-between md:min-w-full"
          style={{ gap: GAP }}
        >
          {rows.map(({ plant, room: own }) => {
            const [, tall] = plant.heightCm;
            return (
              <li key={plant.id} className="shrink-0" style={{ width: Math.max(LABEL, own) }}>
                <Link
                  to={libraryPath("plants", plant.id)}
                  className="group pointer-events-auto relative block rounded-lg text-center text-balance outline-offset-6"
                >
                  <span
                    className="absolute bottom-[calc(100%+4.4rem)] left-1/2 z-[-1] block origin-bottom -translate-x-1/2 transition-transform duration-700 ease-float group-hover:-skew-x-4"
                    style={{ width: own / OWN, height: tall * scale }}
                  >
                    <PlantFigure plant={plant} decorative className="size-full" />
                  </span>
                  <span className="title block text-lg leading-6 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
                    {displayName(plant.name)}
                  </span>
                  <span className="mt-0.5 block">{library.scale.tall(fmtLength(tall, prefs))}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Materials({ kb }: { kb: Kb }) {
  const materials = useMemo(() => sampleBoard(kb), [kb]);
  const pieceOf = usePieces();
  const [box, room] = useWidth<HTMLUListElement>();
  const scale = room < 700 ? 6.2 : room < 1100 ? 8 : 10;
  return (
    <section className="mt-24 max-md:mt-16">
      <Heading title={copy.materials} note={copy.materialsNote}>
        <TextLink to={libraryPath("materials")}>{copy.allMaterials(kb.materials.length)}</TextLink>
      </Heading>
      <ul
        ref={box}
        aria-label={copy.materials}
        className="mt-12 flex flex-wrap items-end justify-between gap-x-12 gap-y-8 max-md:mt-8 max-md:grid max-md:grid-cols-2 max-md:gap-x-5 max-md:gap-y-6"
      >
        {room > 0 &&
          materials.map((m) => {
            const piece = pieceOf(m);
            const width = (piece?.widthCm ?? 0) * scale;
            return (
              <li key={m.id} style={{ width: room < 700 ? undefined : Math.max(190, width) }}>
                <Link
                  to={libraryPath("materials", m.id)}
                  className="group block rounded-lg outline-offset-8"
                >
                  <span className="block origin-bottom drop-shadow-[0_10px_9px_rgb(8_4_2/0.55)] transition-transform duration-500 ease-float group-hover:-translate-y-1.5">
                    {piece && (
                      <Lying piece={piece} size={{ width, height: width / piece.aspect }} />
                    )}
                  </span>
                  {/* As high as the longest text, so that everything lies on one level. */}
                  <span className="block min-h-26 pt-4">
                    <span className="title block text-lg leading-6 decoration-rim decoration-1 underline-offset-4 group-hover:underline">
                      {m.name}
                    </span>
                    <span className="mt-1 block text-sm text-balance">{effectLine(m)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
      </ul>
    </section>
  );
}

function Heading({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-3">
      <div className="max-w-[46ch]">
        <h2 className="text-2xl max-md:text-xl">{title}</h2>
        {note && <p className="mt-2">{note}</p>}
      </div>
      <p>{children}</p>
    </div>
  );
}

/** What is read rather than looked at. */
function Quiet({ kb }: { kb: Kb }) {
  const counts = useMemo(() => {
    const all = new Map<Kb["equipment"][number]["category"], number>();
    for (const e of kb.equipment) all.set(e.category, (all.get(e.category) ?? 0) + 1);
    return [...all].sort((a, b) => b[1] - a[1]);
  }, [kb]);
  const word =
    "decoration-rim decoration-1 underline-offset-4 hover:underline flex items-center max-md:min-h-11 pointer-coarse:min-h-11";
  return (
    <div className="mt-28 grid gap-x-16 gap-y-16 max-md:mt-20 md:grid-cols-2 xl:grid-cols-4 xl:gap-x-12">
      <section>
        <h2 className="text-xl">{copy.guides}</h2>
        <p className="mt-2 max-w-[46ch] text-silt">{copy.guidesNote}</p>
        <div className="mt-5">
          <KbGate needs={GUIDES}>
            {(kb) => (
              <ul className="space-y-2.5 max-md:space-y-0">
                {firstGuides(kb).map((guide) => (
                  <li key={guide.id}>
                    <Link
                      to={libraryPath("articles", guide.id)}
                      className={`title text-lg leading-6 max-md:py-2 ${word}`}
                    >
                      {guide.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </KbGate>
        </div>
        <p className="mt-6">
          <TextLink to={libraryPath("articles")}>{copy.allGuides(KB_COUNTS.articles)}</TextLink>
        </p>
      </section>
      <section>
        <h2 className="text-xl">{copy.equipment}</h2>
        <p className="mt-2 max-w-[46ch] text-silt">{copy.equipmentNote}</p>
        <ul className="mt-5 columns-2 gap-x-8">
          {counts.map(([category, n]) => (
            <li key={category} className="break-inside-avoid pb-2 max-md:pb-0">
              <Link
                to={`${libraryPath("equipment")}?category=${category}`}
                className={`${word} leading-6`}
              >
                {/* In one run of text, so that the number follows the last word of a long name. */}
                <span>
                  {library.equipment.categories[category]}
                  {"\u00a0"}
                  <span className="text-sm text-silt">{n}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4">
          <TextLink to={libraryPath("equipment")}>
            {copy.allEquipment(kb.equipment.length)}
          </TextLink>
        </p>
      </section>
      <section>
        <h2 className="text-xl">{copy.products}</h2>
        <p className="mt-2 max-w-[46ch] text-silt">{copy.productsNote}</p>
        <ul className="mt-5 columns-2 gap-x-8">
          {SOLD.map((kind) => (
            <li key={kind} className="break-inside-avoid pb-2 max-md:pb-0">
              <Link to={`${libraryPath("products")}?kind=${kind}`} className={`${word} leading-6`}>
                {library.products.kinds[kind]}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4">
          <TextLink to={libraryPath("products")}>{copy.allProducts(KB_COUNTS.products)}</TextLink>
        </p>
      </section>
      <section>
        <h2 className="text-xl">{copy.glossary}</h2>
        <p className="mt-2 max-w-[46ch] text-silt">{copy.glossaryNote(KB_COUNTS.glossary)}</p>
        <div className="mt-3.5">
          <KbGate needs={WORDS}>
            {(kb) => (
              <ul className="-ml-2.5 flex flex-wrap">
                {[...byLetter(kb.glossary).keys()].map((letter) => (
                  <li key={letter}>
                    <Link
                      to={{ pathname: libraryPath("glossary"), hash: letterId(letter) }}
                      aria-label={copy.letter(letter)}
                      className="title give flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-xl hover:bg-water"
                    >
                      {letter}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </KbGate>
        </div>
        <p className="mt-6">
          <TextLink to="/method">{copy.method}</TextLink>
        </p>
      </section>
    </div>
  );
}

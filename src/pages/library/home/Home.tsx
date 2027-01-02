import { useMemo } from "react";
import { Link } from "react-router";
import { library } from "../../../copy/library";
import { KB_COUNTS, KB_PARTS, useKb } from "../../../data";
import type { Kb } from "../../../data";
import { sentence } from "../../../domain/names";
import { stocking } from "../../../domain/stocking";
import { useApp, useDesign, usePrefs } from "../../../domain/store";
import { waterNow } from "../../../domain/waterNow";
import { KbGate, Page, SearchField, TextLink, Verdict } from "../../../ui";
import { useFits } from "../lib/fitQueue";
import { useFilterParams } from "../lib/params";
import { libraryPath } from "../lib/paths";
import { animalPool, commonProblems, easyAnimals, lineUp } from "../lib/picks";
import { useQueryText } from "../lib/useQueryText";
import { KindNavRoom } from "../parts/KindNav";
import { Urgency } from "../parts/Urgency";
import { useStir } from "../parts/useStir";
import { Bed } from "./Bed";
import { SearchResults } from "./SearchResults";
import { Swim } from "./Swim";
import { useHits } from "./useHits";

const copy = library.home;
const NOTHING = [] as const;
const PROBLEMS = ["problems"] as const;

export function Home({ kb }: { kb: Kb }) {
  const [params, change] = useFilterParams();
  const query = params.get("q")?.trim() ?? "";
  const [text, setText] = useQueryText(query, (q) => change({ q, in: null }));
  // The number in the title counts results of every kind, so it waits for all of them.
  const all = useKb(query ? KB_PARTS : NOTHING);
  const found = useHits(all ?? kb, all ? query : "");
  const title = query && all ? found.title : library.title;
  useStir(title);
  return (
    <Page
      title={title}
      titleLike={query ? library.search.count(100) : undefined}
      steady
      above={<KindNavRoom />}
      beside={
        <>
          <p className="mb-5 max-w-[52ch] text-silt max-lg:hidden">
            {copy.intro(KB_COUNTS.species, KB_COUNTS.plants, KB_COUNTS.articles)}
          </p>
          <SearchField
            size="lg"
            label={library.search.label}
            placeholder={library.search.placeholder}
            value={text}
            onChange={setText}
            className="print:hidden"
          />
        </>
      }
      flush
      className={
        query
          ? // Results float in a bar over the light under the surface. Words that stand for them start below it.
            all
            ? "pt-16 max-md:pt-12"
            : "pt-28 max-md:pt-24"
          : // The end of the water belongs to the plants, which stand in the bed below.
            "pointer-events-none pt-24 pb-0! *:pointer-events-auto max-md:pt-[5.25rem]"
      }
      after={!query && <Bed kb={kb} />}
    >
      {query ? (
        <KbGate needs={KB_PARTS}>
          {(whole) => <SearchResults kb={whole} query={query} found={found} />}
        </KbGate>
      ) : (
        <Water kb={kb} />
      )}
    </Page>
  );
}

function Water({ kb }: { kb: Kb }) {
  return (
    <>
      <Animals kb={kb} />
      <Signs />
      <div className="mt-28 h-[27rem] max-md:mt-20 max-md:h-[23rem]">
        <h2 className="text-2xl max-md:text-xl">{copy.plants}</h2>
        <p className="mt-2 max-w-[40ch]">{copy.plantsNote}</p>
        <p className="mt-3">
          <TextLink to={libraryPath("plants")}>{copy.allPlants(kb.plants.length)}</TextLink>
        </p>
      </div>
    </>
  );
}

function Animals({ kb }: { kb: Kb }) {
  const design = useDesign();
  const own = useApp((s) => s.hasOwnTank);
  const prefs = usePrefs();
  const pool = useMemo(() => animalPool(kb, design), [kb, design]);
  const ids = useMemo(() => pool.map((s) => s.id), [pool]);
  const fits = useFits("species", kb, design, ids);
  const known = fits.checked === ids.length;
  // Shown once, complete: a line-up that rearranges itself while it is read would be worse than a short wait.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const matches = useMemo(() => (known ? lineUp(pool, fits.get, design) : []), [known, pool]);
  const none = known && !matches.length;
  const animals = useMemo(() => (none ? easyAnimals(kb) : matches), [none, matches, kb]);
  const full = useMemo(() => stocking(design, kb).percent >= 100, [design, kb]);
  const water = useMemo(() => waterNow(design, kb, prefs), [design, kb, prefs]);
  /** Nothing should go into this water today, whatever else suits the tank. */
  const harmful = water.state === "unsafe" || water.state === "toxic";
  const title = none
    ? copy.lineUpNone(full)
    : harmful
      ? copy.lineUpLater
      : own
        ? copy.lineUp
        : copy.lineUpSample;
  return (
    <section>
      {harmful && (
        <Verdict verdict="no" size="md" headline={water.headline} className="mb-10">
          <p>
            {water.detail}{" "}
            {water.link && <TextLink to={water.link.to}>{water.link.label}</TextLink>}
          </p>
        </Verdict>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-3">
        <div>
          <h2 className="text-2xl max-md:text-xl">{title}</h2>
          <p className="mt-1.5">
            {none ? (
              <>
                {copy.lineUpNoneNote}{" "}
                {design.livestock.some((l) => l.count > 0) && (
                  <TextLink to="/stock">{copy.lineUpNoneLink}</TextLink>
                )}
              </>
            ) : harmful ? (
              copy.lineUpLaterNote
            ) : (
              copy.lineUpNote
            )}
          </p>
        </div>
        <p>
          <TextLink to={libraryPath("species")}>{copy.allAnimals(kb.species.length)}</TextLink>
        </p>
      </div>
      {/* Holds the place until every animal of the pool is checked. */}
      <div className="mt-6 min-h-[34rem]">
        {animals.length > 0 && <Swim label={title} animals={animals} />}
      </div>
    </section>
  );
}

function Signs() {
  return (
    <section className="mt-24 gap-x-16 max-md:mt-16 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="max-lg:mb-9">
        <div className="lg:sticky lg:top-[calc(var(--bar-top)+2.5rem)]">
          <h2 className="text-3xl leading-[1.08]">{copy.signs}</h2>
          <p className="mt-4 max-w-[34ch]">{copy.signsNote}</p>
          <p className="mt-3">
            <TextLink to={libraryPath("problems")}>{copy.allProblems(KB_COUNTS.problems)}</TextLink>
          </p>
        </div>
      </div>
      <KbGate needs={PROBLEMS}>
        {(kb) => (
          <ul className="space-y-8 max-md:space-y-6">
            {commonProblems(kb).map((p) => (
              <li key={p.id}>
                <Link
                  to={libraryPath("problems", p.id)}
                  className="group block rounded-sm outline-offset-8"
                >
                  <span className="title block text-2xl leading-[1.18] text-balance decoration-rim decoration-1 underline-offset-6 transition-transform duration-500 ease-settle group-hover:translate-x-2 group-hover:underline max-md:text-xl">
                    {sentence(p.signs[0])}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1">
                    {p.name}
                    <Urgency urgency={p.urgency} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </KbGate>
    </section>
  );
}

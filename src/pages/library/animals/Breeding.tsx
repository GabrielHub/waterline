import { library } from "../../../copy/library";
import { living } from "../../../copy/library-living";
import type { Species } from "../../../data";
import { Fact, Facts } from "../parts/Facts";
import { READING } from "../parts/Prose";
import { Chapter } from "../parts/Section";

const copy = library.animal;

/** Ways that say next to nothing, so that a note stands better alone. */
const VAGUE: readonly Species["breedingMethod"][] = ["egg-layer", "varies"];

const methodOf = ({ breedingMethod: method, breedingNote: note }: Species): string | null =>
  method && !(note && VAGUE.includes(method)) ? living.animal.method[method] : null;

/** How it breeds, what sets it off and who eats the young, and how to tell a pair. */
export function Breeding({ species: s }: { species: Species }) {
  const method = methodOf(s);
  return (
    <Chapter title={copy.breeding}>
      {method && <p className="title text-xl text-balance">{method}</p>}
      {s.breedingNote && <p className={`mt-3 first:mt-0 ${READING}`}>{s.breedingNote}</p>}
      <Facts className="mt-8 first:mt-0">
        <Fact label={copy.breedingLevel} wide>
          {library.values.breeding[s.breeding]}
        </Fact>
        <div className="col-span-full min-w-0">
          <dt className="text-sm text-silt">{copy.sexing}</dt>
          <dd className={`mt-1 ${READING}`}>{s.sexing}</dd>
        </div>
      </Facts>
    </Chapter>
  );
}

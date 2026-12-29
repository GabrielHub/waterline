import clsx from "clsx";
import { useMemo } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Material } from "../../../data/schema";
import { DIRT_ID } from "../../../domain/substrate";
import { Combobox, TextLink } from "../../../ui";
import { bedMaterial, materialAsset } from "../design";
import { MARKS } from "../form";
import type { Bed } from "../form";
import { Layer } from "../parts/Ground";
import { Pictures } from "../parts/Options";
import type { StepProps } from "../parts/step";

const copy = setupCopy.substrate;
const NEW: readonly Bed[] = ["soil", "walstad", "sand", "gravel"];
const EXISTING: readonly Bed[] = [...NEW, "coral"];
/** What each kind looks like before the library is there to say which material stands for it. */
const LOOKS_LIKE: Partial<Record<Bed, string>> = {
  soil: "aqua-soil",
  sand: "natural-sand",
  gravel: "river-gravel",
  coral: "white-aragonite",
};

/** What a substrate does, in the order that matters: to the water, to the fish, to the plants. */
function Effects({ material }: { material: Material }) {
  const water =
    material.hardness === "lowers"
      ? copy.water.lowers
      : material.ph === "lowers"
        ? copy.water.lowersPh
        : material.hardness === "raises"
          ? copy.water.raises
          : copy.water.neutral;
  const lasts =
    material.ph !== "neutral" && material.activeMonths
      ? copy.water.months(material.activeMonths)
      : "";
  return (
    <>
      {`${water}${lasts}.`} {copy.fish[material.safeForBottomDwellers]}{" "}
      {material.nutrientRich ? copy.plants.rich : copy.plants.poor}
    </>
  );
}

/** What lies on the bottom: a dune of it, which rises when it is picked. */
function Ground({ bed, on }: { bed: Bed; on: boolean }) {
  const look = LOOKS_LIKE[bed];
  return (
    <span className="relative block h-44 overflow-clip max-xl:h-32 max-sm:h-24" aria-hidden>
      {bed === "bare" ? (
        <span className="absolute inset-x-0 bottom-0 h-2 border border-ink/60 bg-ink/20" />
      ) : (
        <span
          className={clsx(
            "absolute inset-0 origin-bottom transition-transform duration-900 ease-float",
            !on && "translate-y-[26%] group-hover/picture:translate-y-[18%]",
          )}
        >
          {bed === "walstad" ? (
            <>
              <Layer material="natural-sand" top={14} shift={3.8} />
              <Layer material="aqua-soil" top={57} shift={3.8} />
            </>
          ) : look ? (
            <Layer material={look} top={14} shift={(EXISTING.indexOf(bed) + 1) * 1.7} />
          ) : (
            <>
              <Layer material="river-gravel" top={14} shift={2.1} />
              <Layer material="natural-sand" top={38} shift={4.4} />
              <Layer material="aqua-soil" top={62} shift={0.6} />
            </>
          )}
          {/* What comes up from below when the spring goes over its mark. */}
          <span className="absolute inset-x-0 top-full h-8 bg-ink/20" />
        </span>
      )}
    </span>
  );
}

export function Substrate({ form, patch, kb }: StepProps) {
  const existing = form.start === "existing";
  const kinds = existing ? EXISTING : NEW;
  const records = useMemo(
    () => new Map(kb ? kinds.map((bed) => [bed, bedMaterial(bed, kb)]) : []),
    [kb, kinds],
  );
  const named = form.substrateId ? kb?.materialsById.get(form.substrateId) : undefined;
  const value = named ? null : MARKS.substrate(form).bed;
  const option = (bed: Bed, hint: Material | string | undefined) => ({
    value: bed,
    title: copy.options[bed],
    hint: typeof hint === "object" ? <Effects material={hint} /> : hint,
    figure: <Ground bed={bed} on={bed === value} />,
  });
  return (
    <>
      <Pictures
        legend={copy.short}
        rows
        grid={existing ? "sm:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-3"}
        value={value}
        onChange={(bed) => patch({ bed, substrateId: null })}
        options={[
          ...kinds.map((bed) =>
            option(
              bed,
              bed === "walstad"
                ? existing
                  ? copy.walstadExisting
                  : copy.walstad
                : records.get(bed),
            ),
          ),
          ...(existing ? [option("bare", copy.bareHint)] : []),
          option("any", existing ? copy.anyHintExisting : copy.anyHint),
        ]}
      />
      {(value === "walstad" || named?.id === DIRT_ID) && (
        <TextLink to="/library/articles/dirted-tank">{copy.guide}</TextLink>
      )}
      {existing && kb && (
        <div className="max-w-lg">
          <Combobox
            label={copy.find}
            placeholder={copy.findPlaceholder}
            search={(query) =>
              kb
                .search(query, ["materials"], 30)
                .map((hit) => hit.item)
                .filter((m) => m.type === "substrate")
            }
            getKey={(m) => m.id}
            getLabel={(m) => m.name}
            onSelect={(m) => patch({ substrateId: m.id, bed: null })}
          />
          {named ? (
            <div className="mt-5 grid grid-cols-[9rem_minmax(0,1fr)] items-end gap-5">
              <span className="relative block h-28" aria-hidden>
                <Layer material={materialAsset(named)} top={14} shift={1.2} />
              </span>
              <div>
                <p className="title text-lg">{named.name}</p>
                <p className="mt-1 text-sm">
                  {named.id === DIRT_ID ? copy.walstadExisting : <Effects material={named} />}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm">{copy.findHint}</p>
          )}
        </div>
      )}
    </>
  );
}

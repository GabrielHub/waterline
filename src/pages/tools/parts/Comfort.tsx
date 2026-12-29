import clsx from "clsx";
import { CircleCheck, Snowflake, ThermometerSun } from "lucide-react";
import { Link } from "react-router";
import { tools as copy } from "../../../copy/tools";
import type { Species } from "../../../data/schema";
import type { Preferences } from "../../../domain/types";
import { fmtTempStep } from "../../../domain/units";
import { SpeciesFigure } from "../../../ui";
import { libraryPath } from "../../library/lib/paths";

interface ComfortProps {
  title: string;
  species: readonly Species[];
  celsius: number;
  prefs: Preferences;
  range: (range: readonly [number, number]) => string;
}

/** Ends of the scale, C. A range that goes on past them is cut off there. */
const LOW = 10;
const HIGH = 32;
const at = (celsius: number) =>
  `${((Math.min(HIGH, Math.max(LOW, celsius)) - LOW) / (HIGH - LOW)) * 100}%`;

/** Animals beside the water that suits them, all on one scale, with the chosen temperature running through. */
export function Comfort({ title, species, celsius, prefs, range }: ComfortProps) {
  const text = copy.items.temperature;
  if (!species.length) return null;

  const verdict = ([low, high]: readonly [number, number]) => {
    const by = celsius < low ? low - celsius : celsius > high ? celsius - high : 0;
    if (by === 0) return { icon: CircleCheck, tone: "text-fern", words: text.fits };
    const amount = fmtTempStep(by, prefs);
    return celsius < low
      ? { icon: Snowflake, tone: "text-amber", words: text.cold(amount) }
      : { icon: ThermometerSun, tone: "text-amber", words: text.warm(amount) };
  };

  return (
    <section>
      <h2 className="title mb-6 text-xl">{title}</h2>
      <ul className="max-w-[62rem]">
        {species.map((animal) => {
          const { icon: Icon, tone, words } = verdict(animal.tempC);
          return (
            <li
              key={animal.id}
              className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-6 md:grid-cols-[8rem_13rem_minmax(0,1fr)] md:gap-x-8"
            >
              <span className="flex h-20 items-center justify-center max-md:row-span-2">
                <SpeciesFigure
                  species={animal}
                  decorative
                  className="max-h-16 w-auto max-w-full object-contain"
                />
              </span>
              <span className="min-w-0 max-md:pt-3">
                <Link
                  to={libraryPath("species", animal.id)}
                  className="underline decoration-rim underline-offset-4 hover:decoration-ink"
                >
                  {animal.name}
                </Link>
                <span className="flex items-center gap-1.5 text-sm">
                  <Icon className={clsx("size-4 shrink-0", tone)} aria-hidden />
                  {words}
                </span>
                <span className="block text-sm text-silt">{range(animal.tempC)}</span>
              </span>
              <span className="relative h-full min-h-10 max-md:col-start-2" aria-hidden>
                <span
                  className="absolute top-1/2 h-4 -translate-y-1/2 rounded-full bg-rim/60"
                  style={{
                    left: at(animal.tempC[0]),
                    right: `calc(100% - ${at(animal.tempC[1])})`,
                  }}
                />
                <span
                  className="absolute inset-0 transition-transform duration-500 ease-settle"
                  style={{ transform: `translateX(${at(celsius)})` }}
                >
                  <span className="absolute inset-y-0 -left-px w-0.5 bg-ink" />
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

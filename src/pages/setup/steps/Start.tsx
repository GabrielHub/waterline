import clsx from "clsx";
import { useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { setupCopy } from "../../../copy/setup";
import type { Kb } from "../../../data";
import { defaultDesign } from "../../../domain/defaults";
import type { TankDesign } from "../../../domain/types";
import { Cutaway, disturb, TankSketch, useIsPhone, useMedia } from "../../../ui";
import { useSinking } from "../../../ui/surface/leaving";
import { questionsIn } from "../form";
import type { SetupForm } from "../form";

const copy = setupCopy.start;

interface StartProps {
  form: SetupForm;
  kb: Kb | null;
  onChoose: (start: NonNullable<SetupForm["start"]>) => void;
}

/** The same tank before anybody has put anything in it. */
function emptied(design: TankDesign): TankDesign {
  return {
    ...design,
    livestock: [],
    plants: [],
    scene: {
      ...design.scene,
      items: [],
      substrate: { ...design.scene.substrate, frontCm: 0, backCm: 0, sculpt: [] },
    },
  };
}

/**
 * The first question. Its two answers are two tanks in the water: an empty one, and one with life in it. It decides
 * all the others, so picking an answer moves on at once.
 */
export function Start({ form, kb, onChoose }: StartProps) {
  const shelf = useRef<HTMLUListElement>(null);
  useSinking(shelf);
  const small = useIsPhone();
  const low = useMedia("(height < 850px)");
  const tanks = useMemo(() => {
    const full = defaultDesign();
    return { new: emptied(full), existing: full };
  }, []);
  const options: readonly { value: "new" | "existing"; title: string; hint: string }[] = [
    { value: "new", title: copy.planning, hint: copy.planningHint(questionsIn("new")) },
    {
      value: "existing",
      title: copy.existing,
      hint: copy.existingHint(questionsIn("existing")),
    },
  ];
  const picture = (value: "new" | "existing"): ReactNode =>
    small ? (
      <TankSketch design={tanks[value]} className="block w-full" />
    ) : (
      <Cutaway design={tanks[value]} kb={kb} afloat emptyNote={false} maxHeight={low ? 224 : 292} />
    );
  return (
    <ul ref={shelf} className="grid gap-x-12 gap-y-7 max-md:pt-20 md:grid-cols-2 xl:gap-x-16">
      {options.map(({ value, title, hint }) => (
        <li
          key={value}
          className="group relative max-md:grid max-md:grid-cols-[min(7.5rem,34%)_minmax(0,1fr)] max-md:items-center max-md:gap-x-4"
        >
          {/* A picture of the answer. What it says is on the button, which covers it. */}
          <div
            inert
            className="origin-bottom transition-[scale] duration-420 ease-press group-active:scale-[0.965] group-active:duration-60"
          >
            {picture(value)}
          </div>
          <div className="md:mt-1">
            <button
              type="button"
              aria-current={form.start === value || undefined}
              aria-describedby={`start-${value}`}
              onClick={(event) => {
                const box = event.currentTarget.closest("li")?.getBoundingClientRect();
                if (box) disturb(box.left + box.width / 2, 190, 60);
                onChoose(value);
              }}
              className={clsx(
                "title text-left text-xl text-balance tracking-[-0.025em] outline-none md:text-2xl",
                "after:absolute after:-inset-x-3 after:-bottom-3 after:rounded-lg after:max-md:-top-3 after:md:top-2",
                "focus-visible:after:outline-2 focus-visible:after:outline-ink",
              )}
            >
              {/* The whole answer is the target, so the lines need no room for a finger. */}
              <span className="wl-phrase group-hover:decoration-current pointer-coarse:py-0! pointer-coarse:leading-tight!">
                {title}
              </span>
            </button>
            <p id={`start-${value}`} className="mt-1 max-w-[44ch] max-md:text-sm">
              {hint}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

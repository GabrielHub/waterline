import { Fish, Plus, X } from "lucide-react";
import clsx from "clsx";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { tank as copy } from "../../copy/tank";
import { useKb } from "../../data";
import type { Kb } from "../../data";
import type { Species } from "../../data/schema";
import { answerFor, firstCount } from "../../domain/answer";
import { countName, pluralName, sentence } from "../../domain/names";
import { useApp, useDesign, usePrefs } from "../../domain/store";
import {
  ANSWER,
  Button,
  IconButton,
  SpeciesFigure,
  Stepper,
  TextLink,
  TONE_TEXT,
  Unbroken,
  withUndo,
} from "../../ui";
import { hungerWord } from "./animals";
import { Panel } from "./Panel";
import { follow, useTank } from "./store";

const words = copy.animal;
/** The longest label a button has room for. The card names the species, so a long name can be left out. */
const BUTTON_WORDS = 6;
const NARROW_PX = 480;
const buttonLabel = (named: string, short: string): string =>
  named.split(" ").length > BUTTON_WORDS || window.innerWidth < NARROW_PX ? short : named;
const close = () => useTank.setState({ picked: null });

/** The part of the card that scrolls when there is no room for all of it. */
const Body = ({ children, foot = false }: { children: ReactNode; foot?: boolean }) => (
  <div
    className={clsx(
      "min-h-0 overflow-y-auto overscroll-contain px-6 pt-17 max-md:px-5 low:pt-12",
      foot ? "mask-b-from-[calc(100%-1.25rem)] pb-5" : "pb-6 max-md:pb-5",
    )}
  >
    {children}
  </div>
);

interface AddMoreProps {
  species: Species;
  kb: Kb;
  have: number;
  children: ReactNode;
}

/** Whether some more would be welcome. The button for it stays in view under what scrolls. */
function AddMore({ species, kb, have, children }: AddMoreProps) {
  const design = useDesign();
  const prefs = usePrefs();
  const [count, setCount] = useState(() => Math.max(1, firstCount(species, design)));
  const answer = useMemo(
    () => answerFor(design, kb, species, count, prefs),
    [design, kb, species, count, prefs],
  );
  const animals = countName(species, answer.add);
  const { icon: Icon, tone, label } = ANSWER[answer.kind];
  const problems = answer.issues.filter(({ severity }) => severity !== "note").length;
  // The tank is a plan as well, so nothing is refused. Against the advice it takes the quieter button.
  const against = answer.kind !== "yes" && problems > 0;

  const add = () => {
    withUndo(() => useApp.getState().setCount(species.id, have + answer.add), {
      text: words.added(animals),
      tone: "fern",
    });
    close();
  };

  return (
    <>
      <Body foot>
        {children}
        <div className="mt-6 flex gap-3">
          <Icon
            className={clsx("mt-0.5 size-5.5 shrink-0", TONE_TEXT[tone])}
            strokeWidth={2.25}
            role="img"
            aria-label={label}
          />
          <div className="min-w-0 flex-1">
            <p className="title text-lg text-balance">{answer.headline}</p>
            <div className="mt-2 space-y-2 text-sm">
              {answer.reason && <p>{answer.reason}</p>}
              {answer.forNow && <p>{answer.forNow}</p>}
              <p className="text-silt">
                {words.stocked(`${Math.round(answer.before)}%`, `${Math.round(answer.after)}%`)}
              </p>
              {problems > 1 && <TextLink to="/stock">{words.seeAll(problems - 1)}</TextLink>}
            </div>
          </div>
        </div>
      </Body>
      <div className="flex shrink-0 gap-2 px-6 pt-1 pb-6 max-md:px-5 max-md:pb-5 low:pb-3">
        <Stepper
          what={words.moreLabel(pluralName(species.name))}
          value={count}
          onChange={setCount}
          min={1}
          max={50}
        />
        <Button variant={against ? "secondary" : "primary"} className="flex-1" onClick={add}>
          {against
            ? buttonLabel(words.addAnyway(animals), words.addCountAnyway(answer.add))
            : buttonLabel(words.add(animals), words.addCount(answer.add))}
        </Button>
      </div>
    </>
  );
}

function Card({ species, kb }: { species: Species; kb: Kb }) {
  const design = useDesign();
  const info = useTank((s) => s.picked);
  const [adding, setAdding] = useState(false);
  const have = design.livestock.find((row) => row.speciesId === species.id)?.count ?? 0;
  if (!info) return null;
  const about = (
    <>
      <h2 className="text-xl">
        <Unbroken>{species.name}</Unbroken>
      </h2>
      <p className="text-sm text-silt italic">{species.scientific}</p>
      <p className="mt-3">{words.state(sentence(info.mood), hungerWord(info.hunger))}</p>
      <p className="text-silt">{words.count(have)}</p>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          icon={Fish}
          onClick={() => follow({ speciesId: species.id, instance: info.instance })}
        >
          {words.follow}
        </Button>
        {!adding && (
          <Button icon={Plus} onClick={() => setAdding(true)}>
            {words.addMore}
          </Button>
        )}
        <TextLink to={`/library/species/${species.id}`} className="px-2 text-sm max-md:py-3">
          {words.library}
        </TextLink>
      </div>
    </>
  );
  return (
    <div className="absolute z-20 flex origin-bottom-right flex-col transition-[opacity,scale] duration-400 ease-press starting:scale-85 starting:opacity-0 max-md:origin-bottom max-md:inset-x-2.5 max-md:bottom-[calc(var(--bar-bottom)+5.125rem)] max-md:max-h-[min(calc(100dvh-var(--bar-top)-var(--bar-bottom)-6.5rem),36rem)] md:right-4 md:bottom-22 md:max-h-[calc(100dvh-var(--bar-top)-7rem)] md:w-100 low:bottom-[calc(var(--bar-bottom)+0.5rem)]! low:max-h-[calc(100dvh-var(--bar-bottom)-4rem)]!">
      {/* The animal swims half over the pane and half in the tank. */}
      <SpeciesFigure
        species={species}
        decorative
        className="pointer-events-none relative z-10 -mb-14 -ml-3 h-32! w-72 shrink-0 object-contain drop-shadow-[0_6px_10px_rgb(4_30_27/0.35)] max-md:-ml-1 max-md:h-28! max-md:w-60 low:-mb-11 low:h-20! low:w-44"
      />
      <Panel
        role="dialog"
        aria-label={species.name}
        className="relative flex min-h-0 flex-col rounded-lg!"
      >
        <IconButton
          icon={X}
          label={words.close}
          tooltip={false}
          className="absolute! top-2 right-2 z-10"
          onClick={close}
        />
        {adding ? (
          <AddMore species={species} kb={kb} have={have}>
            {about}
          </AddMore>
        ) : (
          <Body>{about}</Body>
        )}
      </Panel>
    </div>
  );
}

/** Who was tapped, how it is doing, and whether it could have company. */
export function FishCard() {
  const kb = useKb();
  const speciesId = useTank((s) => s.picked?.speciesId);
  const species = speciesId ? kb?.speciesById.get(speciesId) : undefined;
  return species && kb ? <Card key={species.id} species={species} kb={kb} /> : null;
}

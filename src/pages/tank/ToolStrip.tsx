import clsx from "clsx";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { ComponentProps, KeyboardEvent, ReactNode } from "react";
import { tank as copy } from "../../copy/tank";
import { useKb } from "../../data";
import { listNames, lowerName, sentence } from "../../domain/names";
import { useDesign } from "../../domain/store";
import { Button, ButtonLink, ChoicePhrase, IconButton, SpeciesFigure, useMedia } from "../../ui";
import { hungerWord } from "./animals";
import { takersOf } from "./feeding";
import { useSmall } from "./framing";
import { Panel } from "./Panel";
import { FoodPicture, InkPicture, Samples } from "./Samples";
import { follow, setCamera, useTank, useTankPrefs } from "./store";
import type { Food, InkColour } from "./store";

/** Enter means nothing to a choice of food or ink, so it goes on to the picture, which drops what was chosen. */
function enterPicture(event: KeyboardEvent): void {
  if (event.key === "Enter")
    document.querySelector<HTMLElement>("canvas[role=application]")?.focus({ preventScroll: true });
}

/** Stands over the button that brought it and grows out of it. */
function Strip({
  side = "left",
  className,
  ...rest
}: ComponentProps<"div"> & { side?: "left" | "right" }) {
  return (
    <Panel
      className={clsx(
        "min-w-0 rounded-lg! transition-[opacity,scale] duration-400 ease-press starting:scale-85 starting:opacity-0 max-md:origin-bottom",
        side === "left" ? "md:origin-bottom-left" : "md:ml-auto md:origin-bottom-right",
        className,
      )}
      {...rest}
    />
  );
}

/** On a small screen: one row, one short line, and the way back to the question box. The water stays free. */
function SmallStrip({ line, children }: { line: string; children?: ReactNode }) {
  return (
    <Strip onKeyDown={enterPicture} className="flex min-h-15 items-center gap-1 py-1 pr-1.5 pl-2">
      <div className="min-w-0 flex-1 md:low:flex md:low:items-center md:low:gap-3">
        {children && <div className="md:low:w-68 md:low:shrink-0">{children}</div>}
        <p className="px-2 py-1 text-[0.8125rem] leading-tight max-md:text-center">{line}</p>
      </div>
      <IconButton
        icon={X}
        label={copy.dock.done}
        tooltip={false}
        onClick={() => useTank.setState({ tool: "none" })}
      />
    </Strip>
  );
}

/** Whether the tool has been used on the picture since it was taken in the hand. Then nobody has to be told how. */
function useUsed(): boolean {
  const [used, setUsed] = useState(false);
  useEffect(() => {
    const note = ({ target }: Event) => target instanceof HTMLCanvasElement && setUsed(true);
    document.addEventListener("pointerup", note);
    return () => document.removeEventListener("pointerup", note);
  }, []);
  return used;
}

const FOODS = (Object.keys(copy.feed.foods) as Food[]).map((value) => ({
  value,
  label: copy.feed.foods[value],
  picture: <FoodPicture food={value} />,
}));

function FeedStrip() {
  const design = useDesign();
  const kb = useKb();
  const food = useTankPrefs((s) => s.food);
  const takers = kb && takersOf(food, design, kb);
  const touch = useMedia("(pointer: coarse)");
  const small = useSmall();
  const used = useUsed();
  const [asked, setAsked] = useState(false);
  const eaten =
    takers &&
    (takers.names.length > 0
      ? copy.feed.takers[takers.by](listNames(takers.names))
      : copy.feed.noTakers[takers.by]);
  const samples = (
    <Samples
      label={copy.feed.label}
      options={FOODS}
      value={food}
      onChange={(next) => useTankPrefs.setState({ food: next })}
      onAgain={() => setAsked(!asked)}
    />
  );
  if (small)
    return (
      <SmallStrip
        line={
          asked
            ? [copy.feed.about[food], eaten].filter(Boolean).join(" ")
            : used
              ? copy.feed.about[food]
              : copy.feed.hint
        }
      >
        {samples}
      </SmallStrip>
    );
  return (
    <Strip onKeyDown={enterPicture} className="w-104 px-3 pt-2 pb-4">
      {samples}
      <div className="mt-3 px-2.5 text-sm">
        <p className="font-semibold">{touch ? copy.feed.hint : copy.feed.hintKeys}</p>
        <p className="mt-0.5 text-silt">
          {copy.feed.about[food]} {eaten}
        </p>
      </div>
    </Strip>
  );
}

const COLOURS = (Object.keys(copy.ink.colours) as InkColour[]).map((value) => ({
  value,
  label: copy.ink.colours[value],
  picture: <InkPicture colour={value} />,
}));

function InkStrip() {
  const ink = useTankPrefs((s) => s.ink);
  const touch = useMedia("(pointer: coarse)");
  const small = useSmall();
  const used = useUsed();
  const samples = (
    <Samples
      label={copy.ink.label}
      options={COLOURS}
      value={ink}
      onChange={(next) => useTankPrefs.setState({ ink: next })}
    />
  );
  if (small)
    return <SmallStrip line={used ? copy.ink.after : copy.ink.short}>{samples}</SmallStrip>;
  return (
    <Strip onKeyDown={enterPicture} className="w-92 px-3 pt-2 pb-4">
      {samples}
      <p className="mt-3 px-2.5 text-sm">{touch ? copy.ink.hint : copy.ink.hintKeys}</p>
    </Strip>
  );
}

/** Options and one line of help for the tool in hand. */
export function ToolStrip() {
  const tool = useTank((s) => s.tool);
  const small = useSmall();
  switch (tool) {
    case "feed":
      return <FeedStrip />;
    case "ink":
      return <InkStrip />;
    case "touch":
      return small ? (
        <SmallStrip line={copy.touch.short} />
      ) : (
        <Strip className="max-w-96 px-5.5 py-4">
          <p className="text-sm">{copy.touch.hint}</p>
        </Strip>
      );
    case "none":
      return null;
  }
}

/** The simulator swims while a key is down, so a held button stands in for the key. */
function SwimButton({
  icon: Icon,
  label,
  code,
}: {
  icon: LucideIcon;
  label: string;
  code: string;
}) {
  const send = (type: "keydown" | "keyup") =>
    window.dispatchEvent(new KeyboardEvent(type, { code }));
  const stop = () => send("keyup");
  return (
    <button
      type="button"
      aria-label={label}
      // Keeps the focus, and with it the text a long press would select, where they are.
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        send("keydown");
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      className="pinch drop flex size-13 touch-none items-center justify-center rounded-full select-none"
    >
      <Icon className="size-5" strokeWidth={2} aria-hidden />
    </button>
  );
}

function DiveStrip() {
  const touch = useMedia("(pointer: coarse)");
  const small = useSmall();
  if (small && touch)
    return (
      <Strip side="right" className="flex items-center justify-between gap-1 p-1.5">
        <SwimButton icon={ArrowUp} label={copy.dive.forward} code="KeyW" />
        <SwimButton icon={ArrowDown} label={copy.dive.back} code="KeyS" />
        <Button size="sm" onClick={() => setCamera("orbit")}>
          {copy.dive.leave}
        </Button>
        <SwimButton icon={ChevronUp} label={copy.dive.up} code="KeyE" />
        <SwimButton icon={ChevronDown} label={copy.dive.down} code="KeyQ" />
      </Strip>
    );
  return (
    <Strip side="right" className="px-5.5 py-4 md:max-w-112">
      <div className="flex items-center gap-5">
        <p className="text-sm">{touch ? copy.dive.hintTouch : copy.dive.hintKeys}</p>
        <Button size="sm" onClick={() => setCamera("orbit")}>
          {copy.dive.leave}
        </Button>
      </div>
      {touch && (
        <div className="mt-3 flex gap-2">
          <SwimButton icon={ArrowUp} label={copy.dive.forward} code="KeyW" />
          <SwimButton icon={ArrowDown} label={copy.dive.back} code="KeyS" />
          <span className="flex-1" />
          <SwimButton icon={ChevronUp} label={copy.dive.up} code="KeyE" />
          <SwimButton icon={ChevronDown} label={copy.dive.down} code="KeyQ" />
        </div>
      )}
    </Strip>
  );
}

function FollowStrip() {
  const design = useDesign();
  const kb = useKb();
  const small = useSmall();
  const followed = useTank((s) => s.followed);
  const info = useTank((s) => s.hovered);
  const options = design.livestock.flatMap((row) => {
    const species = row.count > 0 ? kb?.speciesById.get(row.speciesId) : undefined;
    return species ? [{ value: species.id, label: species.name }] : [];
  });
  if (options.length === 0)
    return (
      <Strip side="right" className="flex items-center gap-5 py-3 pr-3 pl-5.5">
        <p className="text-sm">{copy.follow.empty}</p>
        <ButtonLink to="/stock" size="sm">
          {copy.follow.addAnimals}
        </ButtonLink>
      </Strip>
    );
  const species = kb?.speciesById.get(followed ?? options[0].value);
  return (
    <Strip
      side="right"
      className="flex items-center gap-4 py-4 pr-4 pl-5 max-md:py-1.5 max-md:pr-1.5 md:max-w-120 low:py-1.5 low:pr-1.5"
    >
      {species && (
        <>
          <SpeciesFigure
            key={species.id}
            species={species}
            decorative
            className="max-h-14 w-24 shrink-0 object-contain max-md:max-h-11 max-md:w-16 low:max-h-11 low:w-16"
          />
          <div className="min-w-0 flex-1">
            <div className="title text-lg">
              <ChoicePhrase
                label={copy.follow.change(species.name)}
                value={species.id}
                options={options}
                onChange={(speciesId) => follow({ speciesId })}
              >
                {species.name}
              </ChoicePhrase>
            </div>
            <p className="text-sm text-silt">
              {info?.speciesId === species.id
                ? copy.animal.state(sentence(info.mood), hungerWord(info.hunger))
                : copy.follow.looking(lowerName(species.name))}
            </p>
          </div>
        </>
      )}
      {small ? (
        <IconButton
          icon={X}
          label={copy.follow.stop}
          tooltip={false}
          onClick={() => setCamera("orbit")}
        />
      ) : (
        <Button size="sm" onClick={() => setCamera("orbit")}>
          {copy.follow.stop}
        </Button>
      )}
    </Strip>
  );
}

/** Help for the camera in use, over the camera buttons. The card of an animal takes its place. */
export function CameraStrip() {
  const camera = useTank((s) => s.camera);
  const card = useTank((s) => s.picked !== null);
  if (card) return null;
  if (camera === "dive") return <DiveStrip />;
  return camera === "follow" ? <FollowStrip /> : null;
}

import clsx from "clsx";
import {
  Camera,
  Clapperboard,
  Droplet,
  Ellipsis,
  EyeOff,
  Fish,
  Hand,
  Keyboard,
  Orbit,
  Sprout,
  Utensils,
  Waves,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useNavigate } from "react-router";
import { tank as copy } from "../../copy/tank";
import { wholeKb } from "../../data";
import { useDesign } from "../../domain/store";
import type { CameraMode } from "../../sim/api";
import {
  AskBox,
  askUrl,
  Marker,
  MenuItem,
  Popover,
  Switch,
  useIsPhone,
  useMedia,
  useUi,
} from "../../ui";
import { hideAll, takePhoto } from "./actions";
import { ConditionsNote } from "./ConditionsNote";
import { useSmall, useTiny } from "./framing";
import { Notice } from "./Notice";
import { ToolButton, ToolRow } from "./Panel";
import { chooseTool, openDecorate, setCamera, setLamp, useTank, useTankPrefs } from "./store";
import type { HandTool } from "./store";
import { RaiseMessages } from "./RaiseMessages";
import { CameraStrip, ToolStrip } from "./ToolStrip";

const TOOLS: readonly [Exclude<HandTool, "none">, LucideIcon, string][] = [
  ["feed", Utensils, "F"],
  ["touch", Hand, "T"],
  ["ink", Droplet, "I"],
];
const CAMERAS: readonly [CameraMode, LucideIcon, string][] = [
  ["orbit", Orbit, "1"],
  ["dive", Waves, "2"],
  ["follow", Fish, "3"],
  ["drift", Clapperboard, "4"],
];

function ToolButtons({ words }: { words: boolean }) {
  const tool = useTank((s) => s.tool);
  return (
    <>
      {TOOLS.map(([id, icon, shortcut]) => (
        <ToolButton
          key={id}
          icon={icon}
          label={copy.dock[id]}
          words={words}
          shortcut={shortcut}
          chosen={tool === id}
          onClick={() => chooseTool(id)}
        />
      ))}
      <ToolButton
        icon={Sprout}
        label={copy.dock.decorate}
        words={words}
        shortcut="D"
        onClick={() => openDecorate()}
      />
    </>
  );
}

function CameraButtons({ words }: { words: boolean }) {
  const camera = useTank((s) => s.camera);
  return CAMERAS.map(([mode, icon, shortcut]) => (
    <ToolButton
      key={mode}
      icon={icon}
      label={copy.dock.camera[mode]}
      words={words}
      shortcut={shortcut}
      hint={copy.dock.cameraHint[mode]}
      chosen={camera === mode}
      onClick={() => setCamera(mode)}
    />
  ));
}

/** Small windows have no room for four cameras, so they open from one button and explain themselves. */
function CameraMenu({ words }: { words: boolean }) {
  const camera = useTank((s) => s.camera);
  const Icon = CAMERAS.find(([mode]) => mode === camera)?.[1] ?? Orbit;
  return (
    <Popover
      label={copy.dock.views}
      placement="top-end"
      className="w-88 -translate-y-2.5 p-1.5"
      trigger={(props) => (
        <ToolButton icon={Icon} label={copy.dock.views} words={words} {...props} />
      )}
    >
      {(close) => (
        <ul className="relative">
          <Marker shape="behind" />
          {CAMERAS.map(([mode, ItemIcon]) => (
            <li key={mode} data-here={camera === mode ? "" : undefined} className="relative">
              <button
                type="button"
                aria-pressed={camera === mode}
                onClick={() => {
                  setCamera(mode);
                  close();
                }}
                className={clsx(
                  "give flex w-full items-center gap-3.5 rounded-lg px-4 py-2 text-left transition-colors duration-200",
                  camera === mode && "text-paper",
                )}
              >
                <ItemIcon className="size-5 shrink-0" strokeWidth={2} aria-hidden />
                <span>
                  <span className="block font-semibold">{copy.dock.camera[mode]}</span>
                  <span className={clsx("block text-sm", camera !== mode && "text-silt")}>
                    {copy.dock.cameraHint[mode]}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}

/** The tools and the views as rows, where there is no room for their buttons. */
function Folded({ run }: { run: (act: () => void) => () => void }) {
  const tool = useTank((s) => s.tool);
  const camera = useTank((s) => s.camera);
  return (
    <ul className="mb-4">
      {TOOLS.map(([id, icon]) => (
        <MenuItem key={id} icon={icon} onClick={run(() => tool !== id && chooseTool(id))}>
          {copy.dock[id]}
        </MenuItem>
      ))}
      <MenuItem icon={Sprout} onClick={run(() => openDecorate())}>
        {copy.dock.decorate}
      </MenuItem>
      {CAMERAS.filter(([mode]) => mode !== camera).map(([mode, icon]) => (
        <MenuItem key={mode} icon={icon} onClick={run(() => setCamera(mode))}>
          {copy.dock.camera[mode]}
        </MenuItem>
      ))}
    </ul>
  );
}

function MoreMenu({ words, folded }: { words: boolean; folded?: boolean }) {
  const isPhone = useIsPhone();
  const lampOn = useTank((s) => s.lampOn);
  const sound = useUi((s) => s.sound);
  const setSound = useUi((s) => s.setSound);
  const real = useTankPrefs((s) => s.realConditions);
  const savingPhoto = useTank((s) => s.savingPhoto);
  return (
    <Popover
      label={copy.dock.more}
      placement="top-end"
      className="w-96 -translate-y-2.5 p-2.5"
      sheet={folded ? copy.dock.more : undefined}
      trigger={(props) => (
        <ToolButton icon={Ellipsis} label={copy.dock.more} words={words} {...props} />
      )}
    >
      {(close) => {
        const run = (act: () => void) => () => {
          close();
          act();
        };
        return (
          <>
            {folded && <Folded run={run} />}
            <div className="space-y-1.5 px-3.5 pt-1.5">
              <Switch checked={lampOn} onChange={setLamp} label={copy.dock.lamp} />
              <Switch checked={sound} onChange={setSound} label={copy.dock.sound} />
              <Switch
                checked={real}
                onChange={(realConditions) => useTankPrefs.setState({ realConditions })}
                label={copy.conditions.title}
                hint={copy.conditions.hint}
              />
              {real && <ConditionsNote />}
            </div>
            <ul className="mt-3">
              <MenuItem
                icon={Camera}
                // One photo at a time: a second press while it is being made does nothing.
                onClick={savingPhoto ? () => {} : run(() => void takePhoto())}
              >
                {savingPhoto ? copy.dock.photoSaving : copy.dock.photo}
              </MenuItem>
              {isPhone ? (
                <MenuItem icon={EyeOff} onClick={run(hideAll)}>
                  {copy.dock.hideAll}
                </MenuItem>
              ) : (
                <MenuItem icon={Keyboard} onClick={run(() => useTank.setState({ panel: "help" }))}>
                  {copy.dock.shortcuts}
                </MenuItem>
              )}
            </ul>
          </>
        );
      }}
    </Popover>
  );
}

/** Every control of the resting view, as drops on one line: tools, the question, the views. */
export function Dock() {
  const design = useDesign();
  const hidden = useUi((s) => s.chromeHidden);
  const isPhone = useIsPhone();
  const navigate = useNavigate();
  const allViews = useMedia("(width >= 64rem)");
  const toolWords = useMedia("(width >= 72rem)");
  const viewWords = useMedia("(width >= 88rem)");
  const small = useSmall();
  const tiny = useTiny();
  const inHand = useTank((s) => s.tool !== "none");
  const busy = useTank((s) => s.camera === "dive" || s.camera === "follow");

  // The advisor and its search index are large, so they load with the first question.
  const ask = (question: string) => {
    const kb = wholeKb();
    // The Ask page says that it is waiting, and answers there.
    if (!kb) return void navigate(askUrl(question));
    import("./asking").then(
      ({ askHere }) => askHere(design, question, kb),
      () => navigate(askUrl(question)),
    );
  };
  const instead = small && (inHand || busy);
  const askBox = (
    <>
      {small && (inHand ? <ToolStrip /> : <CameraStrip />)}
      <AskBox
        floating
        onAsk={ask}
        className={clsx("pointer-events-auto mx-auto w-full max-w-160", instead && "hidden")}
      />
    </>
  );

  return (
    <div
      inert={hidden}
      className={clsx(
        "pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-3 p-4 md:px-[calc(var(--gutter)-1.25rem)] starting:translate-y-6 starting:opacity-0 pb-[calc(var(--bar-bottom)+1rem)] transition-[opacity,translate] duration-300 ease-settle max-md:gap-2 max-md:p-2.5 max-md:pb-[calc(var(--bar-bottom)+0.625rem)]",
        hidden && "translate-y-6 opacity-0",
      )}
    >
      <RaiseMessages by={isPhone && !tiny ? "8.5rem" : "4.5rem"} />
      {!small && (
        <div className="flex items-end justify-between gap-3">
          <ToolStrip />
          <CameraStrip />
        </div>
      )}
      {tiny ? (
        <>
          {!instead && <Notice inFlow />}
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">{askBox}</div>
            {!instead && (
              <div className="w-16 shrink-0">
                <ToolRow label={copy.dock.tools}>
                  <MoreMenu words={false} folded />
                </ToolRow>
              </div>
            )}
          </div>
        </>
      ) : isPhone ? (
        <>
          {askBox}
          <ToolRow label={copy.dock.tools}>
            <ToolButtons words />
            <CameraMenu words />
            <MoreMenu words />
          </ToolRow>
        </>
      ) : (
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-3">
          <ToolRow label={copy.dock.tools}>
            <ToolButtons words={toolWords} />
          </ToolRow>
          {askBox}
          <ToolRow label={copy.dock.views}>
            {allViews ? <CameraButtons words={viewWords} /> : <CameraMenu words={false} />}
            <MoreMenu words={false} />
            <ToolButton
              icon={EyeOff}
              label={copy.dock.hideAll}
              words={false}
              shortcut="H"
              onClick={hideAll}
            />
          </ToolRow>
        </div>
      )}
    </div>
  );
}

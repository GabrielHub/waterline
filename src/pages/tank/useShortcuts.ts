import { useEffect } from "react";
import { tank as copy } from "../../copy/tank";
import { toast, useUi } from "../../ui";
import { shortcutBlocked } from "../../ui/asking";
import { hideAll, takePhoto, toggleDrift, toggleLamp, toggleSound } from "./actions";
import { adjust, STEP } from "./adjust";
import { backToList } from "./decorate/lastChoice";
import { commandFor } from "./shortcuts";
import type { Command } from "./shortcuts";
import {
  chooseTool,
  closeDecorate,
  follow,
  openDecorate,
  redo,
  setCamera,
  startPlacing,
  undo,
  useTank,
} from "./store";
import { useApp } from "../../domain/store";

/** Steps back by one: the selection, then what is in hand, then the mode. */
function leave(): void {
  const { sim, selection, placing, sculpting, decorating, picked, tool, camera } =
    useTank.getState();
  if (selection || placing || sculpting) {
    if (selection) sim?.select(null);
    else startPlacing(null);
    backToList();
  } else if (decorating) closeDecorate();
  else if (picked) useTank.setState({ picked: null });
  else if (tool !== "none") chooseTool("none");
  else if (camera !== "orbit") setCamera("orbit");
}

function followSomeone(): void {
  const { followed, picked } = useTank.getState();
  const speciesId =
    picked?.speciesId ??
    followed ??
    useApp
      .getState()
      .active()
      .livestock.find((row) => row.count > 0)?.speciesId;
  if (speciesId) follow({ speciesId, instance: picked?.instance });
  else toast({ text: copy.follow.empty });
}

function run(command: Command): void {
  const { sim, decorating } = useTank.getState();
  // Tools and cameras belong to looking at the tank, so they close decorate mode first.
  const look = (act: () => void) => {
    if (decorating) closeDecorate();
    act();
  };
  switch (command) {
    case "feed":
    case "touch":
    case "ink":
      return look(() => chooseTool(command));
    case "decorate":
      return decorating ? closeDecorate() : openDecorate();
    case "orbit":
      return setCamera("orbit");
    case "dive":
      return look(() => setCamera("dive"));
    case "follow":
      return look(followSomeone);
    case "drift":
      return look(toggleDrift);
    case "lamp":
      return toggleLamp();
    case "sound":
      return toggleSound();
    case "photo":
      return void takePhoto();
    case "hide":
      return hideAll();
    case "help":
      return useTank.setState({ panel: "help" });
    case "leave":
      return leave();
    case "undo":
      return void undo();
    case "redo":
      return void redo();
    case "duplicate":
      return sim?.duplicateSelected();
    case "remove":
      return sim?.deleteSelected();
    case "larger":
      return adjust((item) => ({ scale: item.scale * STEP.scale }));
    case "smaller":
      return adjust((item) => ({ scale: item.scale / STEP.scale }));
    case "raise":
      return adjust((item) => ({ y: item.y + STEP.y }));
    case "lower":
      return adjust((item) => ({ y: item.y - STEP.y }));
    case "tilt-left":
      return adjust((item) => ({ tiltZ: item.tiltZ + STEP.tilt }));
    case "tilt-right":
      return adjust((item) => ({ tiltZ: item.tiltZ - STEP.tilt }));
    case "tilt-forward":
      return adjust((item) => ({ tiltX: item.tiltX + STEP.tilt }));
    case "tilt-back":
      return adjust((item) => ({ tiltX: item.tiltX - STEP.tilt }));
  }
}

/** Commands that make sense while every control is hidden. */
const WHILE_RELAXING: ReadonlySet<Command> = new Set(["drift", "lamp", "sound", "orbit"]);

/** Tooltips are popovers as well, but manual ones that do not take the Escape key. */
const hasOverlay = (): boolean =>
  document.querySelector("dialog[open], [popover=auto]:popover-open") !== null;

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { phase, decorating, selection, camera, asleep } = useTank.getState();
      const relaxing = useUi.getState().chromeHidden;
      // Menus and side sheets close themselves with Escape.
      if (event.key === "Escape" && hasOverlay()) {
        // The shell brings the controls back on Escape, which is one step too many here.
        if (relaxing) event.stopPropagation();
        return;
      }
      if (phase !== "ready" || asleep || event.defaultPrevented || shortcutBlocked(event)) return;
      const command = commandFor(event, {
        decorating,
        selected: selection !== null,
        diving: camera === "dive",
      });
      if (!command) return;
      if (relaxing && !WHILE_RELAXING.has(command)) return;
      event.preventDefault();
      run(command);
    };
    // Ahead of the simulator, which also listens on the window and would otherwise act a second time.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}

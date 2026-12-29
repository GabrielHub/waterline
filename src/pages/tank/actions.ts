import { tank as copy } from "../../copy/tank";
import { useApp } from "../../domain/store";
import { toast, useUi } from "../../ui";
import { useToasts } from "../../ui/toast";
import { savePhoto } from "./photo";
import { closeDecorate, setCamera, setLamp, useTank } from "./store";

/** Width of a saved photo in pixels, enough for a 4K screen. The simulator makes upright ones smaller. */
const PHOTO_WIDTH = 3840;

/** Longer than any photo takes. The message goes as soon as there is a result. */
const PHOTO_PATIENCE_MS = 120_000;

/** Shows a message that stays until the returned function takes it away. */
function showWorking(text: string): () => void {
  toast({ text, duration: PHOTO_PATIENCE_MS });
  const { items, dismiss } = useToasts.getState();
  const id = items.at(-1)?.id;
  return () => {
    if (id !== undefined) dismiss(id);
  };
}

/** Resolves once the browser has drawn what changed: rendering the picture keeps it too busy to do so. */
const nextPaint = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => window.setTimeout(resolve));
  });

export async function takePhoto(): Promise<void> {
  const { sim, phase, selection, savingPhoto } = useTank.getState();
  if (!sim || phase !== "ready" || savingPhoto) return;
  useTank.setState({ savingPhoto: true });
  const done = showWorking(copy.dock.photoSaving);
  const { name } = useApp.getState().active();
  // The outline around a selected item does not belong in a picture.
  if (selection) sim.select(null);
  try {
    await nextPaint();
    savePhoto(await sim.screenshot(PHOTO_WIDTH), name);
    done();
    toast({ text: copy.dock.photoSaved, tone: "fern" });
  } catch (cause) {
    console.error("The photo could not be saved.", cause);
    done();
    toast({ text: copy.dock.photoFailed, tone: "cardinal" });
  } finally {
    // Another visit to the page has a simulator, and photos, of its own.
    if (useTank.getState().sim === sim) useTank.setState({ savingPhoto: false });
  }
}

export function hideAll(): void {
  if (useTank.getState().decorating) closeDecorate();
  useTank.setState({ tool: "none", picked: null, hovered: null, panel: "none" });
  useUi.getState().setChromeHidden(true);
}

export const toggleLamp = (): void => setLamp(!useTank.getState().lampOn);

export function toggleSound(): void {
  const { sound, setSound } = useUi.getState();
  setSound(!sound);
}

export function toggleDrift(): void {
  setCamera(useTank.getState().camera === "drift" ? "orbit" : "drift");
}

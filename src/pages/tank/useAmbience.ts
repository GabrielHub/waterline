import { useEffect, useRef } from "react";
import { createAmbience } from "../../audio";
import type { Ambience } from "../../audio";
import { useDesign } from "../../domain/store";
import { useUi } from "../../ui";
import { useTank, useTankPrefs } from "./store";

/** The sound of the tank and its room, following the settings and the 3D view. */
export function useAmbience(): void {
  const ambience = useRef<Ambience | null>(null);
  const sim = useTank((s) => s.sim);
  const asleep = useTank((s) => s.asleep);
  const relaxing = useUi((s) => s.chromeHidden);
  const sound = useUi((s) => s.sound);
  const volume = useUi((s) => s.volume);
  const music = useTankPrefs((s) => s.music);
  const { roomId, time } = useDesign().scene;
  const playing = sound && !asleep;

  useEffect(() => {
    const made = createAmbience();
    ambience.current = made;
    return () => {
      ambience.current = null;
      made.dispose();
    };
  }, []);

  useEffect(() => sim?.on("ambience", (levels) => ambience.current?.set(levels)), [sim]);
  // Stones, plants and animals that go in, and what lands on the bed.
  useEffect(
    () =>
      sim?.on("impact", ({ where, ...blow }) => {
        if (where === "surface") ambience.current?.splash(blow);
        else ambience.current?.thud(blow);
      }),
    [sim],
  );
  useEffect(() => ambience.current?.setRoom(roomId, time), [roomId, time]);
  useEffect(() => ambience.current?.setVolume(volume), [volume]);
  useEffect(() => ambience.current?.setPad(relaxing && music), [relaxing, music]);
  useEffect(() => {
    if (playing) void ambience.current?.start();
    else ambience.current?.stop();
  }, [playing]);

  useEffect(
    () =>
      sim?.on("touch", (what) => {
        if (what === "glass") ambience.current?.glassTap();
        else ambience.current?.drop();
      }),
    [sim],
  );
  // Dropping food or ink into the water can be heard.
  useEffect(() => {
    if (!sim) return;
    const onTap = (event: PointerEvent) => {
      if (!(event.target instanceof HTMLCanvasElement)) return;
      const { tool, decorating } = useTank.getState();
      if (decorating) return;
      if (tool === "feed") ambience.current?.feed();
      else if (tool === "ink") ambience.current?.drop();
    };
    window.addEventListener("click", onTap);
    return () => window.removeEventListener("click", onTap);
  }, [sim]);
}

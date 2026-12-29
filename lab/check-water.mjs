// In the console of a fresh /lab/sim.html, run
//   await (await import("/lab/check-water.mjs")).checkWater()
// Uses the lab tank only. Reload the page to return to the sample scene.

/** Compare consecutive frames of an unobstructed gravel bed over one simulated second. */
export async function checkWater(quality = "ultra", fps = 60, reduced = false) {
  if (!Number.isInteger(fps) || fps < 30) throw new RangeError("Use at least 30 steps per second");
  const { sim, design, set } = window.lab;
  await sim.built();
  sim.setPaused(true);
  sim.setQuality(quality);
  sim.setReducedMotion(reduced);
  set({
    id: "water-check",
    livestock: [],
    scene: {
      ...design.scene,
      items: design.scene.items.filter((item) => item.kind === "equipment"),
      substrate: { ...design.scene.substrate, asset: "river-gravel" },
    },
  });
  await sim.built();
  const gl = sim.r.getContext();
  const camera = sim.rig.camera.clone();
  camera.position.set(0, 0.387, 0.76);
  camera.lookAt(0, 0.09, 0);
  camera.updateMatrixWorld();
  // No moving subjects or motes in the measurement. Let the exposure and flow settle.
  sim.dust.points.visible = false;
  for (let i = 0; i < fps * 3; i++) sim.step(1 / fps);

  const height = gl.drawingBufferHeight;
  const width = gl.drawingBufferWidth;
  const w = Math.floor(Math.min(width * 0.75, height * (2 / 3)));
  const h = Math.floor(height * (11 / 72));
  const pixels = new Uint8Array(w * h * 4);
  const last = new Float32Array(w * h);
  const changes = new Uint32Array(256);
  let delta = 0;
  let light = 0;
  for (let frame = 0; frame <= fps; frame++) {
    sim.step(1 / fps);
    sim.pipe.post.focus = 0.74;
    sim.pipe.render(sim.stage(), camera, sim.time, null);
    gl.readPixels((width - w) >> 1, (height >> 1) - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (let i = 0; i < last.length; i++) {
      const j = i * 4;
      const luma = pixels[j] * 0.2126 + pixels[j + 1] * 0.7152 + pixels[j + 2] * 0.0722;
      if (frame) {
        const d = Math.abs(luma - last[i]);
        changes[Math.round(d)]++;
        delta += d;
        light += luma;
      }
      last[i] = luma;
    }
  }
  const count = last.length * fps;
  if (gl.getError() || !count || light / count < 30 || !delta)
    throw new Error("Expected a lit, moving bed of gravel");
  let p99 = 0,
    n = changes[0];
  while (n < count * 0.99) n += changes[++p99];
  const result = { quality, fps, reduced, meanLuma: light / count, meanChange: delta / count, p99 };
  // The original flicker measured 9.23 on average and 59 at p99 on an 8-bit scale.
  // Allow for differences in GPU precision and resolution while catching a return of the flashes.
  if (result.meanChange > 2 || p99 > 10)
    throw new Error(`Unstable gravel lighting: ${JSON.stringify(result)}`);
  return result;
}

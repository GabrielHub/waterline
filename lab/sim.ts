import { defaultDesign } from "../src/domain/defaults";
import type { Species } from "../src/data/schema";
import { createSim } from "../src/sim/engine";

/** Development page for the simulator on its own: no interface, controls on `window.lab`. */
const log = document.getElementById("log")!;
const sim = createSim(document.getElementById("c") as HTMLCanvasElement);
const all = (await fetch("/src/data/kb/species.json").then((r) => r.json())) as Species[];
const known = new Map(all.map((s) => [s.id, s]));
let design = defaultDesign();
const lookup = (id: string) => known.get(id);
sim.setDesign(design, lookup);
sim.on("stats", (s) => {
  log.textContent = JSON.stringify(s);
});
Object.assign(window, {
  lab: {
    sim,
    get design() {
      return design;
    },
    set(patch: Partial<typeof design>) {
      design = { ...design, ...patch };
      sim.setDesign(design, lookup);
    },
    scene(patch: Partial<typeof design.scene>) {
      design = { ...design, scene: { ...design.scene, ...patch } };
      sim.setDesign(design, lookup);
    },
  },
});
let frames = 0;
const count = () => {
  frames++;
  requestAnimationFrame(count);
};
count();
setInterval(() => console.log("raf", frames), 3000);
sim.on("ready", () => console.log("ready"));

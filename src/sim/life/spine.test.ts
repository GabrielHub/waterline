import { expect, it } from "vite-plus/test";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { measureFish, spine } from "./spine";

it("includes the loaded model's tall fins, moving tail and protruding feelers", () => {
  const fins = new BufferGeometry();
  fins.setAttribute(
    "position",
    new Float32BufferAttribute([0, 0.46, 0, -0.5, -0.3, 0.02, 0.53, -0.05, 0], 3),
  );
  fins.setAttribute(
    "aData",
    new Float32BufferAttribute([0.5, 0, 0.2, 1, 1, 1, 0.4, 1, 0, 1, 1, 1], 4),
  );
  const profile = measureFish([fins], true);
  expect(profile.height).toBeCloseTo(0.76);
  expect(profile.side[5]).toBeGreaterThan(0.02);
  expect(profile.ends[0]).toBeCloseTo(0.03);
});

it("keeps the lengths of individual links while the fish kicks through a tight turn", () => {
  const joints = new Float32Array(12);
  for (const bend of [-1, 0, 1]) {
    for (let phase = 0; phase < Math.PI * 2; phase += Math.PI / 4) {
      spine(joints, 0, phase, 1, bend);
      const points = [...joints.slice(0, 6), 0, 0, ...joints.slice(6)];
      for (let n = 2; n < points.length; n += 2) {
        const dx = points[n] - points[n - 2];
        const dz = points[n + 1] - points[n - 1];
        expect(Math.hypot(dx, dz)).toBeCloseTo(1 / 6, 6);
      }
    }
  }
});

it("leads a turn with the head and lets the tail trail behind", () => {
  const joints = new Float32Array(12);
  spine(joints, 0, 0, 0, 1);
  expect(joints[0]).toBeGreaterThan(0);
  expect(joints[1]).toBeGreaterThan(0);
  expect(joints[10]).toBeLessThan(0);
  expect(joints[11]).toBeGreaterThan(joints[1]);
});

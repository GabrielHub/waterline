import { expect, it } from "vite-plus/test";
import { spine } from "./spine";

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

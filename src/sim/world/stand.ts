import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  SplineCurve,
  Vector2,
  type Material,
} from "three";
import type { SceneSpec } from "../../domain/types";
import type { Library } from "./library";
import type { Dims } from "./tank";
import { contactShadow } from "./room";

/**
 * Box projection in metres, so wood and marble keep one scale over a whole piece. `along` turns the grain.
 * Each triangle picks one side, so the pattern never tears inside a curved part.
 */
function boxUv(g: BufferGeometry, along: "x" | "y" | "z" = "y", offset = 0): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const p = geo.getAttribute("position"),
    n = geo.getAttribute("normal"),
    uv = new Float32Array(p.count * 2);
  for (let t = 0; t < p.count; t += 3) {
    const nx = Math.abs(n.getX(t) + n.getX(t + 1) + n.getX(t + 2)),
      ny = Math.abs(n.getY(t) + n.getY(t + 1) + n.getY(t + 2)),
      nz = Math.abs(n.getZ(t) + n.getZ(t + 1) + n.getZ(t + 2));
    for (let i = t; i < t + 3; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      let a = x,
        b = y;
      if (ny > nx && ny > nz) [a, b] = along === "x" ? [z, x] : [x, z];
      else if (nx > nz) [a, b] = along === "z" ? [y, z] : [z, y];
      else if (along === "x") [a, b] = [y, x];
      uv[i * 2] = a + offset;
      uv[i * 2 + 1] = b + offset * 1.7;
    }
  }
  geo.setAttribute("uv", new BufferAttribute(uv, 2));
  if (!geo.getAttribute("color"))
    geo.setAttribute("color", new BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  return geo;
}

/** A point of a cross-section: across, up, and how much light reaches it. */
type Section = [across: number, up: number, light?: number][];

/** Sweeps a cross-section along a path with mitred corners. Gentle bends are shaded round, sharp ones stay crisp. */
function sweep(
  path: { at: [number, number, number]; out: [number, number, number] }[],
  up: [number, number, number],
  section: Section,
  closed: boolean,
): BufferGeometry {
  // On a closed frame the section runs inwards, so its outer side is the other one.
  const turn = closed ? -1 : 1;
  const flat = section.slice(1).map(([a, u], k) => {
    const da = a - section[k][0],
      du = u - section[k][1],
      l = (Math.hypot(da, du) || 1) * turn;
    return [du / l, -da / l];
  });
  const shade = (k: number, end: 0 | 1) => {
    const own = flat[k],
      next = flat[k + (end ? 1 : -1)];
    if (!next || own[0] * next[0] + own[1] * next[1] < 0.6) return own;
    const s = [own[0] + next[0], own[1] + next[1]],
      l = Math.hypot(s[0], s[1]);
    return [s[0] / l, s[1] / l];
  };
  const pos: number[] = [],
    nor: number[] = [],
    col: number[] = [];
  const legs = closed ? path.length : path.length - 1;
  for (let i = 0; i < legs; i++) {
    const a = path[i],
      b = path[(i + 1) % path.length];
    // Straight out from this leg, whatever the mitre at its ends.
    const run = b.at.map((v, k) => v - a.at[k]),
      l = Math.hypot(run[0], run[1], run[2]);
    const out = [
      (up[1] * run[2] - up[2] * run[1]) / l,
      (up[2] * run[0] - up[0] * run[2]) / l,
      (up[0] * run[1] - up[1] * run[0]) / l,
    ];
    const side = Math.sign(out[0] * a.out[0] + out[1] * a.out[1] + out[2] * a.out[2]) || 1;
    for (let k = 0; k < section.length - 1; k++) {
      const corner = (end: typeof a, j: 0 | 1) => {
        const [o, u, light = 1] = section[k + j],
          n = shade(k, j);
        for (let c = 0; c < 3; c++) {
          pos.push(end.at[c] + end.out[c] * o + up[c] * u);
          nor.push(out[c] * side * n[0] + up[c] * n[1]);
          col.push(light);
        }
      };
      corner(a, 0);
      corner(b, 0);
      corner(a, 1);
      corner(b, 0);
      corner(b, 1);
      corner(a, 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return g;
}

/** A frame of moulding lying in the XY plane. `across` counts inwards from a w by h rectangle. */
function ring(w: number, h: number, section: Section): BufferGeometry {
  const corner = (x: number, y: number) => ({
    at: [(x * w) / 2, (y * h) / 2, 0] as [number, number, number],
    out: [-x, -y, 0] as [number, number, number],
  });
  return sweep(
    [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
    [0, 0, 1],
    section,
    true,
  );
}

/** Box with a small rounded edge, because nothing real has a perfectly sharp corner. */
function board(w: number, h: number, d: number, r = 0.0025): BufferGeometry {
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
  const s = new Shape(),
    x = w / 2 - r,
    y = h / 2 - r;
  s.moveTo(-x, -h / 2);
  s.lineTo(x, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -y);
  s.lineTo(w / 2, y);
  s.quadraticCurveTo(w / 2, h / 2, x, h / 2);
  s.lineTo(-x, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, y);
  s.lineTo(-w / 2, -y);
  s.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
  const g = new ExtrudeGeometry(s, {
    depth: d - 2 * r,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: 0,
    bevelSegments: 2,
    curveSegments: 3,
  });
  g.translate(0, 0, -(d - 2 * r) / 2);
  return g;
}

/** Moulding swept around the front and sides. Section points: outwards, up. */
function moulding(w: number, d: number, section: Section): BufferGeometry {
  const corner = (x: number, z: number, ox: number, oz: number) => ({
    at: [(x * w) / 2, 0, (z * d) / 2] as [number, number, number],
    out: [ox, 0, oz] as [number, number, number],
  });
  return sweep(
    [corner(-1, -1, -1, 0), corner(-1, 1, -1, 1), corner(1, 1, 1, 1), corner(1, -1, 1, 0)],
    [0, 1, 0],
    section,
    false,
  );
}

/** Quarter turns of a curve between two points, as points of a cross-section. */
function curve(
  [a0, u0]: [number, number],
  [a1, u1]: [number, number],
  bulge: "in" | "out",
  steps = 6,
): Section {
  return Array.from({ length: steps + 1 }, (_, k) => {
    const t = (k / steps) * (Math.PI / 2),
      s = Math.sin(t),
      c = 1 - Math.cos(t);
    return [a0 + (a1 - a0) * (bulge === "out" ? s : c), u0 + (u1 - u0) * (bulge === "out" ? c : s)];
  });
}

export const STAND_HEIGHT = 0.75;

/** Furniture under the tank, sized to fit it. */
export async function buildStand(
  spec: SceneSpec["stand"],
  dims: Dims,
  lib: Library,
  top: number,
): Promise<Group> {
  const g = new Group();
  const [body, accent] = await Promise.all([
    lib.surface(spec.material, [1, 1], true),
    lib.surface(spec.accent, [1, 1], true),
  ]);
  const H = STAND_HEIGHT,
    W = dims.L + 2 * dims.glass + 0.03,
    D = dims.W + 2 * dims.glass + 0.03;
  const dark = new MeshStandardMaterial({ color: 0x060606, roughness: 1 });
  body.vertexColors = accent.vertexColors = true;
  // Figured veneer is cut from small logs: on furniture the pattern is finer than on a wall panel.
  const fine = /mahogany|walnut/.test(spec.material) ? 1.5 : 1;
  let seed = 0;
  const add = (
    geo: BufferGeometry,
    m: Material,
    x: number,
    y: number,
    z: number,
    along: "x" | "y" | "z" = "y",
  ) => {
    const mesh = new Mesh(boxUv(geo, along, (seed += 0.37)), m);
    if (m === body && fine !== 1) {
      const uv = mesh.geometry.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * fine, uv.getY(i) * fine);
    }
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  if (spec.style === "plinth") {
    add(board(W, H - 0.03, D, 0.004), body, 0, (H - 0.03) / 2 + 0.03, 0);
    add(board(W - 0.05, 0.03, D - 0.05), dark, 0, 0.015, 0);
  } else if (spec.style === "frame") {
    const t = 0.032;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        add(
          board(t, H - 0.03, t, 0.002),
          accent,
          sx * (W / 2 - t / 2),
          (H - 0.03) / 2,
          sz * (D / 2 - t / 2),
        );
    for (const y of [0.12, H - 0.045]) {
      for (const s of [-1, 1]) {
        add(board(W, t, t, 0.002), accent, 0, y, s * (D / 2 - t / 2), "x");
        add(board(t, t, D, 0.002), accent, s * (W / 2 - t / 2), y, 0, "z");
      }
    }
    add(board(W + 0.01, 0.028, D + 0.01, 0.003), body, 0, H - 0.014, 0, "x");
    add(board(W - 0.02, 0.022, D - 0.02, 0.003), body, 0, 0.146, 0, "x");
  } else {
    const antique = spec.style === "antique";
    const foot = antique ? 0.09 : 0.05,
      topT = antique ? 0.03 : 0.022,
      bh = H - foot - topT;
    add(board(W - 0.012, bh, D - 0.012, 0.002), body, 0, foot + bh / 2, 0);
    add(
      board(W + (antique ? 0.035 : 0), topT, D + (antique ? 0.035 : 0), antique ? 0.009 : 0.002),
      body,
      0,
      H - topT / 2,
      0,
      "x",
    );
    const doors = Math.max(2, Math.round(W / 0.46)),
      gap = 0.004,
      inset = antique ? 0.045 : 0.004,
      dw = (W - 0.012 - 2 * inset - gap * (doors - 1)) / doors,
      dh = bh - (antique ? 0.1 : 0.012),
      dy = foot + (antique ? 0.05 : 0.006) + dh / 2,
      fz = D / 2 - 0.006;
    for (let i = 0; i < doors; i++) {
      const x = -W / 2 + 0.006 + inset + dw / 2 + i * (dw + gap);
      if (antique) {
        const st = 0.055,
          ft = 0.018;
        for (const s of [-1, 1]) {
          add(board(st, dh, ft, 0.003), body, x + s * (dw / 2 - st / 2), dy, fz + ft / 2);
          add(
            board(dw - 2 * st, st, ft, 0.003),
            body,
            x,
            dy + s * (dh / 2 - st / 2),
            fz + ft / 2,
            "x",
          );
        }
        const pw = dw - 2 * st,
          ph = dh - 2 * st,
          bevel = 0.034,
          rise = 0.0125;
        // A bead inside the frame, a dark quirk, then the sloping edge of the raised field.
        const edge = ring(pw, ph, [
          [0, ft + 0.001, 0.8],
          ...curve([0.001, ft + 0.001], [0.0075, 0.009], "out").map(([o, u]): Section[number] => [
            o,
            u,
            0.95,
          ]),
          [0.0076, 0.002, 0.25],
          [0.0105, 0.002, 0.22],
          [0.0125, 0.0045, 0.6],
          [0.02, 0.0062, 0.92],
          [bevel, rise - 0.0016],
          [bevel + 0.0006, rise, 0.9],
        ]);
        add(edge, body, x, dy, fz);
        const field = new PlaneGeometry(pw - 2 * bevel - 0.0012, ph - 2 * bevel - 0.0012);
        add(field, body, x, dy, fz + rise);
        add(board(dw + 0.005, dh + 0.005, 0.0012, 0.0004), dark, x, dy, fz + 0.0002);
        const side = i % 2 === 0 && i < doors - 1 ? 1 : -1;
        const knob = new LatheGeometry(
          [
            [0, 0.026],
            [0.006, 0.026],
            [0.0105, 0.023],
            [0.012, 0.018],
            [0.009, 0.013],
            [0.005, 0.01],
            [0.005, 0.004],
            [0.0125, 0.002],
            [0.0125, 0],
          ].map(([a, b]) => new Vector2(a, b)),
          28,
        ).rotateX(Math.PI / 2);
        add(knob, accent, x + side * (dw / 2 - st / 2), dy + 0.02, fz + ft);
        const plate = board(0.016, 0.05, 0.0015, 0.0006);
        add(plate, accent, x + side * (dw / 2 - st / 2), dy - 0.03, fz + ft + 0.0006);
      } else {
        add(board(dw + 0.006, dh + 0.006, 0.0012, 0.0004), dark, x, dy, fz + 0.0002);
        add(board(dw, dh, 0.018, 0.0015), body, x, dy, fz + 0.009);
        const side = i % 2 === 0 && i < doors - 1 ? 1 : -1;
        add(
          board(0.008, 0.16, 0.008, 0.0038),
          accent,
          x + side * (dw / 2 - 0.03),
          dy + dh / 2 - 0.14,
          fz + 0.03,
        );
        for (const s of [-1, 1])
          add(
            board(0.006, 0.006, 0.016, 0.001),
            accent,
            x + side * (dw / 2 - 0.03),
            dy + dh / 2 - 0.14 + s * 0.06,
            fz + 0.022,
          );
      }
    }
    if (antique) {
      add(
        moulding(W - 0.012, D - 0.012, [
          [0, 0, 0.7],
          [0.004, 0, 0.8],
          [0.004, 0.006, 0.8],
          ...curve([0.006, 0.008], [0.014, 0.02], "in"),
          ...curve([0.014, 0.02], [0.021, 0.032], "out"),
          [0.021, 0.038, 0.7],
          [0, 0.038, 0.4],
        ]),
        body,
        0,
        H - topT - 0.038,
        0,
        "x",
      );
      add(
        moulding(W - 0.012, D - 0.012, [
          [0.012, -0.012, 0.3],
          [0.02, -0.012, 0.6],
          [0.02, 0.028],
          [0.0185, 0.031],
          ...curve([0.0165, 0.032], [0.006, 0.046], "in"),
          [0.005, 0.052, 0.9],
          [0, 0.054, 0.6],
        ]),
        body,
        0,
        foot,
        0,
        "x",
      );
      // Turned feet: a flattened ball, a waist and a collar.
      const turned = new SplineCurve(
        [
          [0.022, 0.0015],
          [0.031, 0.006],
          [0.0395, 0.018],
          [0.042, 0.032],
          [0.0375, 0.048],
          [0.028, 0.058],
          [0.0215, 0.064],
          [0.0225, 0.069],
          [0.031, 0.073],
          [0.033, 0.078],
        ].map(([a, b]) => new Vector2(a, b)),
      ).getPoints(36);
      const bun = new LatheGeometry([new Vector2(0, 0), ...turned, new Vector2(0.033, foot)], 56);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          add(bun.clone(), body, sx * (W / 2 - 0.04), 0, sz * (D / 2 - 0.04));
    } else add(board(W - 0.06, foot, D - 0.06), dark, 0, foot / 2, -0.01);
  }
  const s = contactShadow(W + 0.05, D + 0.05);
  s.position.y = 0.0015;
  g.add(s);
  g.position.y = top - H;
  return g;
}

/** Lamp body above the tank. Returns the group and the height of the light-emitting face. */
export async function buildLamp(
  spec: SceneSpec["lamp"],
  dims: Dims,
  lib: Library,
  emitter: Material,
): Promise<{ group: Group; y: number; halfL: number; halfW: number; bulbs: number }> {
  const g = new Group();
  const metal = await lib.surface(
    spec.style === "pendant-brass"
      ? "aged-brass"
      : spec.style === "wood"
        ? "walnut"
        : "blackened-steel",
    [1, 1],
    true,
  );
  const pendant = spec.style.startsWith("pendant"),
    y = dims.H + (pendant ? 0.2 : 0.085);
  if (pendant) {
    const n = Math.max(1, Math.round(dims.L / 0.42)),
      span = dims.L * 0.92,
      bulbRadius = 0.045,
      r = 0.085;
    const shade = new LatheGeometry(
      [
        [0.012, 0.15],
        [0.016, 0.13],
        [0.03, 0.118],
        [0.056, 0.1],
        [0.076, 0.06],
        [r, 0],
        [r - 0.002, 0],
        [0.073, 0.058],
        [0.053, 0.096],
        [0.01, 0.112],
      ].map(([a, b]) => new Vector2(a, b)),
      56,
    );
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * span;
      const m = new Mesh(boxUv(shade.clone()), metal);
      m.position.set(x, y, 0);
      (m.material as MeshStandardMaterial).side = 2;
      const bulb = new Mesh(new CylinderGeometry(bulbRadius, bulbRadius, 0.004, 32), emitter);
      bulb.position.set(x, y + 0.03, 0);
      const cord = new Mesh(
        new CylinderGeometry(0.0022, 0.0022, 1.6, 8),
        new MeshStandardMaterial({ color: 0x14110e, roughness: 0.9 }),
      );
      cord.position.set(x, y + 0.95, 0);
      g.add(m, bulb, cord);
    }
    return { group: g, y: y + 0.028, halfL: span / 2, halfW: bulbRadius, bulbs: n };
  }
  const L = Math.min(dims.L * 0.92, 1.5),
    W = Math.min(0.13, dims.W * 0.4),
    t = spec.style === "wood" ? 0.02 : 0.012;
  const body = new Mesh(boxUv(board(L, t, W, 0.004), "x"), metal);
  body.position.set(0, y + t / 2 + 0.002, 0);
  const face = new Mesh(new BoxGeometry(L - 0.02, 0.002, W - 0.02), emitter);
  face.position.set(0, y + 0.001, 0);
  g.add(body, face);
  for (const s of [-1, 1]) {
    const x = s * (dims.L / 2 + dims.glass / 2);
    const rail = new Mesh(
      new CylinderGeometry(0.0028, 0.0028, Math.max(0.02, dims.L / 2 - L / 2 + 0.05), 12).rotateZ(
        Math.PI / 2,
      ),
      metal,
    );
    rail.position.set(s * (L / 2 + (dims.L / 2 - L / 2) / 2), y + t / 2, 0.03);
    const rail2 = rail.clone();
    rail2.position.z = -0.03;
    const leg = new Mesh(boxUv(board(0.004, y - dims.H + 0.028, 0.075, 0.0015)), metal);
    leg.position.set(x + s * (dims.glass / 2 + 0.002), (y + dims.H - 0.028) / 2 + 0.006, 0);
    g.add(rail, rail2, leg);
  }
  return { group: g, y, halfL: (L - 0.02) / 2, halfW: (W - 0.02) / 2, bulbs: 0 };
}

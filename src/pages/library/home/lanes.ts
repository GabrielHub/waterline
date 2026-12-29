/** Plans how the animals of the front page cross the water, so that none swims into another. */

export interface Swimmer {
  id: string;
  /** Px at the common scale. */
  length: number;
  height: number;
  /** How many of them swim together. */
  school: number;
  /** Px that the name under it needs. */
  label: number;
  /** Those with a lower figure swim nearer to the surface. */
  depth: number;
}

/** One animal of a party, from the middle of the party. */
export interface Fellow {
  x: number;
  y: number;
}

export interface Party {
  id: string;
  /** Middle of the party along its lane at the start. */
  x: number;
  width: number;
  height: number;
  length: number;
  fellows: readonly Fellow[];
}

export interface Lane {
  /** Middle of the animals in it, from the top of the stage. */
  y: number;
  height: number;
  /** -1 swims left, 1 right. */
  way: -1 | 1;
  /** Px a second. */
  pace: number;
  /** Whoever leaves at one end comes back at the other after this many px. */
  round: number;
  parties: readonly Party[];
}

/** Where the others of a school swim, in lengths and heights of the animal. The first one leads. */
const FORMATION: readonly Fellow[] = [
  { x: -0.42, y: 0.05 },
  { x: 0.55, y: -0.72 },
  { x: 0.72, y: 0.78 },
  { x: -0.18, y: 1.42 },
  { x: -0.6, y: -1.3 },
  { x: 1.55, y: 0.1 },
];

function party(s: Swimmer): Omit<Party, "x"> {
  const raw = s.school > 1 ? FORMATION.slice(0, s.school) : [{ x: 0, y: 0 }];
  const ends = (list: readonly number[], size: number): [number, number] => {
    const low = Math.min(...list) - size / 2;
    const high = Math.max(...list) + size / 2;
    return [high - low, (low + high) / 2];
  };
  // Tall fish swim closer above one another than slim ones, measured in their own height.
  const step = Math.min(s.height, s.length * 0.42);
  const at = raw.map(({ x, y }) => ({ x: x * s.length, y: y * step }));
  const [width, middleX] = ends(
    at.map((f) => f.x),
    s.length,
  );
  const [height, middleY] = ends(
    at.map((f) => f.y),
    s.height,
  );
  return {
    id: s.id,
    width: Math.max(width, s.label),
    height,
    length: s.length,
    fellows: at.map(({ x, y }) => ({ x: x - middleX, y: y - middleY })),
  };
}

interface Spec {
  width: number;
  lanes: number;
  /** Between two parties of a lane. */
  gap: number;
  /** For the name under each party. */
  below: number;
}

/**
 * Spreads the animals over lanes, each with one pace and one way. Neighbouring lanes go opposite ways. Whoever lives
 * near the surface gets the upper lanes, and every lane holds about the same.
 */
export function planLanes(
  swimmers: readonly Swimmer[],
  { width, lanes: count, gap, below }: Spec,
): { lanes: readonly Lane[]; height: number } {
  if (!swimmers.length || width <= 0) return { lanes: [], height: 0 };
  const load = (group: readonly Omit<Party, "x">[]) =>
    group.reduce((sum, p) => sum + p.width + gap, 0);
  const deeper = [...swimmers].sort((a, b) => a.depth - b.depth || b.length - a.length).map(party);
  const lanesLeft = Math.min(count, deeper.length);
  const groups: Omit<Party, "x">[][] = [];
  // Cut where a lane holds its share, with one animal left for each lane that follows.
  for (let i = 0, from = 0; i < lanesLeft; i++) {
    const rest = deeper.slice(from);
    const share = load(rest) / (lanesLeft - i);
    let to = 1;
    while (
      rest.length - to > lanesLeft - i - 1 &&
      load(rest.slice(0, to)) + rest[to].width / 2 < share
    )
      to++;
    if (i === lanesLeft - 1) to = rest.length;
    groups.push(rest.slice(0, to));
    from += to;
  }

  let top = 0;
  const lanes = groups.map((group, i): Lane => {
    const height = Math.max(...group.map((p) => p.height));
    const used = load(group);
    // Long enough that a party has left the window on one side before it comes back on the other.
    const widest = Math.max(...group.map((p) => p.width));
    const round = Math.max(used, width + widest + gap);
    const spare = (round - used) / group.length;
    // Each lane starts a little further on, so that the parties do not stand under one another.
    let x = width * (0.06 + 0.17 * i);
    const parties = group.map((p) => {
      const middle = x + p.width / 2;
      x += p.width + gap + spare;
      return { ...p, x: middle };
    });
    const y = top + height / 2;
    top += height + below;
    return { y, height, way: i % 2 ? 1 : -1, pace: [26, 19, 31, 22][i % 4], round, parties };
  });
  return { lanes, height: top };
}

/** Middle of a party on the stage after its lane has moved on by `gone` px. Leaves the stage before it turns up anew. */
export function placeIn(lane: Lane, one: Party, gone: number): number {
  const reach = Math.max(...lane.parties.map((p) => p.width)) / 2;
  const x = one.x + lane.way * gone + reach;
  return (((x % lane.round) + lane.round) % lane.round) - reach;
}

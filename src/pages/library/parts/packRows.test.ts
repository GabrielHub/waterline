import { describe, expect, test } from "vite-plus/test";
import { packRows } from "./packRows";

const spec = { room: 1000, gap: 40, least: 180, most: 9, below: 100 };
const box = (width: number, height = width / 2) => ({ width, height });

describe("rows of pictures", () => {
  test("nothing is lost and nothing overlaps or leaves the room", () => {
    const sizes = Array.from({ length: 57 }, (_, i) => box(90 + ((i * 73) % 430)));
    const rows = packRows(sizes, spec);
    expect(rows[0].first).toBe(0);
    expect(rows.at(-1)?.end).toBe(sizes.length);
    rows.forEach((row, r) => {
      if (r)
        expect([row.first, row.top]).toEqual([
          rows[r - 1].end,
          rows[r - 1].top + rows[r - 1].height,
        ]);
      row.lefts.forEach((left, i) => {
        expect(left + row.widths[i]).toBeLessThanOrEqual(spec.room + 1);
        if (i)
          expect(left).toBeGreaterThanOrEqual(row.lefts[i - 1] + row.widths[i - 1] + spec.gap - 1);
      });
    });
  });

  test("a full row reaches both edges, the last one keeps its gaps", () => {
    const rows = packRows([box(300), box(300), box(300), box(300)], spec);
    expect(rows).toHaveLength(2);
    expect(rows[0].lefts).toEqual([0, 350, 700]);
    expect(rows[1].lefts).toEqual([0]);
  });

  test("a row is as high as its tallest picture", () => {
    const [row] = packRows([box(200, 90), box(200, 240)], spec);
    expect([row.ground, row.height]).toEqual([240, 340]);
  });

  test("two to a row on a phone, however small they are", () => {
    const rows = packRows([box(60), box(60), box(60), box(900)], {
      ...spec,
      room: 350,
      gap: 16,
      least: 167,
      most: 2,
    });
    expect(rows.map((row) => row.end - row.first)).toEqual([2, 1, 1]);
    expect(rows[2].widths).toEqual([350]);
  });

  test("no room yet, no rows", () => {
    expect(packRows([box(100)], { ...spec, room: 0 })).toEqual([]);
  });
});

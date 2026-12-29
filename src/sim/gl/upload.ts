import type { BufferAttribute } from "three";

/** Sends only the entries in use to the graphics card. */
export function upload(a: BufferAttribute, n: number, from = 0): void {
  if (!n) return;
  a.clearUpdateRanges();
  a.addUpdateRange(from * a.itemSize, n * a.itemSize);
  a.needsUpdate = true;
}

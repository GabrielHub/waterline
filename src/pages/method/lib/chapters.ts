/** Sections of the page in reading order. Also the anchors in its links. */
export const CHAPTERS = ["stocking", "company", "forecast", "research"] as const;
export type ChapterId = (typeof CHAPTERS)[number];

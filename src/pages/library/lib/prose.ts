export type Block =
  | { type: "paragraph"; text: string }
  | { type: "bullets" | "steps"; items: string[] };

const BULLET = /^[-*]\s+/;
const STEP = /^\d+[.)]\s+/;

/** Guides are plain text with blank lines between paragraphs, "- " for lists and "1. " for steps. */
export function parseProse(body: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of body.split(/\n\s*\n/)) {
    for (const raw of chunk.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const type = BULLET.test(line) ? "bullets" : STEP.test(line) ? "steps" : "paragraph";
      const last = blocks.at(-1);
      if (type === "paragraph") blocks.push({ type, text: line });
      else {
        const item = line.replace(type === "bullets" ? BULLET : STEP, "");
        if (last?.type === type) last.items.push(item);
        else blocks.push({ type, items: [item] });
      }
    }
  }
  return blocks;
}

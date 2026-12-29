// Writes public/assets/rooms/index.json: every room whose files are complete, in the order the app shows them.
//   node scripts/index-rooms.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "public", "assets", "rooms");
const ORDER = ["study", "marble-hall", "oak-house", "loft", "conservatory", "night-lounge"];
const NEEDS = [
  "room.glb",
  "room.json",
  "day.webp",
  "evening.webp",
  "glow.webp",
  "env-day.webp",
  "env-evening.webp",
  "thumb.webp",
];

/** Rooms that are not in the list come last. */
const place = (id) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
const rooms = [];
for (const id of readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)) {
  const missing = NEEDS.filter((file) => !existsSync(join(root, id, file)));
  if (missing.length) console.log(`${id} left out, missing ${missing.join(", ")}`);
  else rooms.push(JSON.parse(readFileSync(join(root, id, "room.json"), "utf8")));
}
rooms.sort((a, b) => place(a.id) - place(b.id));
const rows = rooms.map(({ id, name, description, standSuggestion }) => ({
  id,
  name,
  description,
  standSuggestion,
}));
writeFileSync(join(root, "index.json"), `${JSON.stringify(rows, null, 2)}\n`);
console.log(`${rows.length} rooms: ${rows.map((r) => r.id).join(", ")}`);

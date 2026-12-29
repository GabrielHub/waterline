/**
 * Validate research files. File names start with the record kind:
 *   research/out/species-tetras.json, research/out/plants-stem.json, ...
 * Usage: node scripts/validate-kb.ts [file ...]   (default: every file in research/out)
 */
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { SCHEMAS, type KbKind } from "../src/data/schema.ts";

const args = process.argv.slice(2);
const dir = "research/out";
const files = args.length
  ? args
  : readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => join(dir, f));
const checklist = new Set(
  readFileSync("research/checklist.txt", "utf8").split(/\s+/).filter(Boolean),
);
const seen = new Map<string, string>();
const covered = new Set<string>();
let bad = 0;

for (const file of files) {
  const kind = basename(file).split(/[-.]/)[0] as KbKind;
  const schema = SCHEMAS[kind];
  if (!schema) {
    console.log(`SKIP ${file}: unknown kind "${kind}"`);
    continue;
  }
  let rows: unknown[];
  try {
    rows = JSON.parse(readFileSync(file, "utf8")) as unknown[];
  } catch (e) {
    console.log(`FAIL ${file}: ${(e as Error).message}`);
    bad++;
    continue;
  }
  if (!Array.isArray(rows)) {
    console.log(`FAIL ${file}: top level must be an array`);
    bad++;
    continue;
  }
  let errors = 0;
  rows.forEach((row, i) => {
    const r = schema.safeParse(row);
    const rid = (row as { id?: string })?.id ?? `#${i}`;
    if (!r.success) {
      errors++;
      for (const issue of r.error.issues.slice(0, 6))
        console.log(`  ${rid}: ${issue.path.join(".")} ${issue.message}`);
      return;
    }
    const key = `${kind}/${rid}`;
    if (seen.has(key)) {
      errors++;
      console.log(`  ${rid}: duplicate id, also in ${seen.get(key)}`);
    }
    seen.set(key, file);
    if (kind === "species")
      for (const c of (r.data as { covers: string[] }).covers) {
        if (!checklist.has(c)) {
          errors++;
          console.log(`  ${rid}: covers unknown slug "${c}"`);
        }
        covered.add(c);
      }
  });
  bad += errors;
  console.log(
    `${errors ? "FAIL" : "ok  "} ${file}: ${rows.length} records, ${errors} with problems`,
  );
}
if (!args.length) {
  const missing = [...checklist].filter((c) => !covered.has(c));
  console.log(`checklist coverage ${covered.size}/${checklist.size}`);
  if (missing.length) console.log(`missing: ${missing.join(" ")}`);
}
process.exitCode = bad ? 1 : 0;

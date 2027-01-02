/**
 * Merge research/out/*.json into src/data/kb/<kind>.json, applying the corrections
 * from the independent fact-check in research/verification.
 *
 *   node scripts/build-kb.ts
 *
 * A correction is applied when the checker is at least fairly sure, gave a source,
 * the value it argued against is still the current one, and the record stays valid.
 * research/verification/report.md lists what was applied and what was not, and why.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import {
  isQuoted,
  LONG_TEXTS,
  readingMinutes,
  readTexts,
  type TextKind,
} from "../src/data/parts.ts";
import {
  SCHEMAS,
  type Article,
  type KbKind,
  type Plant,
  type Species,
} from "../src/data/schema.ts";
import { titleName } from "../src/domain/names.ts";

// The app is bundled and leaves out the endings of its files. Node wants them.
registerHooks({
  resolve: (name, context, next) =>
    next(/^\.\.?\//.test(name) && !/\.\w+$/.test(name) ? `${name}.ts` : name, context),
});
const { plateAspect, platedPlant, plateOf } = await import("../src/ui/figures/engraving/plate.ts");

interface Correction {
  id: string;
  path: string;
  current: string;
  proposed: string;
  reason: string;
  sourceUrl: string;
  confidence: "high" | "medium" | "low";
  severity: "harmful" | "wrong" | "minor";
}
type Row = Record<string, unknown> & { id: string };
const CHECKS = "research/verification";
/** Decisions made by hand after reading both sides: "file/id/path": true to force, false to refuse. */
const RULINGS: Record<string, boolean> = existsSync(`${CHECKS}/rulings.json`)
  ? (JSON.parse(readFileSync(`${CHECKS}/rulings.json`, "utf8")) as Record<string, boolean>)
  : {};

const parse = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The checker may shorten long text when it quotes the value it disagrees with. */
const agrees = (now: unknown, quoted: unknown) =>
  typeof now === "string" && typeof quoted === "string"
    ? now === quoted || now.startsWith(quoted.replace(/\s*(\.\.\.|…)\s*$/, ""))
    : same(now, quoted);
const get = (o: unknown, path: string[]): unknown =>
  path.reduce<unknown>(
    (v, k) => (v === null || v === undefined ? undefined : (v as Record<string, unknown>)[k]),
    o,
  );

const checked = new Map<string, Set<string>>();
const report: string[] = [];
let applied = 0;
let refused = 0;

function correct(file: string, rows: Row[], schema: (typeof SCHEMAS)[KbKind]) {
  const dir = `${CHECKS}/${file}`;
  if (!existsSync(dir)) return;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const done = new Set<string>();
  checked.set(file, done);
  for (const f of readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()) {
    const res = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as {
      ids: string[];
      checked: string[];
      corrections: Correction[];
    };
    for (const id of res.checked) done.add(id);
    for (const c of res.corrections) {
      const row = byId.get(c.id);
      const path = c.path
        .replace(/\[(\d+)\]/g, ".$1")
        .split(".")
        .filter(Boolean);
      const label = `${file} | ${c.id} | ${c.path} | ${c.severity}, ${c.confidence}`;
      const ruling = RULINGS[`${file}/${c.id}/${path.join(".")}`];
      const no = (why: string) => {
        refused++;
        report.push(
          `- NOT APPLIED (${why}) ${label}: ${c.proposed.slice(0, 200)} | ${c.reason} | ${c.sourceUrl}`,
        );
      };
      if (!row) {
        no("no such record");
        continue;
      }
      const now = get(row, path);
      const next = parse(c.proposed);
      if (now === undefined) {
        no("no such field");
        continue;
      }
      if (ruling === false) {
        no("ruled out by hand");
        continue;
      }
      if (ruling !== true) {
        if (c.confidence === "low") {
          no("low confidence");
          continue;
        }
        if (!/^https?:\/\//.test(c.sourceUrl)) {
          no("no source");
          continue;
        }
      }
      if (same(now, next)) continue;
      if (ruling !== true && !agrees(now, parse(c.current))) {
        no("the record has changed since");
        continue;
      }
      if (path[0] === "id") {
        no("identity field");
        continue;
      }
      const copy = structuredClone(row);
      const parent = get(copy, path.slice(0, -1)) as Record<string, unknown>;
      parent[path[path.length - 1]] = next;
      if (!schema.safeParse(copy).success) {
        no("would break the record format");
        continue;
      }
      const sources = copy.sources as { title: string; url: string }[] | undefined;
      if (
        Array.isArray(sources) &&
        /^https?:\/\//.test(c.sourceUrl) &&
        !sources.some((s) => s.url === c.sourceUrl)
      )
        sources.push({
          title: new URL(c.sourceUrl).hostname.replace(/^www\./, ""),
          url: c.sourceUrl,
        });
      Object.assign(row, copy);
      applied++;
      report.push(
        `- APPLIED ${label}: ${JSON.stringify(now).slice(0, 200)} -> ${JSON.stringify(next).slice(0, 200)} | ${c.reason} | ${c.sourceUrl}`,
      );
    }
  }
}

const out: Record<string, Map<string, unknown>> = Object.fromEntries(
  Object.keys(SCHEMAS).map((k) => [k, new Map()]),
);
const files = new Map<string, { kind: KbKind; rows: Row[] }>();
for (const f of readdirSync("research/out")
  .filter((f) => f.endsWith(".json"))
  .sort()) {
  const kind = f.split(/[-.]/)[0] as KbKind;
  if (!SCHEMAS[kind]) continue;
  const name = f.replace(/\.json$/, "");
  const rows = JSON.parse(readFileSync(`research/out/${f}`, "utf8")) as Row[];
  correct(name, rows, SCHEMAS[kind]);
  files.set(name, { kind, rows });
}

/** Records that two researchers wrote for the same animal: names, strains and sources are combined. */
const LISTS = ["covers", "varieties", "aliases", "sources"] as const;
const key = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : (v as { url: string }).url);
for (const m of JSON.parse(readFileSync("research/merges.json", "utf8")) as {
  from: string;
  into: string;
}[]) {
  const find = (ref: string) => {
    const [file, id] = ref.split("/");
    const f = files.get(file);
    const at = f?.rows.findIndex((r) => r.id === id) ?? -1;
    if (!f || at < 0) throw new Error(`merges.json: ${ref} does not exist`);
    return { rows: f.rows, at, row: f.rows[at] };
  };
  const from = find(m.from);
  const into = find(m.into);
  for (const k of LISTS) {
    const extra = [...(from.row[k] as unknown[]), ...(k === "aliases" ? [from.row.name] : [])];
    const own = into.row[k] as unknown[];
    const seen = new Set([...own.map(key), ...(k === "aliases" ? [key(into.row.name)] : [])]);
    for (const v of extra) if (!seen.has(key(v))) (seen.add(key(v)), own.push(v));
  }
  from.rows.splice(from.at, 1);
}

let skipped = 0;
let total = 0;
let verified = 0;
for (const [name, { kind, rows }] of files)
  for (const row of rows) {
    const r = SCHEMAS[kind].safeParse(row);
    if (!r.success) {
      skipped++;
      continue;
    }
    total++;
    if (checked.get(name)?.has(row.id)) verified++;
    if (out[kind].has(r.data.id)) throw new Error(`${name}: id ${r.data.id} is used twice`);
    if (kind === "products") {
      const product = r.data as { name: string; brand: string; model: string };
      // "Fluval AquaClear 50", but not "Inkbird Inkbird ITC-306T".
      product.name = product.model.toLowerCase().startsWith(product.brand.toLowerCase())
        ? product.model
        : `${product.brand} ${product.model}`;
    }
    // The researchers wrote names in several styles. Readers see one.
    const data =
      kind === "species" || kind === "plants"
        ? { ...r.data, name: titleName((r.data as { name: string }).name) }
        : r.data;
    out[kind].set(r.data.id, data);
  }
/**
 * research/shop-animals.json says where an animal is sold, what shop labels call it, and prices seen outside its range.
 * research/breeding.json says how it breeds. Both add to the records, and the pages they rest on join the sources.
 */
interface Overlay {
  soldAt?: string;
  aliases?: string[];
  priceUsd?: [number, number];
  method?: string;
  note?: string;
  sources?: { title: string; url: string }[];
}
for (const file of ["shop-animals", "breeding"]) {
  if (!existsSync(`research/${file}.json`)) continue;
  const overlay = JSON.parse(readFileSync(`research/${file}.json`, "utf8")) as Record<
    string,
    Overlay
  >;
  for (const [id, { aliases = [], sources = [], soldAt, priceUsd, method, note }] of Object.entries(
    overlay,
  )) {
    const row = out.species.get(id) as (Species & Row) | undefined;
    if (!row) throw new Error(`${file}.json: ${id} does not exist`);
    const names = new Set([row.name, ...row.aliases].map(key));
    const urls = new Set(row.sources.map(key));
    const next = {
      ...row,
      aliases: [...row.aliases, ...aliases.filter((a) => !names.has(key(a)))],
      sources: [...row.sources, ...sources.filter((s) => !urls.has(key(s)))],
      ...(soldAt && { soldAt }),
      ...(priceUsd && { priceUsd }),
      ...(method && { breedingMethod: method }),
      ...(note && { breedingNote: note }),
    };
    out.species.set(id, SCHEMAS.species.parse(next));
  }
}
/** research/short-names.json holds what to call an animal inside a sentence, where its full name does not work there. */
for (const [id, shortName] of Object.entries(
  JSON.parse(readFileSync("research/short-names.json", "utf8")) as Record<string, string>,
)) {
  const row = out.species.get(id) as { shortName?: string } | undefined;
  if (!row) throw new Error(`short-names.json: ${id} does not exist`);
  row.shortName = shortName;
}

/*
 * research/wording.json holds the last edits to the words readers see. Each names the text it replaces: whole entries
 * of a list, or a passage in a longer text. An edit whose text is gone has to be looked at again, so it stops the build.
 */
interface Edit {
  kind: string;
  id: string;
  field: string;
  was: string[];
  now: string[];
}
for (const { kind, id, field, was, now } of JSON.parse(
  readFileSync("research/wording.json", "utf8"),
) as Edit[]) {
  const row = out[kind as keyof typeof out].get(id);
  const path = field.split(".");
  const last = path.pop() ?? "";
  const holder = row && (get(row, path) as Record<string, unknown>);
  const value = holder?.[last];
  if (typeof value === "string" && holder && value.includes(was[0]))
    holder[last] = value.replace(was[0], () => now[0]);
  else {
    const at = Array.isArray(value) ? value.indexOf(was[0]) : -1;
    if (at < 0 || was.some((text, i) => (value as string[])[at + i] !== text))
      throw new Error(`wording.json: ${id} ${field} no longer reads "${was[0]}"`);
    (value as string[]).splice(at, was.length, ...now);
  }
}

/** One style for percentages: "10% to 15%". Web addresses hold no spaces, so they are safe here. */
const styled = (text: string): string =>
  text
    .replace(/(\d) percent\b/g, "$1%")
    .replace(/(?<![\d.])(\d+(?:\.\d+)?) (to|or) (\d+(?:\.\d+)?)%/g, "$1% $2 $3%");
const restyle = (value: unknown): unknown =>
  typeof value === "string"
    ? styled(value)
    : Array.isArray(value)
      ? value.map(restyle)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restyle(v)]))
        : value;

/*
 * Two files for most kinds. Lists and rules read the records in <kind>.json. The long texts lie in <kind>-texts.json,
 * because they are three times as large and only the pages of single records and the search read them.
 */
mkdirSync("src/data/kb", { recursive: true });
const counts: Record<string, number> = {};
const digits = (n: number) => Number(n.toPrecision(3));
const write = (name: string, rows: Row[]) =>
  writeFileSync(`src/data/kb/${name}.json`, JSON.stringify(rows));
for (const [kind, records] of Object.entries(out)) {
  const rows = (restyle([...records.values()]) as Row[]).sort((a, b) => (a.id < b.id ? -1 : 1));
  counts[kind] = rows.length;
  if (kind === "species")
    for (const row of rows as unknown as Species[])
      Object.assign(row, readTexts(row), { engravedAspect: digits(plateAspect(plateOf(row))) });
  if (kind === "plants")
    for (const row of rows as unknown as Plant[]) {
      const { widthCm, heightCm } = platedPlant(row);
      row.engravedCm = [digits(widthCm), digits(heightCm)];
    }
  if (kind === "articles")
    for (const row of rows) row.minutes = readingMinutes(row as unknown as Article);
  const long: readonly string[] = LONG_TEXTS[kind as TextKind] ?? [];
  const only = (row: Row, wanted: (field: string) => boolean) =>
    Object.fromEntries(Object.entries(row).filter(([field]) => wanted(field))) as Row;
  const quoted = (field: string, row: Row) =>
    kind === "species" && isQuoted(field, row as unknown as Species);
  write(
    kind,
    rows.map((row) => only(row, (field) => !long.includes(field) || quoted(field, row))),
  );
  if (long.length)
    write(
      `${kind}-texts`,
      rows.map((row) => only(row, (field) => field === "id" || long.includes(field))),
    );
}
writeFileSync("src/data/counts.json", `${JSON.stringify(counts, null, 2)}\n`);
console.log(counts);
if (existsSync(CHECKS))
  writeFileSync(
    `${CHECKS}/report.md`,
    `# Fact-check report\n\n${verified} of ${total} records checked. ${applied} corrections applied, ${refused} not applied.\n\n${report.sort().join("\n")}\n`,
  );
console.log(`checked ${verified}/${total}, applied ${applied}, not applied ${refused}`);
if (skipped) console.log(`${skipped} invalid records skipped`);

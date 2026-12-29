// Codex writes the interface text. Each file in src/copy is sent with the voice guide; the answer is a list of
// exact replacements, which are applied only when they fit. Usage:
//   node scripts/copy-pass.mjs guide            writes docs/voice.md
//   node scripts/copy-pass.mjs <file> [file...] rewrites src/copy/<file>.ts, e.g. "tank stock"
//   --jobs 3  --cap 75 (stop when this share of the weekly allowance is used)  --dry (keep the proposals only)
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : Number(args.splice(i, 2)[1]);
};
const jobs = flag("jobs", 3);
const cap = flag("cap", 75);
const dry = args.includes("--dry");
const names = args.filter((a) => !a.startsWith("--"));
const out = join(root, "docs", "copy");
mkdirSync(out, { recursive: true });

/** Share of the weekly allowance, as last reported in a Codex session log. */
function used() {
  const base = join(homedir(), ".codex", "sessions");
  const files = readdirSync(base, { recursive: true })
    .filter((f) => f.endsWith(".jsonl"))
    .map((f) => join(base, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
    .slice(0, 6);
  for (const f of files) {
    const hits = readFileSync(f, "utf8").match(/"used_percent":[\d.]+/g);
    if (hits) return Number(hits.at(-1).split(":")[1]);
  }
  return 0;
}

function codex(prompt, schema, id) {
  const file = join(tmpdir(), `waterline-copy-${id}.json`);
  const call = ["exec", "--skip-git-repo-check", "-m", "gpt-6.3-astra", "--effort", "high"];
  call.push("--service-tier", "default", "-s", "read-only", "-C", root, "-o", file);
  if (schema) {
    const s = join(tmpdir(), "waterline-copy-schema.json");
    writeFileSync(s, JSON.stringify(schema));
    call.push("--output-schema", s);
  }
  return new Promise((done, fail) => {
    const p = spawn("codex", [...call, "-"], {
      shell: process.platform === "win32",
      windowsHide: true,
    });
    let log = "";
    p.stdout.on("data", (d) => (log += d));
    p.stderr.on("data", (d) => (log += d));
    p.on("error", fail);
    p.on("close", (code) =>
      code === 0 && existsSync(file)
        ? done(readFileSync(file, "utf8"))
        : fail(new Error(`${id}: exit ${code}\n${log.slice(-1200)}`)),
    );
    p.stdin.end(prompt);
  });
}

const product = `Waterline is a web app for people who keep, or want to keep, a freshwater aquarium at home. It asks about their tank (size, tap water, temperature, soil, plants, time, budget, how lively the fish should be), plans it, answers questions about it ("can I add six more corydoras?"), holds a researched library of animals, plants, materials, equipment and health problems, has calculators, and shows the tank as a photorealistic 3D aquarium that can be decorated and enjoyed. Readers range from a worried first-time keeper with a gasping fish to an experienced aquascaper. The design is minimal, quiet and photographic.`;

if (names[0] === "guide") {
  const text = await codex(
    `You are the lead copywriter of Waterline. ${product}

Read docs/design.md (the product's design rules) and look through src/copy/*.ts for the kinds of text that exist. Write the voice guide that every later rewrite will follow. Fixed rules from the owner: clean, minimalist, easy to understand and use; plain English a 14 year old follows; sentence case; no exclamation marks, no em dashes, no arrows, no middle dots joining phrases, no filler, no jokes about sick animals; never blame the reader; animal welfare first; numbers with units; state uncertainty honestly; health advice starts with the safest first step.

The guide is for writers and must be short enough to use, at most 700 words, in Markdown. Cover: who is speaking and how; what a verdict, a warning, a health step, a button, a label, an empty state, an error, a toast and a loading line each do and how long they may be; preferred terms for things that have several names (for example tank or aquarium, animals or fish or livestock, soil or substrate, add or stock, water change), one choice each with the reason; words to avoid; six before and after examples taken from the real files. Answer with the Markdown only.`,
    null,
    "guide",
  );
  writeFileSync(join(root, "docs", "voice.md"), `${text.trim()}\n`);
  console.log(
    `docs/voice.md written, ${text.split(/\s+/).length} words, ${used()}% of the allowance used`,
  );
  process.exit(0);
}

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["changes", "questions"],
  properties: {
    changes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["find", "replace"],
        properties: { find: { type: "string" }, replace: { type: "string" } },
      },
    },
    questions: { type: "array", items: { type: "string" } },
  },
};

async function rewrite(name) {
  const path = join(root, "src", "copy", `${name}.ts`);
  const source = readFileSync(path, "utf8");
  const answer = JSON.parse(
    await codex(
      `You are the copywriter of Waterline and you own every word a person reads in it. ${product}

Follow docs/voice.md exactly; read it first. Then rewrite the user-facing text in src/copy/${name}.ts (given below). To see where a string appears, search src for its use before you change it: the space available, what is shown beside it and what the reader is doing decide the wording. Change every string that can be clearer, shorter, kinder, more exact or more consistent, and leave a string alone when it is already right.

Hard limits
- This is a TypeScript file. Change only text inside string and template literals. Keep every \${...} expression, key, type, function, parameter and import exactly as it is. If grammar needs a different order, you may move a \${...} inside its own string.
- Keep facts, numbers, units, thresholds and safety meaning exactly. If a fact looks wrong, leave it and put it in "questions".
- Text used by code for matching (ids, patterns, keys, CSS, URLs) is not copy. Leave it.
- Keep singular and plural logic working.

Return "changes": exact replacements against the file below. "find" is a piece of the file copied character by character, including quotes and line breaks, long enough to occur exactly once; "replace" is what takes its place. Changes must not overlap. "questions": doubts for the product owner, at most eight, or an empty list.

FILE src/copy/${name}.ts
${source}`,
      schema,
      name,
    ),
  );
  writeFileSync(join(out, `${name}.json`), `${JSON.stringify(answer, null, 1)}\n`);
  let text = source;
  const missed = [];
  for (const { find, replace } of answer.changes) {
    const at = text.indexOf(find);
    const holes = (s) => (s.match(/\$\{[^}]*\}/g) ?? []).sort().join("|");
    if (at < 0 || text.indexOf(find, at + 1) >= 0) missed.push(["not found once", find]);
    else if (holes(find) !== holes(replace)) missed.push(["changes an expression", find]);
    else if (/[\u2014\u2192\u00b7]/.test(replace) && !/[\u2014\u2192\u00b7]/.test(find))
      missed.push(["forbidden character", find]);
    else text = text.slice(0, at) + replace + text.slice(at + find.length);
  }
  if (!dry) {
    if (readFileSync(path, "utf8") !== source)
      throw new Error(`${name}: the file changed meanwhile`);
    writeFileSync(path, text);
  }
  console.log(
    `${name}: ${answer.changes.length - missed.length} changes, ${missed.length} left out, ${answer.questions.length} questions, ${used()}% used`,
  );
  for (const [why, find] of missed)
    console.log(`   ${why}: ${find.slice(0, 110).replace(/\s+/g, " ")}`);
  for (const q of answer.questions) console.log(`   ? ${q}`);
}

const queue = [...names];
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) {
      if (used() >= cap) {
        console.log(
          `stopped at ${used()}% of the weekly allowance; left: ${queue.splice(0).join(", ")}`,
        );
        return;
      }
      const name = queue.shift();
      await rewrite(name).catch((e) => console.log(`FAILED ${e.message}`));
    }
  }),
);

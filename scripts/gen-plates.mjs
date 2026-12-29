// Generates missing reference plates with Codex's image tool. Usage: node scripts/gen-plates.mjs [kind] [concurrency] [perSession]
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { PLATES } from "../assets-src/plates.manifest.mjs";
const kind = process.argv[2] && process.argv[2] !== "all" ? process.argv[2] : null;
const conc = Number(process.argv[3] ?? 4),
  per = Number(process.argv[4] ?? 4);
const path = (p) => `assets-src/plates/${p.kind}/${p.id}.png`;
const have = (p) => existsSync(path(p)) && statSync(path(p)).size > 100_000;
let todo = PLATES.filter((p) => (!kind || p.kind === kind) && !have(p));
console.log(`${todo.length} plates to generate`);
const groups = [];
for (let i = 0; i < todo.length; i += per) groups.push(todo.slice(i, i + per));
mkdirSync("assets-src/plates/logs", { recursive: true });
const run = (g0) =>
  new Promise((res) => {
    const g = g0.filter((p) => !have(p));
    if (!g.length) return res();
    const prompt =
      `Use your built-in image generation tool to create ${g.length} separate images, one tool call per image. Generate exactly what each prompt says. After each one, copy the original PNG unchanged into the current working directory at the given relative path (overwrite if present). Do not edit, crop or post-process. Do nothing else, and create no other files.\n\n` +
      g
        .map((p, i) => `IMAGE ${i + 1}\nPath: ${path(p)}\nSize: ${p.size}\nPrompt: ${p.prompt}`)
        .join("\n\n") +
      `\n\nReply with only the list of saved paths.`;
    const c = spawn(
      "codex",
      [
        "exec",
        "--skip-git-repo-check",
        "-m",
        "gpt-6.3-astra",
        "--effort",
        "low",
        "--service-tier",
        "default",
        "-s",
        "workspace-write",
        "--json",
        "-",
      ],
      { stdio: ["pipe", "pipe", "pipe"], shell: true },
    );
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.stdin.end(prompt);
    const t = setTimeout(() => c.kill(), 15 * 60_000);
    c.on("close", (code) => {
      clearTimeout(t);
      writeFileSync(`assets-src/plates/logs/${g[0].id}.jsonl`, out);
      console.log(
        `${code === 0 ? "ok" : "exit " + code}: ${g.map((p) => `${p.id}${have(p) ? "" : "(MISSING)"}`).join(", ")}`,
      );
      res();
    });
  });
const q = [...groups];
await Promise.all(
  Array.from({ length: conc }, async () => {
    while (q.length) await run(q.shift());
  }),
);
console.log(
  "done; missing:",
  PLATES.filter((p) => (!kind || p.kind === kind) && !have(p))
    .map((p) => p.id)
    .join(" ") || "none",
);

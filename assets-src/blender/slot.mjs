// Runs one heavy job (Blender, large bakes) at a time per slot, so parallel builds do not starve each other.
// Usage: node assets-src/blender/slot.mjs [--limit seconds] [--slots 4] -- <command> [args...]
// The job and everything it started end when the limit is reached.
import { spawn, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cut = process.argv.indexOf("--");
if (cut < 0) {
  console.error("slot: put -- before the command");
  process.exit(2);
}
const options = process.argv.slice(2, cut);
const [command, ...args] = process.argv.slice(cut + 1);
const option = (name, fallback) => {
  const i = options.indexOf(`--${name}`);
  return i < 0 ? fallback : Number(options[i + 1]);
};
// Seconds. Nobody means four of them.
const asks = option("limit", 480);
const limit = asks < 30 ? 900 : Math.min(asks, 1500);
const slots = option("slots", 4);
const folder = join(tmpdir(), "waterline-slots");
mkdirSync(folder, { recursive: true });

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

function take() {
  for (let i = 0; i < slots; i++) {
    const file = join(folder, `slot-${i}`);
    try {
      const f = openSync(file, "wx");
      writeSync(f, JSON.stringify({ pid: process.pid, until: Date.now() + (limit + 30) * 1000 }));
      closeSync(f);
      return file;
    } catch {
      try {
        const held = JSON.parse(readFileSync(file, "utf8"));
        if (!alive(held.pid) || Date.now() > held.until) rmSync(file, { force: true });
      } catch {
        // Being written or removed right now; the next round sees it.
      }
    }
  }
  return null;
}

const asked = Date.now();
let mine = take();
while (!mine) {
  await new Promise((r) => setTimeout(r, 700 + Math.random() * 900));
  mine = take();
}
const waited = Math.round((Date.now() - asked) / 1000);
if (waited > 2) console.error(`slot: waited ${waited} s`);
const free = () => rmSync(mine, { force: true });
process.on("exit", free);

const child = spawn(command, args, { stdio: "inherit", windowsHide: true });
const end = () => {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
  else child.kill("SIGKILL");
};
const timer = setTimeout(() => {
  console.error(`slot: stopped after ${limit} s`);
  end();
}, limit * 1000);
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => (end(), process.exit(130)));
child.on("error", (e) => {
  console.error(`slot: ${e.message}`);
  process.exit(127);
});
child.on("exit", (code) => {
  clearTimeout(timer);
  process.exit(code ?? 1);
});

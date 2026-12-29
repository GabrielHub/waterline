import { loadEnv } from "vite";
import { build } from "esbuild";
import { hash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";

// Vite cleans dist on each build. Separate the client before writing the Worker.
const files = await readdir("dist");
await mkdir("dist/client");
for (const file of files) await rename("dist/" + file, "dist/client/" + file);

// Store packed GLBs in R2 so the deployment fits the 256 MiB archive limit.
// A local preview can serve them directly from the filesystem.
const models = {};
if (!process.argv.includes("--local")) {
  const dir = "site-models.local";
  await mkdir(dir, { recursive: true });
  for (const file of await readdir("dist/client/assets", { recursive: true })) {
    if (!file.endsWith(".glb")) continue;
    const url = "/assets/" + file.replaceAll("\\", "/");
    const path = "dist/client" + url;
    const key = hash("sha256", await readFile(path));
    models[url] = key;
    await rename(path, dir + "/" + key);
  }
  await writeFile(dir + "/index.json", JSON.stringify(models));
}

// Sites serves files in dist/client directly. Send the same shell for routes handled by React.
await build({
  entryPoints: ["worker/index.ts"],
  outfile: "dist/server/index.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  define: {
    __MODELS__: JSON.stringify(models),
    __APP_HTML__: JSON.stringify(await readFile("dist/client/index.html", "utf8")),
    "import.meta.env.VITE_CLAUDE": JSON.stringify(
      loadEnv("sites", process.cwd()).VITE_CLAUDE ?? "",
    ),
  },
});
await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");

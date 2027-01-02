import { appendFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins, type Plugin } from "vite-plus";

/** Packs the 3D models in the finished build. The ones in public/assets stay as Blender wrote them. */
const packModels = (): Plugin => {
  let out = "";
  return {
    name: "waterline-pack-models",
    apply: "build",
    configResolved(config) {
      out = resolve(config.root, config.build.outDir, "assets");
    },
    async closeBundle() {
      const { packFolder } = await import("./scripts/pack-models.ts");
      const { files, from, to } = await packFolder(out);
      const mb = (n: number) => `${(n / 1e6).toFixed(0)} MB`;
      this.info(`${files} models packed, ${mb(from)} became ${mb(to)}`);
    },
  };
};

const LICENCES = "licences.txt";

/** Vite lists the licences of the bundled scripts. What reaches the build through the stylesheet is added here. */
const styleLicences = (): Plugin => {
  let file = "";
  return {
    name: "waterline-style-licences",
    apply: "build",
    configResolved(config) {
      file = resolve(config.root, config.build.outDir, LICENCES);
    },
    async closeBundle() {
      for (const name of [
        "@fontsource-variable/mona-sans",
        "@fontsource-variable/besley",
        "tailwindcss",
      ]) {
        const text = await readFile(resolve("node_modules", name, "LICENSE"), "utf8");
        await appendFile(file, `\n## ${name}\n\n${text.trim()}\n`);
      }
    },
  };
};

// https://vite.dev/config/
export default defineConfig({
  fmt: {
    ignorePatterns: ["src/data/kb/**", "research/**", "assets-src/**", "public/**", "drizzle/**"],
  },
  lint: {
    ignorePatterns: ["assets-src/**", "research/**", "public/**", "drizzle/**", "scripts/**"],
    plugins: ["react", "typescript", "oxc"],
    rules: {
      "react/rules-of-hooks": "error",
      "react/only-export-components": [
        "warn",
        {
          allowConstantExport: true,
        },
      ],
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: "vite-plus",
        specifier: "vite-plus/oxlint-plugin",
      },
    ],
  },
  plugins: lazyPlugins(() => [react(), tailwindcss(), packModels(), styleLicences()]),
  server: { watch: { ignored: ["**/assets-src/**", "**/research/**", "**/public/assets/**"] } },
  build: {
    chunkSizeWarningLimit: 1200,
    license: { fileName: LICENCES },
    // The first versions with light-dark(). Rewritten for older ones, a light text on a photo turns dark.
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5", "ios17.5"],
  },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "worker/**/*.test.ts"],
    // The planner works through the whole library, which takes a while on a busy computer.
    testTimeout: 20_000,
  },
});

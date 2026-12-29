import { defineConfig } from "vite-plus";

/** Dev server for the simulator lab alone: no hot reload, so other edits do not restart a running scene. */
export default defineConfig({
  root: new URL("..", import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"),
  cacheDir: "node_modules/.vite-lab",
  server: {
    port: 5230,
    strictPort: true,
    hmr: false,
    watch: { ignored: ["**/assets-src/**", "**/research/**", "**/public/**", "**/worker/**"] },
  },
  optimizeDeps: { entries: ["lab/sim.html"] },
});

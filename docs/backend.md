# Waterline on ChatGPT Sites

The Sites build serves the app and its API on one origin. The Worker handles React routes and the API. Sites serves the files in `dist/client`, including the textures and licences. The Worker entry point is `dist/server/index.js`. To keep the archive under 256 MiB, the Worker serves packed 3D models from R2 at the same paths. The public build answers questions on the device.

## Run the complete app locally

Use the repository's Node and pnpm versions through Vite+.

```sh
vp install
pnpm run db:local
pnpm run preview:sites
```

Wrangler uses a local D1 database under `.wrangler`. The preview command rebuilds with local models each time. For a quick frontend-only session use `vp dev`. The ordinary `vp build` creates a static app with full-length links.

## Deploy

Publish this checkout to the project identified by `.openai/hosting.json` with ChatGPT Sites. Use `pnpm run build` (the Sites build helper runs it), then package the project with the Sites workflow. It includes the client, Worker and Drizzle migration history. Sites provisions the `DB` and `BUCKET` bindings and applies new migrations. The database ID in `wrangler.jsonc` is only for local previews.

The build writes packed models and an index to the ignored `site-models.local/` directory. The Worker maps each model URL to the SHA-256 of its packed bytes. Existing models persist across deployments. For the first release or changed models, configure a temporary Sites secret named `MODEL_UPLOAD_TOKEN` before deployment. Run `node scripts/upload-models.mjs https://your-site.chatgpt.site` from that build directory’s project root and pass the same value on stdin. The uploader skips matching files. R2 checks each upload against the build’s expected digest. Remove the secret and redeploy the same version to disable writes. An empty line instead of the token verifies existing files without uploading.

For schema changes edit `db/schema.ts`, run `pnpm run db:generate`, inspect and commit the new SQL and metadata under `drizzle/`. Leave existing migrations unchanged. Apply locally and check the share flow before publishing.

## What goes to the server

Full links and codes contain the plan and can be decoded locally. **Make a short link** sends the encoded plan to the Worker. This includes the tank name and any costs in the plan. Water test history, completed tasks and the diary stay out of the code. D1 keeps a public snapshot indefinitely. Anyone with the code can open a copy. Editing the original tank leaves the snapshot unchanged.

| Request                                         | Result                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /api/status`                               | Whether Claude is enabled and configured                                                    |
| `POST /api/share` with `{"tank":"<full code>"}` | A stable short code for a valid design                                                      |
| `GET /api/share?code=<short code>`              | The full code in the `tank` field, or HTTP 404                                              |
| `POST /api/ask`                                 | HTTP 503 when disabled, otherwise newline-delimited events defined in `src/advisor/wire.ts` |

Writes are limited to 20 per network address per hour for each feature. The daily limits across all visitors are 2,000 shares and 300 questions. The Worker records a digest of the address and a timestamp. It clears entries older than a day when processing the next valid write. HTTP 429 includes a retry interval. Full-length links keep working if the service is unavailable.

## Optional Claude answers

The default build excludes the Claude SDK and lookup library from the Worker. It sends no questions to the server. To enable Claude in a future deployment, set `VITE_CLAUDE=true` for the build and configure `ANTHROPIC_API_KEY` as a Sites runtime secret. Keep the key out of client variables and source control. Check the model, usage limits and data disclosures before enabling public access. Rebuild with the flag unset to disable the feature.

When enabled, the app checks `/api/status` before posting. The Worker runs the existing library tools directly. Claude receives the question, up to four previous exchanges and information about the tank and recent tests. The Worker stores no questions or answers. Keep the disclosures in `src/copy/ask.ts` and `src/copy/method.ts` in sync with `worker/lib/prompt.ts`. The app falls back to its built-in answer on errors.

Run `vp test run` to exercise the API against SQLite with the actual migrations. The Claude tests use simulated responses.

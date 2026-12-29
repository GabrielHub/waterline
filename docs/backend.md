# Optional backend

Waterline works without a server. The backend adds two things:

- **Answers from Claude.** Ask sends the question and the tank to Convex. Claude writes the answer there, using the same rules, models and library as the app. The built-in engine takes over whenever anything fails. When animals may be in danger, or Claude says nothing for five seconds, its answer is shown while the app waits for Claude’s.
- **Short codes for shared tanks.** Two web addresses store and read them. The app does not use them yet, see "Short share codes" below.

You need a Convex account and a key for the Claude API. The key is stored in Convex and never reaches the browser.

## Switch it on

Run these in the project folder. `vp exec convex` runs the version of the Convex CLI that the project already has.

1. Start a development deployment. The first run asks you to sign in and to create a project. It writes the deployment's addresses to `.env.local`, which git ignores, and uploads the functions.

   ```
   vp exec convex dev
   ```

   Leave it running while you change files in `convex/`. Add `--once` to upload a single time.

2. Create a key in the [Claude Console](https://platform.claude.com/settings/keys). Set a monthly spend limit there as well.

3. Give the key to Convex. Without a value on the command line, it asks for one, which keeps the key out of your shell history.

   ```
   vp exec convex env set ANTHROPIC_API_KEY
   ```

4. Check that it is ready. Use the address from `VITE_CONVEX_SITE_URL` in `.env.local`. The reply should be `{"ask":true}`.

   ```
   curl https://your-deployment.convex.site/status
   ```

5. Restart `vp dev` so that it reads `.env.local`, then ask a question. Answers from Claude are marked as such under the answer.

## Go live

1. Upload the functions to the production deployment, and set the key there too. Development and production do not share settings.

   ```
   vp exec convex deploy
   vp exec convex env set ANTHROPIC_API_KEY --prod
   ```

2. Allow only your own site to call the backend from a browser. Without this, any site can.

   ```
   vp exec convex env set APP_ORIGIN https://your-site.example --prod
   ```

3. Build the app with `VITE_CONVEX_URL` set to the address of the production deployment, the one that ends in `.convex.cloud`. With a custom domain for web requests, set `VITE_CONVEX_SITE_URL` as well.

To switch Claude off again, remove the key with `vp exec convex env remove ANTHROPIC_API_KEY --prod`. The app goes back to its built-in answers by itself.

## Model, data and cost

- The model is Claude Opus 5.6 (`claude-opus-5-6`), set in `convex/ask.ts`. It costs $4 per million input tokens and $20 per million output tokens (December 2026).
- Opus 5.6 needs an organisation that allows Anthropic to keep data for 30 days. If yours has zero data retention, change the model to `claude-opus-5-5`.
- Refusal fallbacks are on. If a safety check declines a harmless question, for example one about fish medicine, another Claude model answers it in the same request, at that model's price. Remove `fallbacks` and `betas` in `convex/ask.ts` to turn this off.
- Expect about 2 to 6 cents per question. This is an estimate from the size of the prompts, not a measurement. The Claude Console shows the real figure.
- A question sends Claude the text of the question, up to four earlier questions with their answers, the tank's size, water, equipment, animals and plants, the last five water tests, and the experience and time the reader entered. The name of the tank and notes on water tests are not sent to Claude.
- Convex stores no questions and no answers.
- While `VITE_CONVEX_URL` is set, the app says what is sent beside the question box, in the footer and on How Waterline works. Keep `sent` in `src/copy/ask.ts` and `src/copy/method.ts` in step with this list.

## Limits

| What                          | Limit             | Where to change it    |
| ----------------------------- | ----------------- | --------------------- |
| Questions per client          | 20 an hour        | `convex/limits.ts`    |
| Questions from everyone       | 300 a day         | `convex/limits.ts`    |
| New share codes per client    | 20 an hour        | `convex/limits.ts`    |
| New share codes from everyone | 2,000 a day       | `convex/limits.ts`    |
| Length of a question          | 600 characters    | `src/advisor/wire.ts` |
| Size of a request             | 50,000 characters | `convex/ask.ts`       |
| Lookups per question          | 6 rounds          | `convex/ask.ts`       |

Clients are told apart by a digest of their network address, which is deleted a day or two later. People who share a connection share a limit. When a limit is reached, the app shows its built-in answer.

## Addresses

All of them are on the `.convex.site` address. Errors come as `{"error":"code"}`.

| Request                    | Body                                  | Reply                                                |
| -------------------------- | ------------------------------------- | ---------------------------------------------------- |
| `GET /status`              |                                       | `{"ask": true}` when a key is set                    |
| `POST /ask`                | `AskRequest` in `src/advisor/wire.ts` | One `AskEvent` as JSON per line, while Claude writes |
| `POST /share`              | `{"tank": "<long code>"}`             | `{"code": "k3v9m2xq"}`                               |
| `GET /share?code=k3v9m2xq` |                                       | `{"tank": "<long code>"}`, or 404                    |

### Short share codes

The long code is what `encodeDesign` in `src/domain/share.ts` returns. The same tank always gets the same short code, and codes do not expire. The backend keeps only codes that `decodeDesign` accepts. To use short links in the app, post the long code, share the short one, and look it up on the shared tank page before decoding.

## How it fits together

| File                                | Job                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `convex/http.ts`                    | Routes, share codes, status                                             |
| `convex/ask.ts`                     | Checks a question, talks to Claude and streams the answer               |
| `convex/library.ts`                 | Runs one tool over the tank, in Node because of the size of the library |
| `convex/lib/tools.ts`, `toolkit.ts` | What Claude can look up, and the domain functions behind it             |
| `convex/lib/prompt.ts`              | Instructions for Claude, and the tank as text                           |
| `convex/limits.ts`, `crons.ts`      | Limits and their daily clean-up                                         |
| `src/advisor/remote.ts`             | The app's side: asks, reads the stream, falls back                      |
| `src/advisor/written.ts`            | Reads the plain form that Claude answers in, and writes earlier answers |

The buttons and figures beside an answer always come from the built-in engine. They are left out when Claude reaches another verdict. How urgent an answer is, its steps and its headings are Claude's own, and only the levels and headings listed in `src/advisor/written.ts` are accepted. Sources are shown only for records that Claude was given while answering.

After a change to the rules or the library, run `vp exec convex deploy` again. The backend has its own copy of both.

## What has been tested

Tested on a computer without a Convex account:

- The functions, limits and share codes with `convex-test`, and the whole path from the app through `/ask` and back, with a stand-in for the Claude API.
- The size of the bundles, built with the options that the Convex CLI uses: 2.5 MB for Convex's own runtime and 5.3 MB for Node.

Not tested, because it needs an account and a key:

- Uploading to a real deployment, streaming through Convex's servers, and the network address that the limit relies on.
- Answers from the real model: quality, speed and cost.

The files in `convex/_generated` came from the Convex CLI without a deployment (`convex codegen` with its internal `--system-udfs` option). The first `convex dev` writes them again.

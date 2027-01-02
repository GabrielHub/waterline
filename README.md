# Waterline

[Open Waterline on ChatGPT Sites](https://waterline.gabriel-ong812792.chatgpt.site)

Waterline helps you plan and run a freshwater aquarium. Answer a few questions and it models your tank: size, water, soil, equipment, animals, plants, budget and time. Then you can walk around the tank in 3D, decorate it, and ask what would happen if you added something.

## What is in it

- **Tank**: a 3D simulator with moving water, light through the surface, swimming animals and a room around it. Decorate with plants, stone, wood and the hides and ornaments that shops sell, change the stand, the room and the light, then look around, dive in or follow a fish.
- **Set up**: a questionnaire for a new tank or one you already have. It ends with up to three complete plans, or with a check-up.
- **Stock**: a stocking calculator with three methods, filter and plant settings, advice per animal, suggestions that fit, and a share link or code.
- **Plan**: a shopping list with real products as examples, costs, water tests, a forecast of ammonia, nitrite and nitrate, and jobs that can go into your calendar. All of that prints. A diary keeps your own notes in one timeline with the water tests and finished jobs.
- **Ask**: questions in plain language about your own tank. The answers come from the rules and the library below, on the device, and need no account.
- **Library**: 1,240 animals, 242 plants, 100 materials, 128 kinds of equipment, 330 products, 158 health problems and algae, 70 guides and 344 terms, with sources. It says how an animal breeds and whether pet shops sell it, what a medicine treats and harms, and which plants in the shop are house plants that drown.
- **Tools**: calculators for volume, water changes, temperature, dosing, substrate, weight, glass, running costs and more.

Tanks are saved in the browser on the device. On ChatGPT Sites, choosing **Make a short link** saves a public copy of that plan on the server. Full-length codes and built-in answers work on the device.

For a densely planted tank, choose **Set up → Substrate → Walstad method**. The plan includes a soil layer under sand, fast-growing plants, a light animal load and a filter. Search the Library for _Ecology of the Planted Aquarium_ or ask about your own tank. See [how Waterline uses Diana Walstad’s work](docs/walstad.md) for the sources and limits of the estimates.

## Run it

You need [Vite+](https://viteplus.dev) (`vp`), which also provides Node and pnpm.

```sh
vp install
vp dev        # http://localhost:5173
vp check      # formatting, lint and types
vp test run   # unit tests
vp build      # writes dist/
vp preview    # serves dist/ at http://localhost:4173
```

For the full ChatGPT Sites build with a Worker and D1, run `pnpm run build`. See [backend setup and deployment](docs/backend.md) for a local preview and migrations.

The `vp build` output in `dist/` can go on any static web host. The host has to answer addresses it does not know, such as `/plan`, with `index.html`, or a reload there ends in an error. The build also writes `dist/licences.txt` with the licences of the font and the libraries in it. Keep that file with the rest.

Restart `vp dev` after new files arrive in `public/assets`.

The repository is about 1.2 GB, because the models and textures are in it. `assets-src/plates` (about 490 MB) is only needed to build the models again.

## How it is built

| Folder                | What it holds                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `src/domain`          | The rules: stocking, compatibility, water chemistry, budget, schedule, recommendations. No interface code. |
| `src/data`            | The library (`kb/*.json`), its schema, how pages load it in parts, and the search.                         |
| `src/advisor`         | Understands a question and answers it from the rules and the library.                                      |
| `src/sim`             | The simulator: a renderer on plain three.js, water, light, animal behaviour, camera.                       |
| `src/pages`, `src/ui` | The app's pages and shared components.                                                                     |
| `src/copy`            | Every sentence the app shows.                                                                              |
| `worker`, `db`        | ChatGPT Sites Worker and D1 storage for short share codes. See [docs/backend.md](docs/backend.md).         |
| `research`            | The collected records and the independent fact-check they went through.                                    |
| `assets-src`          | Blender scripts that build the 3D models.                                                                  |
| `public/assets`       | The finished models, textures and pictures.                                                                |

The design rules are in [docs/design.md](docs/design.md), the architecture in [docs/architecture.md](docs/architecture.md), the voice of the texts in [docs/voice.md](docs/voice.md) and the rules for 3D files in [docs/assets.md](docs/assets.md).

### Library

`research/out` holds the records, `research/verification` the corrections and `research/wording.json` the last edits to the words. After a change there, run `node scripts/build-kb.ts`. It writes `src/data/kb`: one file with the records of each kind and one with their long texts, which only some pages load.

### 3D models

The scripts in `assets-src/blender` need Blender 5.2 and run without its window. After a change to a model, run

```sh
python scripts/check-models.py   # finds damaged or inside-out models
node scripts/index-rooms.mjs     # lists the rooms after one was added or renamed
python scripts/lite-assets.py    # writes the lighter copies for phones and for every room
```

The catalogue pictures of plants, stone, wood and ornaments come from `assets-src/blender/cutouts.py`. Its first lines say how to run it. The scripts write their test pictures to `assets-src/renders`, which is not part of the repository and can grow to several gigabytes.

`lab/sim.html` opens the simulator on its own on the development server.

While the app runs, `node scripts/check-entries.mjs http://localhost:5173` opens the pages of the library and names those whose large picture is missing.

## Limits

The app needs a browser from about May 2024 or later with WebGL 2. It has been tested in Chrome only.

The first visit to the tank downloads about 50 MB on a computer and 30 MB on a phone, nearly all of it models and textures. If the browser is set to save data, the tank is a drawing until the visitor asks for the 3D view. Not every browser passes that setting on.

Ask reads questions with a small model that was trained on example questions. In a test with 367 questions it had not seen, it got 72% right, asked back on 10% and got 12% wrong. The rest it could not place.

The numbers are estimates for planning. Trust a water test and the behaviour of your animals over anything the app says, and ask a vet about a sick animal. Check local law before you buy: some species in the library are restricted in some places.

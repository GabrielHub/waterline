# Asset contract

All meshes are built by headless Blender 5.2 (`"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --factory-startup --python <script> -- <args>`)
from scripts in `assets-src/blender/`. Everything must be reproducible from those scripts. Texture sources are the reference plates in
`assets-src/plates/{fish,plants,materials}/*.png` (listed in `assets-src/plates.manifest.mjs`). System Python 3.13 has numpy, scipy, scikit-image, Pillow.
Shipped files go in `public/assets/`. Textures ship as WebP (quality 88-92). GLB files must be self-contained unless stated otherwise.
Coordinates below are the FINAL glTF frame (Y up). Units are metres unless stated otherwise.

The bar is photorealism. Judge every asset by rendering it in Cycles (OptiX, RTX 5090) in water-like top light and by looking at the picture.

## Materials `public/assets/materials/<id>/{albedo,normal,orm}.webp` + `thumb.webp` (256 px) + `flat.webp` (512 px albedo for pages, written by `node scripts/flat-textures.mjs`)

1024 px, seamless. Normal maps are OpenGL (+Y). ORM = R occlusion, G roughness, B metalness.
`public/assets/materials/index.json`: array of
`{ "id", "name", "category": "wood"|"stone"|"metal"|"wall"|"floor"|"fabric"|"ceramic"|"substrate", "metersPerTile", "normalScale", "clearcoat", "swatch": "#rrggbb" }`

## Fish `public/assets/fish/<id>.glb` and cutout `public/assets/fish/<id>.webp`

- Two meshes, named `body` and `fins`, with materials of the same names. No armature: swimming is done in a vertex shader.
- Length is normalised: snout tip to tail tip = 1. Snout points to +X, back to +Y. Origin at the middle of the body on the midline.
- `body` is a closed, smooth, opaque skin (about 1,800 to 3,000 triangles incl. eyes). baseColor (RGB) + normal + ORM textures, 1024 px wide.
- `fins` are double-sided membranes (dorsal, anal, caudal, adipose, pelvic pair, pectoral pair, barbels/feelers) with an RGBA baseColor whose alpha is the real membrane translucency
  (clear membrane about 0.15-0.35, rays and pigment up to 1). Colour is decontaminated from the plate's grey background. About 600 to 1,500 triangles.
- Vertex colours COLOR_0 (linear, float or 16-bit) carry animation data on BOTH meshes:
  R = position along the body, 0 at the snout to 1 at the tail tip.
  G = fin flexibility, 0 at the fin root (and everywhere on the body) to 1 at the free edge.
  B = part id / 10: 0 body, 1 eye, 2 dorsal, 3 anal, 4 caudal, 5 adipose, 6 pelvic left, 7 pelvic right, 8 pectoral left, 9 pectoral right, 10 barbel or feeler.
  A = 1.
- Cutout: transparent-background side view facing left, tightly cropped, 720 px wide, premultiply-safe edges.
- `public/assets/fish/index.json`: array of `{ "id", "aspect": width/height of cutout, "bodyHeight": max body height as a fraction of length, "bodyWidth": max body width as a fraction of length, "eye": [x, y, r] }`.

## Critters `public/assets/critters/<id>.glb`

Shrimp, snails, crab, crayfish, frog, axolotl. Same frame and length normalisation as fish (snout +X, up +Y). Origin at the contact plane with the ground (y = 0) under the body centre.
COLOR_0: R along body, G limb flexibility (0 root to 1 tip), B part id / 10 (0 body or shell, 1 eye, 2 walking leg, 3 swimmeret or gill, 4 tail, 5 antenna, 6 claw, 7 soft foot or siphon, 8 soft rim of a ray), A = per-limb phase 0..1, for the rim of a ray its position from front to back. A model has length 1 from snout to tail tip. Turtles are listed by their shell, so `wholeLengthCm` in `src/domain/size.ts` works out the rest. `index.json` as for fish.

## Plants `public/assets/plants/<id>.glb`

- Real size in metres at typical aquarium size, origin at the base on the substrate, +Y up. Floating plants: origin at the water line, roots hang to -Y.
- Meshes named `v0`, `v1`, `v2` (three different natural variants) and `v0_lod1`, `v1_lod1`, `v2_lod1`. Up to 7,000 triangles each for LOD0, up to 1,400 for LOD1.
- Real curved leaf geometry (bend, twist, cupping, wavy edges), not flat crossed cards. Leaf outline from alpha-tested texture, or from geometry.
- One material `leaf` (baseColor RGBA, normal, ORM), optionally a second `stem`. Double sided.
- COLOR_0: R = sway weight (0 at the base, 1 at the top or tip), G = random phase per leaf or stem, B = ambient occlusion inside the clump, A = 1.
- `index.json`: `{ "id", "height": m, "spread": m, "kind": "rosette"|"stem"|"carpet"|"epiphyte"|"moss"|"floating", "covers": [knowledge-base plant names or genera this model represents] }`.

## Hardscape and decor `public/assets/hardscape/<id>.glb`, `public/assets/decor/<id>.glb`

- Real size in metres, origin at the base centre, base slightly below y = 0 so it can sit in the substrate. Mesh `lod0` up to 14,000 triangles, `lod1` up to 2,500.
- One material with baked baseColor, normal and ORM (AO in R) at 2048 px (1024 px for small items).
- `index.json`: `{ "id", "name", "category", "size": [x, y, z], "materialNote", "affectsWater": "raises"|"neutral"|"lowers", "colliders": [[x, y, z, r], ...] }`. 4 to 14 spheres that approximate the solid volume, for fish avoidance and water flow.
- Same rules for `public/assets/equipment/<id>.glb`.
- An ornament that does not stand on the bed has a `mount`, like equipment: `"glass"` hangs by a suction cup and `"surface"` floats. `waterY` is the height of the model that belongs at the water line.
- A new ornament also needs a line in `src/domain/pieces.ts` with its volume, its widest opening and its price, and a catalogue picture (`thumb`, `aspect`, `crest` from `assets-src/blender/cutouts.py --index`).

## Pictures for the pages `public/assets/devices/<id>.webp`, `public/assets/heaps/<material id>.webp`

- Rendered by `assets-src/blender/equipment/shots.py` (whole devices, lit from behind) and `assets-src/blender/materials/heaps.py` (one heap for each substrate, all 12.4 cm wide, grain size from materials.json). `python assets-src/blender/pictures.py` then trims them and writes `deviceSizes.json` and `heapColours.json` in src/ui/figures.
- A new substrate needs a line in `STUFF`, a new kind of device a line in `SHOTS` and in src/ui/figures/devices.ts. The test beside it finds what is missing.

## Pictures for the drawn tank

- Plants, stones, wood and ornaments are the cut-outs named `thumb` in the index of each folder. `python assets-src/blender/cutouts.py --outline` measures them again after a change: `foot` says where a plant leaves the ground, `crest` how high a stone is from left to right. The drawing stands things on the bed and on each other with these.
- Equipment has pictures seen straight on and from the side, to scale and without its cable, in src/ui/cutaway/devices. `LIMIT=1200 bash assets-src/blender/equipment/run.sh section [ids]` renders them, `python assets-src/blender/equipment/section.py --index` trims them and writes `devices.json` beside the folder. A new device that stands in a tank needs its id in `IDS`.

## Rooms `public/assets/rooms/<id>/`

- `room.glb`: geometry with two UV sets. TEXCOORD_0 is for tiling materials in metres (1 UV unit = 1 metre); TEXCOORD_1 is a single non-overlapping lightmap atlas for the whole room.
  Material names are `mat:<material id>` for shared tiling materials (textures are NOT embedded; the app applies them), or `own:<name>` with embedded textures or plain factors for unique things.
  Up to 220,000 triangles. Merge meshes per material.
- The tank stands at the world origin: y = 0 is the TOP of the stand (the underside of the tank). The floor is at y = -0.75. +Z points from the tank towards the viewer. The wall or view behind the tank is at about z = -0.6.
  Leave the box x in [-1.2, 1.2], y in [-0.75, 1.1], z in [-0.45, 2.6] empty: the app draws the stand, tank and lamp there. The viewer stands at about (0, 0.45, 1.6) and can orbit through x in [-2, 2], z in [0.6, 3].
- `day.webp`, `evening.webp`, `glow.webp`: 4096 px lightmaps holding diffuse irradiance only (no albedo), for daylight, evening lamp light, and light from the tank lamp alone (a 1.0 x 0.3 m panel at y = 0.62 shining down, plus the glow through a water box below it).
  Encoding: value = (irradiance / 8) ^ (1 / 2.2), 8-bit. Denoised (OptiX/OIDN), padded islands.
- `env-day.webp`, `env-evening.webp`: 2048x1024 equirectangular panoramas rendered from (0, 0.25, 0.4), same encoding, no tank or stand in shot. Used for reflections and refraction in glass.
- `thumb.webp`: 640x400 beauty render of the room with a placeholder tank.
- `room.json`: `{ "id", "name", "description", "sunDirection": [x, y, z], "keyColour": "#rrggbb", "standSuggestion": material id }`.

# Fish pipeline

Turns one lateral plate (`assets-src/plates/fish/<id>.png`, facing left on mid grey) plus one annotation file
(`assets-src/blender/fish/<id>.json`) into `public/assets/fish/<id>.glb`, the cutout `<id>.webp` and the `index.json` entry of `docs/assets.md`.

```
cd assets-src/blender/fish
python annotate.py grid <id>                 # plate with a pixel grid, plus a 2.4x head crop: read coordinates from these
python annotate.py crop <id> x0 y0 x1 y1 3   # any other region, 3x
#   write <id>.json
python annotate.py overlay <id>              # outline, eye, gill, mouth, coloured fin parts: LOOK at it before building
python prep.py <id> && python quick.py <id>  # seconds, CPU only: iterate here (renders/fish/<id>/quick.jpg)
sh all.sh 4 <id> <id> ...                    # the same for many fish, 4 at a time
python make.py <id> [<id> ...]               # final: prep -> Blender export -> GLB check -> cutout, index -> Cycles sheet
```

`make.py` options: `--no-preview`, `--preview-only`, `--prep-only`, `--views side,tq,front,rear,top,head,right,under,headtop`,
`--size 1000`, `--samples 40`, `--jobs 4` (parallel prep), `--device optix|cpu` (use `cpu` when many agents block the GPU).
All Blender calls of `make.py` go through the shared queue `../slot.mjs` (limit `FISH_LIMIT` seconds, default 480; `FISH_IN_SLOT=1` when the caller already holds a slot).
**Preview two or three fish per call** (`--preview-only --views tq,front,top --size 900 --samples 24`, about 1 to 2 minutes per fish on a busy GPU). A 12 fish call held the GPU for far too long, and once the card's memory is full a single view takes ten minutes. `quick.py` is enough for iterating.
Trial export without touching `public/`: set the environment variable `FISH_DEST` to an existing folder, for example `FISH_DEST=C:/some/folder python make.py <id> --no-preview`.
Everything intermediate is in `assets-src/renders/fish/<id>/`: `grid.jpg`, `head.jpg`, `overlay.jpg`, `sheet.jpg`, `view_*.png`, baked textures, `geo.npz`, `cutout.webp`.
The label of a grid line is printed to the right of (below) the line it belongs to.

| file | runs in | does |
|---|---|---|
| `annotate.py` | system Python | grids, crops, overlay |
| `prep.py` | system Python | matte, outline snapping, body loft, texture bake, fin un-compositing, atlas, fin meshes, cutout |
| `build_fish.py` | Blender | meshes, materials, GLB export |
| `preview.py` | Blender | re-imports the shipped GLB and renders it under tank light |
| `quick.py` | system Python | small software renderer working on the prep output, same views as `preview.py` |
| `make.py`, `sheet.py` | system Python | one command, contract check, index (locked read-modify-write), contact sheet |

### Worked examples
| body | copy from |
|---|---|
| slender tetra, danio, minnow | `cardinal-tetra`, `zebra-danio` |
| deep barb | `tiger-barb` |
| fin lying on the flank, painted out | `neon-tetra` (`inpaint`, `pectoral.from`, `noSnap`) |
| fins that touch in the plate | `rummynose-tetra` (`cuts`, seeds) |
| tall compressed body, filaments | `angelfish` |
| compressed body, thread feelers, generated pectorals | `dwarf-gourami` |
| flat belly, short barbels | `bronze-cory` |
| sucker, bristles, spread bottom fins | `bristlenose-pleco` |
| eel-like, barbels | `kuhli-loach` |
| no dorsal, long rippling anal fin, velvet skin | `black-ghost-knifefish` |
| egg-shaped goldfish, head growth, double tail | `goldfish-oranda` |
| the same without a dorsal fin | `lionhead-goldfish` |
| telescope eyes | `black-moor` (`eyeBulge` 1, a soft `growth` around the eye, `strokes` on the forehead) |
| eyes high on the head, sucker mouth | `chinese-algae-eater` (`strokes` on the crown, or the eye rings join up across it) |

All examples of the bottom fish (`bronze-cory`, `bristlenose-pleco`, `kuhli-loach`, `black-ghost-knifefish`, `glass-catfish`) are tuned and shipped, copy from them.

## Annotation file

Coordinates are plate pixels. Only the first five keys are required.

| key | meaning |
|---|---|
| `top`, `bottom` | Body outline from the snout tip to the end of the caudal peduncle, x increasing. **Both start with the same point: the foremost point of the closed mouth.** 20 to 28 points each. Leave out fins: where a fin root covers the outline, follow the body line under it. End where the tail rays begin (where the skin stops being solid). Points within `snap` px (12) of a free silhouette edge are pulled onto it (repeated three times). |
| `eye` | `[x, y, r]`, r = outer edge of the coloured eye including the dark ring. |
| `noSnap` | `{"top": [[x0,x1],...], "bottom": [...]}`: x ranges where the outline must not be pulled to the silhouette (clear fins crossing the edge make it jitter) |
| `outlineSmooth` | 0. Steadies the snapping with a running median (px, 9 is a good value): the free silhouette curls up where a fin begins, and without this the outline gets a small bump there. On steep foreheads (discus) snapping cannot reach the edge, so place those points exactly. |
| `profile` | Width seen from above: `slender`, `compressed`, `cyprinid`, `catfish`, `eel`, `globose`, `sucker`. Or give `widthProfile`: `[[u, fraction of the maximum half width], ...]`, u from 0 (snout) to 1 (end of the peduncle), starting with `[0,0]`. |
| `width` | Maximum body width / maximum body height. Tetra .58, barb .42 to .5, danio .62, angelfish .28, discus .27, hatchetfish .25, betta .6, corydoras .8, pleco 1.15, loach .75 to .9, goldfish .65, oranda .85, puffer .85, knifefish .3, arowana .42. |
| `gill` | Polyline along the rear edge of the gill cover, top to bottom. Gives the plate its raised edge and shadow, and places the pectoral fin. |
| `mouth` | Polyline from the snout tip back to the corner of the mouth. Makes the lips and the slit. |

### Cross section
Scalars or `[[u, value], ...]` curves along the body.

| key | default | meaning |
|---|---|---|
| `widest` | .5 | height of the widest point, 0 belly to 1 back. Flat-bellied fish: .2 to .3. Hatchetfish: .7. |
| `nTop`, `nBottom` | about 2 | superellipse exponent of the upper and lower half. 2 = ellipse, 1.5 = keel, 3 to 6 = boxy or flat. Corydoras and pleco belly: `nBottom` 4 to 6 with `widest` .25. |
| `peduncleTaper` | .07 | part of the body over which it thins to the tail fin |
| `flare` | .25 | how much of the outline flare at the tail root stays on the body (the rest goes to the fin) |
| `endBlend` | 0 | .03: the body ends as a knife edge inside the tail fin instead of a visible rim. Combine with `fins.caudal.rootSolid` `[a, b]` px (opaque up to a, clear from b on; `[6, 40]`, clear tails `[2, 22]`). |
| `endRound` | .30 | rounding of the body end in side view |
| `stations`, `sides` | 48, 28 | rings and sides; `2 * stations * sides + 200` triangles, budget 3,000 |

### Eyes, relief, skin
| key | default | meaning |
|---|---|---|
| `eyeBulge` | .32 | dome height / eye radius. Goldfish and puffers .45, plecos .5. |
| `eyeTilt` | `[0,0,0]` | added to the eye axis (x to the tail, y down, z outward): `[0,-.5,0]` turns the eyes up |
| `eyeLift`, `eyeRim` | .006, 1.04 | how far the dome base stands out of the skin (fraction of the eye radius), dome radius / `r` |
| `iris` | off | `{"color": "#cf2a1a", "sector": [15, 165], "ring": [.5, .9], "strength": .8}`: tints a sector of the iris (degrees, 90 = up; ring in eye radii) and keeps its texture, for marks the plate missed. Goes into the skin and the cutout (`lemon-tetra`). |
| `relax`, `snoutRelax` | .42, .55 | how strongly the plate is slid around the body and the snout to avoid stretching on surfaces seen edge-on. 0 = straight projection. Lower it if a pattern visibly drifts off its place. |
| `gillStep`, `lip`, `scaleRelief` | .0036, .0022, .00062 | heights as a fraction of the length. Large armoured or mirror scales: `scaleRelief` .001, `scaleSize` 18 to 24. Smooth catfish skin: `scaleRelief` .0003. |
| `headRelief` | .3 | relief factor in front of the gill cover (set 1 for scaleless fish) |
| `headSmooth` | 0 | 0 to 1: calms the relief on top and front of the head, where the plate is seen edge-on, and makes it a little rougher. Use .7 to 1 for scaleless heads (corydoras, loaches, catfish) whose forehead reflects the lamp like crumpled foil. |
| `skinNoise` | .0011 | pore and mucus relief on the head, breaks up lamp reflections |
| `growth` | `[]` | `[{"poly": [...], "raise": .012, "amp": .012, "size": 22}]` lumpy growth (oranda hood, nuchal hump detail). Every bump of the traced outline becomes a ridge right across the head, visible from the front: trace a smooth outline there and let `amp` make the lumps. For wens use `cells` instead of `amp`: solid cellular lumps of that size in px that also hold on the forehead and crown, with `bump` (height), `shade` (colour in the valleys), `side` (strength on the flanks), `edgeOn` (where the cells replace the plate), `warp` (.2 bends the cell walls) and `groove` (.26 widens the valleys). |
| `metal` | see `DEFAULTS` | reflective mask in ORM blue. `irid`: strength for saturated colours whose hue lies in `hue`; `silver`: strength for bright unsaturated skin. |
| `rough` | .32 | base roughness (velvet black fish .45) |
| `ridge`, `belly` | on | replaces the mirrored, stretched strip on the back and belly with flank detail. `{"strength": 0}` turns it off. `"quiet": [90, 190]` (px behind the snout) keeps scale detail off the chin and throat; without it some fish show a crumpled scar under the mouth in the front view. |
| `patches` | off | `[.35, .6]` (saturation range): measures scale detail inside each colour patch, for fish with hard patches of red on white. Without it `ridge` and `belly` copy the edge of a patch as grey flakes (`koi`). |
| `bleed`, `inset` | `smear`, 8 | How the skin continues past the outline, `inset` px inside it. `"mirror"` reflects the pattern across the edge instead of stretching the last pixels: use it for tall compressed fish and for stripes that reach the back (`discus`, `angelfish`), usually with `ridge` and `belly` at strength 0. |
| `backTint`, `bellyTint` | off | `{"color": "#d9cbb8", "from": .06, "to": .14, "strength": .7}` for undersides the plate cannot show (corydoras, plecos). `detail` (1): how much of the flank pattern stays in it, .2 for plain pale bellies. `until` `[u0, u1]`: fades out along the body (0 snout, 1 tail root), for a tint that should not reach the peduncle. |
| `rightWarp` | 4 | px of random warp on the right flank so the two sides are not identical. Lower it to 2 for crisp straight stripes. |
| `inpaint` | `[]` | `[{"poly": [...], "from": [dx, dy]}]` paints over a fin that lies on the flank, with skin detail from the offset |
| `gain`, `sat` | 1 | final colour correction |
| `sucker` | off | `{"at": x, "r": [rx, rz], "color": "#..", "lips": "#..", "height": .0065}` oral disc on the underside of plecos and otos (visible when they sit on the glass): lips, mouth slit, papillae in colour, normal and AO, a smooth pad in the mesh. `at - rx` must stay about 30 px behind the snout tip, else the pad shows from the front. |
| `tentacles` | off | snout bristles of male `bristlenose-pleco`: `{"roots": [[x, y, z, length], ...], "radius": [root, near the tip], "forks": 4, "curl": 1.05, "lift": .35, "forward": .5, "colors": [root, middle, tip]}`. Roots in plate px with z = distance from the midline, snapped to the skin and mirrored with small differences; blunt bent tubes, `forks` = how many of the longest ones branch. 6 triangles per segment and side (`segments` 4), taken from the fin budget. |
| `strokes` | `[]` | `[{"path": [[x, y, z], ...], "width": 40, "color": "#..", "soft": 2, "strength": 1, "wobble": 1}]` mirrored bands painted on the skin in space (z = distance from the midline in px, points snap to the skin). For markings on the snout and forehead that a side view cannot show: `zebra-pleco`, `black-ghost-knifefish`. Painted in order. |
| `glass` | off | glass-clear body, see `glass.py` and `glass-catfish`: RGBA body colour, `alphaMode` BLEND, spine, ribs and organ sac as inner geometry placed before the skin in the index order. Give the tail fin `"extAlpha": .55` so its root is not an opaque patch. The `sac` takes `taper`, `tilt` and `clear` (lower part clears up), a plain ellipsoid looks like an egg. |

### Fins
Everything outside the outline is split into connected parts and classified: touching the peduncle end = caudal; above = dorsal, small one behind it = adipose;
below, from the tail forward = anal, pelvic, pectoral. **If the anal fin touches the tail in the plate it is swallowed by it and every fin in front moves up one name (pelvic becomes anal)**: separate them with `cuts`. Check the colours in the overlay (dorsal red, anal green, caudal blue, adipose yellow, pelvic pink, pectoral cyan).

| key | meaning |
|---|---|
| `cuts` | `[[[x,y],[x,y],...], ...]` lines that separate parts that touch |
| `ignore` | points (drop that part) or polygons (drop that area). Drop nostril flaps and whiskers that stick out of the forehead, they become a second dorsal fin (`zebra-pleco`, `glass-catfish`). Also use it for fins the species does not have: the `black-ghost-knifefish` plate shows a dorsal and a pelvic fin, a real one has neither. Also for slivers left along the forehead or snout, which become a dark hairline in the front view (a stray `dorsal` piece with x > .4). |
| `erase`, `draw` | Correct the plate itself: `erase` is a list of polygons painted with background, `draw` adds a small missing fin (`poly`, `axis`, `color`, `tip`, `alpha`, `ray`, `rim`), for example the adipose fin of `silver-dollar`. A fleshy fin needs `ray` below 1 and `fins.adipose.floor` .8, else it shows wide see-through stripes. |
| `fins.<part>.seed` | `[x,y]` or a list of points: the parts at these points are this fin |
| `fins.<part>.poly` | take the foreground inside this polygon as this fin. With `"overBody": true` and `"root": [[x,y],[x,y]]` it may lie on the flank; also inpaint that area. |
| `fins.<part>.skip` | do not use this region of the plate |
| `fins.<part>.floor` / `gamma` / `gain` | membrane alpha: minimum .16, contrast .72, multiplier 1. `membrane` sets them for all fins. Velvety opaque fins: floor .5. |
| `fins.<part>.ripple`, `freq` | sideways wave of the membrane at its edge (fraction of the length, waves). Long flowing fins: .03 to .05. |
| `fins.<part>.double` | total opening in degrees between two copies (fancy goldfish: tail 60 to 80, anal fin 40). The side view still matches the plate. |
| `fins.<part>.extend` | `[{"poly": [...], "centre": [x,y], "turn": 40, "soft": 34}]` continues a fin underneath another one that covers it in the plate: the hidden sector `poly` is filled with the visible fin turned by `turn` degrees around `centre` (the fin root). `soft` is the width in px over which the seam melts into the visible part. See `betta-male`. |
| `fins.caudal.rootSolid`, `depth` | `[4, 26]`: tail base opaque up to 4 px and natural from 26 px on, for silvery tails that vanish against the grey plate (`bala-shark`). `depth` (26): px the tail root reaches into the body; raise it to 60 if a pinhole shows at the corner of the peduncle (`platy`). |
| `finGrow` (top level) | px the fin mesh reaches past the membrane, default 2. Use 5 for thin streamers that break up (`congo-tetra`). |
| `fins.<part>.tint`, `tintMix` | pull the colour towards a hex value |
| `pelvic` | `{"splay": 20, "offset": .22, "sweep": 0, "cup": .1}` degrees outward, root distance from the midline / half width. Bottom fish: splay 65, offset .6. |
| `pectoral` | `{"yaw": 42, "droop": 24, "roll": 20, "scale": 1, "at": [x,y], "from": "pelvic", "axis": [x,y], "base": .11, "none": false}`. `base` is the half width of the stalk / fin length. `at` is the root on the flank (default: behind the gill cover, 74% down). `from` chooses the membrane when the plate shows no pectoral: another part, or `"fan"` for a generated clear ray fan (`length` .13 of the fish, `fan` 54 degrees, `rays` 12, `color`, `rayColor`, `floor`, `rayAlpha`, and `baseColor` = colour of the flank at the root, so that the rays do not end in a dark knot, with `baseLength` .13), which is also the fallback without pelvic fins. Bottom fish: yaw 65, droop 5. `"shape": "paddle"` (with `from: fan`) makes the longer cichlid outline: `tip`, `taper`, `bend`, `stem`; `rootFade` .07 lets its base melt into the flank instead of ending in a straight cut. |
| `pectoral.shape`, `baseColor` | `"paddle"` gives the generated fan the rounded outline of a real pectoral fin; `baseColor` is the flesh at its root, take it from the flank. |
| `finTris` | triangle target of the fins (1,100; up to 1,300 for huge fins). Barbel triangles (`2 * segments * sides`, twice for a pair) are taken off so that the total stays within 1,500. Many bristles: `sides` 3, `segments` 4 or 5. |
| `barbels` | `[{"path": [[x,y],...], "radius": [3, .8], "pair": true, "spread": 25, "bow": .1, "z": .03, "segments": 9, "sides": 4, "color": "#..", "alpha": 1}]`, root first. Thin tapered tubes, for barbels, whiskers and gourami feelers (part id 10). `spread` in degrees outward, the root sits on the skin at that point, so put it inside the body for off-centre roots (`z` overrides its distance from the midline, fraction of the length). Colour comes from the plate unless `color` is given (one value, or a list from root to tip). Put the plate's own thread into `ignore` if it becomes a fin. `sink`: px the root is pushed into the body (use about 10, hides the open end). `draw2d`: a hex colour, draws the whisker into the 2D cutout when it is too thin for the matte (`pictus-catfish`). `dense`: above 1 puts more segments near the root (long whiskers, 1.5). `feather`: half width in px of a band along the path that carries the fine side branches of the plate (branched synodontid barbels). |

### Other
`plate`: use another plate id (variants). `tailX`: x of the tail tip if something else sticks out further. `originU`: point of the body whose centre line is y = 0 (default .5).

## What to look at in the sheet
1. **front**: mouth is a slit, not a nose; eyes bulge a little outside the head outline; belly width plausible.
2. **tq**: no smear on the snout; gill edge visible; pectoral root sits behind the gill cover, no gap.
3. **top**: no butterfly pattern along the ridge; body tapers evenly; dorsal fin starts on the midline.
4. **rear** (add it to `--views`): body end melts into the tail fin.
5. **side**: must match the plate.

## Notes for the runtime
- COLOR_0 is animation data. three.js multiplies it into the base colour unless `material.vertexColors = false`. Blender does the same on import, `preview.py` removes it.
- `eye` in `index.json` is `[x, y, r]` in the final frame, in body lengths. The eyes sit at about ±z of the skin there.
- `glass-catfish` is the only fish whose `body` material is BLEND. Draw it double sided, back faces first, in index order, after the opaque scene and before its fins.
- The fins need `side: DoubleSide`, no depth write, and some light transmission; the texture carries straight (not premultiplied) alpha.
- The normal map tangent frame follows the UVs (u to the tail, v around the body); three.js derives it, no tangents are shipped.
- The body texture wraps in v (belly seam), keep `RepeatWrapping`.

## The dev server

A running `vp dev` only knows the files in `public` that were there when it started. Restart it to see a new fish. On Windows it can also keep `index.json` open, and `make.py` then stops with "Access is denied" after the models are written. Stop the server and run `make.py <id> --no-preview` again.

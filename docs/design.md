# Waterline: design

**What it is.** A planner, reference and living 3D model for a home freshwater aquarium. People come to answer "can I add this, and what happens if I do?" and to have a calm place to look at.

**The one bold thing: every page is a section through your tank.** Air above, water in the middle, the tank bottom underneath, and one live water surface that crosses the whole window. Page titles float in it, half under water, bent the way water bends light. The name of the app is the design. Everything else stays quiet so that this and the animals are what people remember.

The surface always means something:

- **Stock**: the title is the stocking level, and it floats like a loaded boat. At 65% it is 65% under water. Every animal added pushes it deeper. Marks at 70, 90 and 100 are painted on its side.
- **Set up**: the tank fills with water as the questions are answered.
- **Ask**: you write above the surface. Answers come up from below, and older ones sink.
- **Tank**: going there, the water rises over the page and becomes the real tank. Coming back, it drains to the level of the next page.
- **Everywhere else**: the title floats, a quarter under water. Above it is what you do, below it what there is to know.

## Three strata

Put `air`, `deep` or `bed` on a full-width band. Each class sets the same colour names to its own values, so every component works in all of them without knowing where it is. Never write a colour for one stratum into a component.

| class  | what goes there                                                                                          |
| ------ | -------------------------------------------------------------------------------------------------------- |
| `air`  | the room: places, title, search, inputs of a tool, costs, jobs, anything about the keeper                |
| `deep` | the water: animals, plants, water values, answers, reading. Most of every page                           |
| `bed`  | the tank bottom: substrate, and the foot of every page. Its colour and grain are the substrate you chose |
| `pane` | anything that floats over the page: dialogs, sheets, menus, toasts, search fields. Pale glass, dark ink  |

By day the room is bright and the water is deep. In the evening theme the room goes dark and the tank stays lit, as it does at home. So the part of a floating title that stands in the air is dimmer than the part in the water.

| name     | air (day / evening) | deep (day / evening)                    | pane (day / evening) | use                                       |
| -------- | ------------------- | --------------------------------------- | -------------------- | ----------------------------------------- |
| paper    | #C9D8C5 / #12211E   | #0C4C50 to #062931 / #0D5055 to #052229 | #F3F8EF / #20332F    | ground of the band                        |
| glass    | #DEE9DA / #1C302C   | #175156 / #17545A                       | #FFFFFF / #2A403B    | fields, tracks, selected things           |
| ink      | #10302A / #DDE9DB   | #EDF6E6 / #F0F8EA                       | #10302A / #E8F1E4    | text, main buttons                        |
| silt     | #3A574D / #9DB5AA   | #C3DFD5 / #C8E2D8                       | #46635A / #A9C0B5    | secondary text                            |
| rim      | #58766A / #6A877C   | #7EA89B / #8CB5A8                       | #6E8A7F / #7B988D    | outlines of controls, 3:1                 |
| edge     | ink at 16%          | ink at 16%                              | ink at 14%           | hairline, used rarely                     |
| water    | ink at 9%           | ink at 11%                              | ink at 8%            | hover and selected fills                  |
| fern     | #1F5C31 / #8FD19A   | #9FDDA0 / #A9E5A8                       | #25693A / #97D9A0    | fine                                      |
| amber    | #7A4500 / #EDBB62   | #F5C469 / #F8CC76                       | #8A5200 / #F0C06A    | caution                                   |
| cardinal | #9E1C16 / #FF9F90   | #FFB0A1 / #FFBCAF                       | #AE2219 / #FFA899    | stop                                      |
| float    | #D2411E / #F0593A   | #F0593A                                 | #D2411E / #F0593A    | the marker of where you are. Nothing else |

The greens come from the hobby itself: the pale hose and the dark canister of the filter that stands under half the world's planted tanks. Colour beyond that belongs to the animals. Status colours always come with a word or an icon.

## Type

- **Besley** for what the page says: titles, headings, verdicts, species names, big figures. It revives Clarendon, cut in London in 1845, a few years before the aquarium craze that gave us the word. Weight 700 for floating titles, 600 for headings. Tight: -0.03em when large, -0.015em at heading size.
- **Mona Sans** for what the page does: controls, labels, body, tables. Weight 400 and 500, 600 for buttons.

Scale in px: 13, 14, 16, 19, 24, 32, 44, 64, then floating titles from 72 to 236, which fit themselves to the width. Body 16/25, long reading 18/29, at most 68 characters. Never all caps, no letter-spaced labels, no monospace, no eyebrow above a heading, no single word set apart in a headline. No `tabular-nums`: both faces swap in an odd zero there. `Rolling` keeps the digits of changing figures from jumping.

## Shape and layout

- Left aligned. Content is at most 1680 px wide with a margin of 40 px, 20 px on phones. Bands run the full width of the window.
- Controls are drops: fully round. Panes have a radius of 24 px, small ones 16. The tank and pictures have none.
- No cards. No boxes around groups. Space separates first; a band change separates parts of a page; a hairline only between rows of a table that would be misread without it.
- An animal is always shown as itself: large, on the water, never in a frame. One without a picture of its own is a hand-tinted engraving, like a plate in an old aquarium book. A picture of a relative is used only when the two really look alike, and its caption says whose picture it is.
- Bars that stay while scrolling dock under the header, one line high, and only once the thing they repeat has left the window. At the bottom stand the places, the Ask box and the buttons of Set up, on ground of their own.
- Selected has two looks: the red marker for where you are, the filled drop for a choice.
- A title that crosses the drawing of the tank stands behind its animals and in front of everything else. Above the water the drawn tank has only a thin glass rim there.
- One soft shadow for panes. The water is the only picture behind text: light comes in from two lamps above, folds into slow caustics and fades with depth (`src/ui/surface/sea.ts`). Within 160 px of the surface it is at its brightest, so small text there uses `ink`, never `silt`.
- Settings that describe something are written as a sentence with parts you can change: "45 animals in 48 gallons, with a strong filter and dense plants."

```
Stock                                            Ask
+--------------------------------------------+   +--------------------------------------------+
| Waterline  Tank Stock Plan ..   Sample tank |   | Waterline ..                                |
|                Comfortable                  |   |                                             |
|                45 animals in 48 gallons,    |   |                                             |
|   ___  ___     with a strong filter ..      |   | Can I add six neon tetras?            (Ask) |
|~~|65%|~~ - 70 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~|   |~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~|
|   ---            ( Add an animal          ) |   | Yes, 6 neon tetras           >>  >          |
|     > >  >         Cardinal tetra    - 18 + |   | would fit.                  >   >>          |
|   >   <>    >      Harlequin rasbora - 8 +  |   | Why, what to do, the numbers                |
|::::substrate:::::::::::::::::::::::::::::::|   | ....... older answers, deeper               |
+--------------------------------------------+   +--------------------------------------------+
```

## Motion

Water has weight. Things in it lag, overshoot a little and settle. Nothing fades up on scroll, nothing pulses, nothing loops for attention.

1. **The surface** (`src/ui/surface`) is one simulation for the window: waves that travel and die out in about two seconds, then a calm line. It is moved by what people do and nothing else: an animal dropping in, a title landing, a page change, a press, the pointer crossing it. `disturb(x, strength)` is the only way in. Under it only the light moves, slowly, and it bends with the waves.
2. **Page change.** The old title sinks, the water runs to the new level and uncovers the new page, the title drops in and the water answers. About 700 ms, and the page can be used from the first frame.
3. **Animals swim** wherever the tank is shown. New ones fall through the surface and swim off, outlined ones turn real where they are, removed ones are lifted out. Another tank is there at once. They stop when off screen.
4. **Press.** Controls give way under the finger at once (60 ms) and spring back (350 ms).
5. **Where you are.** The red marker runs to the new place and stretches on the way, like a drop pulled along glass. Same in the places and the parts of a page. The filled drop runs to a new choice in the same way.
6. **Figures roll** to their new value, up for more and down for less, the large floating ones too.
7. **Panes** rise on a spring and can be thrown away on phones. They leave faster than they come.
8. **Things that open** grow from where they were pressed, and what is below moves with them. Nothing jumps, and a list never changes its order under the pointer.
9. **From a list into an entry** the pressed picture travels to its large place, and back again.

Springs live in `index.css` as `--spring-press`, `--spring-settle` and `--spring-float`, and in `src/ui/motion.ts` for code. Use them; write no new curve. Animate only `transform`, `opacity`, `clip-path` and canvases. What a new page brings fades in once (`wl-arrive`, already part of `Page`); add no entrance of your own. With reduced motion the surface is a still line, the light stands still, animals stand still, pages and panes change at once.

## Building a page

Stock (`src/pages/stock/index.tsx`) is the reference. Everything comes from `src/ui`.

- **`Page`**: `title` (short, floats), `intro`, `actions`, `above` (inputs, search, a way back: in the air), `beside` (stands right of the title in the air), `children` (in the water), `after` (more bands), `flush` (content starts at the surface). `sink`, `marks`, `titleLike` and `spokenTitle` only where the depth of the title is a figure.
- **`Band kind="air | deep | bed"`** in `after`, for a page whose parts belong to different layers. `Split` for a sticky picture beside a column.
- **`Cutaway`**: the living drawing of the tank. With `afloat` (first thing in a `flush` page) its water line is the surface of the page. Show it once per page, large, or not at all.
- **`PageBar`** for the one line that stays while the page scrolls, with `SectionLinks` and `useCurrentSection` for the parts of a long page, `DockingBar` for a field that stands in the page and stops at the header.
- **`Phrase`, `ChoicePhrase` and `SwitchPhrase`**: words in a sentence that can be changed. Use them instead of a row of selects, and `FilterSentence` for what narrows a list.
- **`LevelMark`** for how full a tank is, and **`PictureRow`** for every row with a picture, a name and a control.
- **`Rolling`** for figures that change, **`Marker`** for the red mark of where you are, `Disclosure` (`look="quiet | heading | field"`, `lazy`) for detail most people skip, `SearchField` for searches, `Verdict size="md"` in lists and side columns.
- Margins come from `gutter` on the band. Pages set no `max-w`, no `bg-*` and no negative margins of their own.
- Headings: `text-3xl` for the one large thing under the title, `text-2xl` for parts of a page, `text-xl` for sections in a column, `text-lg` title face for rows. 14 to 24 rem between the parts of a page is too much, 3.5 to 6 is right.
- Lists are rows with space between them: a picture, a name in the title face, one line of detail, the control. No rules, no boxes, no chevrons at the end of links. `drop` is the secondary fill in any layer, `pinch` the press of small round controls.

## Principles

1. Say the answer first, then why, then what to do. "Yes, 6 neon tetras would fit." before any table.
2. Numbers carry units and a plain reading ("4 dGH, soft").
3. Uncertainty is shown, not hidden: low-confidence facts say so, sources are one click away.
4. One thing per screen is large. If two are, one is wrong.
5. Empty states tell people what to do next. Errors say what happened and how to fix it.
6. Works without any of it: with a keyboard, a screen reader, large text, print, forced colours, no motion and no WebGL.

## Words

Plain verbs, sentence case, second person. No exclamation marks, no em dashes, no arrows in button text, no middle-dot joined strings. A button names what happens: "Add 6 cardinal tetras". Page copy lives in `src/copy/<page>.ts`. docs/voice.md has the rest.

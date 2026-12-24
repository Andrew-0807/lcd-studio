---
name: lcd-face
description: >-
  Creates animated screen faces (presets) for the LCD Studio app, which shows them on an NZXT Kraken
  LCD. Writes a ready-to-import .lcd.json with gauges, clocks, sensors, weather, now playing,
  visualizers, effects, reactions and custom CSS, then checks and previews it. Use when the user asks
  for a Kraken face, LCD layout, cooler screen, LCD Studio preset, or wants to change or explain one.
---

# Make an LCD Studio face

A face is one JSON file. You write it, look at it, and push it into the running app, where it shows on the
user's real screen. The user describes the look; elements, positions, timing and CSS are your job.

## Steps

You need a terminal on the PC that runs LCD Studio (0.2.2 or newer), Node 22 or newer, and Edge or Chrome.
Run `face.mjs` from this skill's folder.

1. **Settle the idea.** Take style, readings and mood from the request and fill the gaps yourself. Ask only
   if you need something you cannot guess, such as the city for weather or a picture of theirs.
2. **Write** `<name>.lcd.json`. Field names, ranges and defaults are in `references/elements.md`: read it
   before you write. `examples/reactor.lcd.json` is a complete face using most techniques.
3. **Look at the file** and open the image. It uses sample readings and always runs your CSS:

       node face.mjs look reactor.lcd.json shot.png

   Give several times in seconds to see motion, such as the entrance: `look reactor.lcd.json shot.png 0.4,1,3`.
   Fix overlaps, clipped text, weak contrast and anything lost at the round edge, then look again.
4. **Push it** into the app and onto the LCD. This also checks every value and stops at errors, because the
   app would replace an invalid value with its default without saying so:

       node face.mjs push reactor.lcd.json

   Pushing the same `id` (or the same `name`, without an id) updates the face in place, so the user can watch
   while you work.
   While you work on it, run `watch` in the background instead. It pushes at every save, so CSS and layout
   changes show within a second and running animations continue. Read its output for errors:

       node face.mjs watch reactor.lcd.json

5. **Look at the live display** with the PC's real readings, music and weather, and open the image:

       node face.mjs look live live.png

   Repeat steps 3 to 5 until it is right, then tell the user what you made and what reacts to what.

**CSS needs the user once per face.** If `push` says the CSS is off, ask them to open LCD Studio and click
**Allow this CSS**. Later pushes of that face keep it. Until then `look live` shows the face without its CSS.
Never get around this by writing to `/api/state` or `state.json`: CSS can load content from other websites,
so it is the user's decision.

`look live` opens the same page NZXT CAM shows, in its own browser. It proves the layout and readings, not that
CAM itself is displaying it; for that, ask the user.

Without a terminal on that PC (for example in a chat app), follow the reference closely, give the user the file
to **Import**, and say that you have not seen it.

## The file

```json
{
  "name": "Minimal",
  "bg": { "fill": { "mode": "solid", "color": "#07090aff" } },
  "css": "",
  "elements": [
    { "type": "radial", "id": "ring", "w": 600, "h": 600, "sensor": "liquidTemp", "min": 20, "max": 50 },
    { "type": "sensor", "id": "temp", "sensor": "liquidTemp", "w": 300, "h": 120 }
  ]
}
```

Leave out every field that keeps its default.

- **Canvas:** always 640×640, scaled to the real screen. `x` and `y` are the element's **center**; the middle
  is 320, 320. Most Krakens are round: keep content within 300 px of the middle. Some are square.
- **Order:** later elements are drawn on top.
- **Text size** is the box height: the letters are 0.8 × `h`. A character is about 0.45 × `h` wide. Text is not
  wrapped or shrunk. The screen is small, so use `h` of 32 or more and few words.
- **Colors** are always `#rrggbbaa`, eight digits.

### Paint (`fill`)

| Look | Value |
| --- | --- |
| Solid | `{ "mode": "solid", "color": "#2dd4bfff" }` |
| Gradient | `{ "mode": "gradient", "color": "#f5b942ff", "color2": "#ef4444ff", "angle": 90 }` |
| Moving gradient | a gradient plus `"motion": "rotate"`, `"flow"` or `"blend"`, and `"time": 6` (seconds per round) |
| RGB | `{ "mode": "rgb", "effect": "wave", "time": 6, "colors": ["#ff0000ff", "#00e640ff", "#2b50ffff"] }` |
| Follows a sensor | `{ "mode": "sensor", "sensor": "cpuTemp", "stops": [[40, "#38bdf8ff"], [85, "#ef4444ff"]], "stepped": false }` |
| None | `{ "mode": "none" }` |

RGB works on fills, borders, text and the background. `effect` is `wave`, `stripes`, `sweep`, `rotate`, `cycle`,
`jump`, `breathe`, `heartbeat`, `flicker`, `still` or `solid` (first color only); `chase`, for `borderFill`, runs the colors along the border; `time` is the seconds for all colors together. Leave out
`colors` for the full rainbow, or list 1 to 16. `angle` sets the direction.
`"cover": true` takes the colors from the current album cover and uses `colors` while there is none. `"beat"` is `flash`,
`speed` or `both` to follow the sound, listening to `"band"`: `bass`, `mid`, `treble` or `volume`.

### Liquid glass letters

`"liquid": true` on any type with text fields makes the letters clear glass that bends what is behind them. `fill`
becomes a light tint. Use big, heavy letters over a colorful or moving background; over a plain one there is little to see.
Long song titles shrink instead of scrolling.

### Sensors

- Every gauge and the `sensor` text take any sensor. Set `min` and `max` to a range in which the reading
  visibly moves, such as 20 to 50 for liquid. The default maximum is 100, so change it for MHz, RPM and W.
- `trackProgress` on a gauge makes a song progress bar. `audioVolume`, `audioBass`, `audioMid` and
  `audioTreble` make a gauge dance.
- A reading the PC lacks shows as `--`.

### Images and media

`src` takes an `https` link or a base64 data URL (PNG, JPG, GIF, WebP, MP4, WebM). Embed small files so the
face is self-contained. `bg.src` also takes a YouTube link. For SVG artwork, use CSS or convert it to PNG.

## Motion

Use these built-in tools first. They need no CSS and no permission.

- **Entrance:** `enter`, `enterTime`, `enterDelay`. Raise the delay in steps of about 0.15 s across elements.
  It plays when the face appears.
- **Loop:** `loop`, `loopTime`, `loopAmount`. The amount is percent for `pulse` and `fade`, pixels for `float`,
  and unused by `spin` and `hue` (cycles through all colors).
- **Border:** every element has one; set `borderW`. `borderFill` is a paint, so it can be a moving gradient or
  follow a sensor. `borderLine` makes `dashes` or `dots` travel, or a `comet` run around in `borderTime` seconds.
  `borderGlow` lights it up and `breathe` (percent) fades it in and out. Shapes and round covers get a border
  that follows them; elsewhere `borderRadius` rounds its corners.
- **Reactions:** `react`, up to 12 per element. The reading's `min`–`max` is mapped onto `from`–`to`:

```json
"shadowColor": "#2dd4bfff",
"react": [
  { "prop": "scale", "sensor": "audioBass", "min": 20, "max": 90, "from": 1, "to": 1.15 },
  { "prop": "shadow", "sensor": "cpuLoad", "min": 0, "max": 100, "from": 0, "to": 40 }
]
```

`scale` and `opacity` multiply; `x`, `y`, `rot` and `shadow` add. `from` may be larger than `to`. The glow uses
`shadowColor`, which is black by default, so set it.

For a calm face, let one or two things move all the time and let readings drive the rest.

## Custom CSS

For what the fields cannot do: keyframes, blend modes, conic gradients, masks, clip paths.

| Where | You write | Example |
| --- | --- | --- |
| Element `css` | declarations and nested rules | `mix-blend-mode: screen; & text { font-style: italic; }` |
| Preset `css` | whole rules and `@keyframes` | `[data-id="ring"] .fx { animation: sway 4s infinite alternate; }` |

Write longer preset CSS in its own file: `reactor.css` next to `reactor.lcd.json` is used as the preset's `css`
(leave `css` out of the JSON). For a file the user imports by hand, put the CSS back into the JSON.

Each element is built like this; every layer handles one kind of motion so they do not clash:

    .el[data-id][data-type]     position, size, rotation
      .react                    reactions
        .enter                  entrance
          .loop                 loop
            .glass              frosted glass
            .fx                 opacity and filters
              svg               the drawing

- **`@keyframes` only work in the preset's `css`.** In an element's `css` they are ignored.
- **Animate `.fx`** with `transform` for custom motion. Its `opacity` and `filter` are set by the app; add
  `!important` to replace them.
- **Do not animate anything inside `svg`** on elements that show live values. It is redrawn at each change,
  which restarts the animation. Animate `.fx` instead.
- **Decoration needs no picture:** take a `shape` with `"fill": { "mode": "none" }` and draw with
  `&::before { content: ""; position: absolute; inset: 0; background: conic-gradient(…); }`.
- **Rings:** add `border-radius: 50%` and
  `mask: radial-gradient(closest-side, #0000 calc(100% - 14px), #000 calc(100% - 13px))`.
- **Frosted glass** (`glass`, about 14) needs something behind it. `glassTint` colors it; a shape uses its `fill`
  instead, which must be see-through. It stops working if CSS puts `opacity`, `filter` or a mask on
  `.el`, `.react`, `.enter`, `.loop` or `.layers`.
- CSS cannot read sensor values. Use reactions and sensor paint for that, and put CSS on top.
- `@import`, `@font-face`, scripts and styling anything outside the face do not work. For fonts, set `font` to
  any Google Fonts name.
- Do not load pictures from other sites in CSS. Embed them as an `image` element.
- It needs Chromium 118 or newer in NZXT CAM. If the CSS has no effect on the LCD but works in the editor,
  that is why; keep the face readable without it.

## Performance

The page is drawn all day next to games. Prefer animating `transform` and `opacity`. Keep large `blur` and
`glass` areas to one or two, and do not put them over a video.

## Changing an existing face

    node face.mjs pull                        # lists the faces, * is on the LCD
    node face.mjs pull "Dual temps" dual.lcd.json

Edit the file and push it. Faces the user made are never replaced: your version becomes a new face next to
theirs. If the user changed a face of yours in the editor, pull it again first, or you undo their work.

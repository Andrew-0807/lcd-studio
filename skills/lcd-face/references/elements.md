# Elements and fields

Generated from the app by `node face.mjs reference`. Do not edit.

## Every element

### Position

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `x` | X | -640 to 1280 | `320` |
| `y` | Y | -640 to 1280 | `320` |
| `w` | Width | 4 to 640 | `200` |
| `h` | Height | 4 to 640 | `60` |
| `rot` | Rotation | -360 to 360 | `0` |

### Border

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `borderW` | Width | 0 to 60 | `0` |
| `borderFill` | Border color | paint | solid `"#ffffffff"` |
| `borderRadius` | Corners (not for shapes) | 0 to 320 | `16` |
| `borderLine` | Line | `"solid"`, `"dashes"`, `"dots"`, `"comet"` | `"solid"` |
| `borderTime` | Lap time (s), 0 = still | 0 to 60 | `6` |
| `borderGlow` | Glow | 0 to 60 | `0` |
| `breathe` | Breathing | 0 to 100 | `0` |
| `breatheTime` | Breath time (s) | 0.2 to 60 | `4` |

### Effects

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `opacity` | Opacity | 0 to 1 | `1` |
| `shadow` | Shadow / glow | 0 to 60 | `0` |
| `shadowColor` | Shadow color | `#rrggbbaa` | `"#000000ff"` |
| `blur` | Blur | 0 to 60 | `0` |
| `brightness` | Brightness | 0 to 3 | `1` |
| `saturation` | Saturation | 0 to 3 | `1` |
| `hue` | Hue shift | -180 to 180 | `0` |
| `glass` | Frosted glass | 0 to 60 | `0` |
| `glassRadius` | Glass corners | 0 to 320 | `16` |
| `glassTint` | Glass tint | `#rrggbbaa` | `"#ffffff26"` |

### Animation

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `enter` | Entrance | `"none"`, `"fade"`, `"zoom"`, `"up"`, `"down"`, `"left"`, `"right"` | `"none"` |
| `enterTime` | Entrance time (s) | 0.1 to 10 | `0.8` |
| `enterDelay` | Entrance delay (s) | 0 to 10 | `0` |
| `loop` | Loop | `"none"`, `"pulse"`, `"fade"`, `"spin"`, `"float"`, `"hue"` | `"none"` |
| `loopTime` | Loop time (s) | 0.2 to 60 | `3` |
| `loopAmount` | Loop strength | 0 to 100 | `20` |

### React to sensors or sound

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `react` | Reactions | list of reactions | `[]` |

### Custom CSS

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `css` | Custom CSS | CSS text | `""` |

Also: `name` (shown in the layer list), `id` (letters and digits, for CSS), `hidden`, `locked`, `group` (elements with the same letters and digits here are selected together).
Width and height default to the size given with each type below.

## Text fields

Shared by the types marked "text fields".

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `font` | Font | text | `"system-ui"` |
| `weight` | Weight | `"300"`, `"400"`, `"500"`, `"600"`, `"700"`, `"800"`, `"900"` | `"700"` |
| `align` | Align | `"start"`, `"middle"`, `"end"` | `"middle"` |
| `spacing` | Letter spacing | -10 to 40 | `0` |
| `upper` | Uppercase | true, false | `false` |
| `fill` | Color | paint | solid `"#ffffffff"` |
| `strokeW` | Outline width | 0 to 20 | `0` |
| `stroke` | Outline color | `#rrggbbaa` | `"#000000ff"` |

## Types

### `text`: Text

Content. Default size 300 × 70. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `text` | Text | text | `"Your text"` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `shape`: Shape

Content. Default size 200 × 200.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `kind` | Shape | `"rect"`, `"ellipse"`, `"triangle"` | `"rect"` |
| `radius` | Corner radius | 0 to 320 | `16` |
| `fill` | Fill | paint | solid `"#1f2a30ff"` |

### `icon`: Icon

Content. Default size 96 × 96.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `icon` | Icon | Lucide icon name | `"cpu"` |
| `fill` | Color | paint | solid `"#ffffffff"` |
| `strokeW` | Line width | 0.5 to 4 | `2` |

### `image`: Image, GIF or sticker

Content. Default size 240 × 240.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `src` | Source | link or data URL | `""` |
| `fit` | Fit | `"cover"`, `"contain"`, `"fill"` | `"cover"` |
| `radius` | Corner radius % | 0 to 50 | `0` |

### `sensor`: Sensor

Data. Default size 220 × 100. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `sensor` | Sensor | sensor | `"cpuTemp"` |
| `decimals` | Decimals | 0 to 2 | `0` |
| `unit` | Show unit | true, false | `true` |
| `fahrenheit` | Fahrenheit | true, false | `false` |
| `prefix` | Text before | text | `""` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `weather`: Weather

Data. Default size 200 × 80. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `place` | City | `{name, lat, lon}` | `null` |
| `metric` | Show | `"temp"`, `"condition"`, `"icon"`, `"feels"`, `"high"`, `"low"`, `"humidity"`, `"wind"`, `"rain"`, `"uv"`, `"pressure"`, `"sunrise"`, `"sunset"` | `"temp"` |
| `day` | Day | `"0"`, `"1"`, `"2"`, `"3"`, `"4"`, `"5"`, `"6"`, `"now"` | `"now"` |
| `fahrenheit` | Fahrenheit | true, false | `false` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `radial`: Radial gauge

Data. Default size 360 × 360.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `sensor` | Sensor | sensor | `"cpuTemp"` |
| `min` | Minimum | -100 to 10000 | `0` |
| `max` | Maximum | 1 to 10000 | `100` |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `track` | Track color | `#rrggbbaa` | `"#ffffff22"` |
| `start` | Start angle | -360 to 360 | `-135` |
| `sweep` | Sweep | 1 to 360 | `270` |
| `thick` | Thickness | 1 to 160 | `28` |
| `segments` | Segments (0 = solid) | 0 to 60 | `0` |
| `gap` | Segment gap | 0 to 30 | `4` |
| `round` | Round ends | true, false | `true` |
| `needle` | Needle | true, false | `false` |

### `bar`: Bar gauge

Data. Default size 320 × 32.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `sensor` | Sensor | sensor | `"cpuLoad"` |
| `min` | Minimum | -100 to 10000 | `0` |
| `max` | Maximum | 1 to 10000 | `100` |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `track` | Track color | `#rrggbbaa` | `"#ffffff22"` |
| `direction` | Direction | `"horizontal"`, `"vertical"` | `"horizontal"` |
| `radius` | Corner radius | 0 to 200 | `16` |
| `segments` | Segments (0 = solid) | 0 to 60 | `0` |
| `gap` | Segment gap | 0 to 30 | `4` |

### `circle`: Circle gauge

Data. Default size 200 × 200.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `sensor` | Sensor | sensor | `"gpuLoad"` |
| `min` | Minimum | -100 to 10000 | `0` |
| `max` | Maximum | 1 to 10000 | `100` |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `track` | Track color | `#rrggbbaa` | `"#ffffff22"` |
| `style` | Style | `"level"`, `"grow"`, `"pie"` | `"level"` |

### `triangle`: Triangle gauge

Data. Default size 320 × 100.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `sensor` | Sensor | sensor | `"cpuLoad"` |
| `min` | Minimum | -100 to 10000 | `0` |
| `max` | Maximum | 1 to 10000 | `100` |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `track` | Track color | `#rrggbbaa` | `"#ffffff22"` |
| `flip` | Flip | true, false | `false` |
| `segments` | Segments (0 = solid) | 0 to 60 | `0` |
| `gap` | Segment gap | 0 to 30 | `4` |

### `chart`: Sensor chart

Data. Default size 360 × 140.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `sensor` | Sensor | sensor | `"cpuLoad"` |
| `min` | Minimum | -100 to 10000 | `0` |
| `max` | Maximum | 1 to 10000 | `100` |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `track` | Track color | `#rrggbbaa` | `"#ffffff22"` |
| `seconds` | History (seconds) | 10 to 600 | `60` |
| `style` | Style | `"area"`, `"line"`, `"bars"` | `"area"` |
| `lineW` | Line width | 1 to 20 | `4` |

### `clock`: Digital clock

Time. Default size 320 × 110. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `format` | Format | text | `"HH:mm"` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `analog`: Analog clock

Time. Default size 360 × 360.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `fill` | Hands | paint | solid `"#ffffffff"` |
| `second` | Second hand | `#rrggbbaa` | `"#f5b942ff"` |
| `ticks` | Tick color | `#rrggbbaa` | `"#ffffff99"` |
| `face` | Face color | `#rrggbbaa` | `"#00000000"` |
| `seconds` | Show seconds | true, false | `true` |
| `tickCount` | Ticks | `"0"`, `"4"`, `"12"`, `"60"` | `"12"` |
| `hand` | Hand width | 1 to 40 | `10` |

### `date`: Date

Time. Default size 320 × 50. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `format` | Format | text | `"ddd, D MMM"` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `countdown`: Countdown

Time. Default size 360 × 60. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `target` | Until | `YYYY-MM-DDTHH:mm` | `"2027-01-01T00:00"` |
| `repeat` | Repeat | `"none"`, `"daily"`, `"weekly"`, `"yearly"` | `"yearly"` |
| `format` | Format | text | `"{d}d {h}:{m}:{s}"` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `countup`: Count up

Time. Default size 360 × 60. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `target` | Since | `YYYY-MM-DDTHH:mm` | `"2026-01-01T00:00"` |
| `format` | Format | text | `"{d} days"` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `cover`: Cover art

Audio. Default size 280 × 280.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `style` | Style | `"square"`, `"rounded"`, `"circle"`, `"vinyl"` | `"rounded"` |
| `spin` | Spin | true, false | `false` |

### `track`: Now playing text

Audio. Default size 400 × 50. Has the text fields.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `show` | Show | `"title"`, `"artist"`, `"album"` | `"title"` |
| `scroll` | Scroll long text | true, false | `true` |
| `liquid` | Liquid glass letters | true, false | `false` |

### `visBars`: Visualizer bars

Audio. Default size 400 × 160.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `bars` | Bars | 4 to 64 | `24` |
| `gap` | Gap | 0 to 20 | `5` |
| `radius` | Bar radius | 0 to 30 | `4` |
| `mirror` | Mirror | true, false | `false` |

### `visWave`: Visualizer wave

Audio. Default size 400 × 160.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `lineW` | Line width | 1 to 30 | `6` |
| `filled` | Filled | true, false | `false` |

### `visCircle`: Visualizer circle

Audio. Default size 400 × 400.

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `fill` | Color | paint | solid `"#2dd4bfff"` |
| `bars` | Bars | 8 to 120 | `64` |
| `inner` | Inner radius % | 5 to 95 | `60` |
| `lineW` | Bar width | 1 to 30 | `6` |

## Background (`bg`)

| Field | Meaning | Values | Default |
| --- | --- | --- | --- |
| `fill` | Background | paint | solid `"#0b1114ff"` |
| `src` | Image, GIF, video or YouTube link | link or data URL | `""` |
| `fit` | Fit | `"cover"`, `"contain"`, `"fill"` | `"cover"` |
| `scale` | Scale | 0.1 to 5 | `1` |
| `x` | Offset X | -640 to 640 | `0` |
| `y` | Offset Y | -640 to 640 | `0` |
| `opacity` | Media opacity | 0 to 1 | `1` |
| `blur` | Blur | 0 to 40 | `0` |
| `brightness` | Brightness | 0 to 3 | `1` |
| `saturation` | Saturation | 0 to 3 | `1` |
| `hue` | Hue shift | -180 to 180 | `0` |

## Sensors

| Key | Reading | Unit | Usual maximum |
| --- | --- | --- | --- |
| `cpuTemp` | CPU temperature | °C | 100 |
| `cpuLoad` | CPU load | % | 100 |
| `cpuFreq` | CPU frequency | MHz | 6000 |
| `cpuPower` | CPU power | W | 250 |
| `cpuFan` | CPU fan speed | RPM | 3000 |
| `cpuName` | CPU name | text | text only |
| `gpuTemp` | GPU temperature | °C | 100 |
| `gpuLoad` | GPU load | % | 100 |
| `gpuFreq` | GPU frequency | MHz | 3500 |
| `gpuPower` | GPU power | W | 450 |
| `gpuFan` | GPU fan speed | RPM | 4000 |
| `gpuName` | GPU name | text | text only |
| `totalPower` | CPU + GPU power | W | 700 |
| `ramLoad` | RAM usage | % | 100 |
| `ramUsed` | RAM used | GB | 64 |
| `liquidTemp` | Liquid temperature | °C | 60 |
| `trackProgress` | Track progress | % | 100 |
| `audioVolume` | Audio volume | % | 100 |
| `audioBass` | Audio bass | % | 100 |
| `audioMid` | Audio mid | % | 100 |
| `audioTreble` | Audio treble | % | 100 |

## Reactions

| `prop` | Changes | Default `from` | Default `to` |
| --- | --- | --- | --- |
| `scale` | Size (×) | 1 | 1.3 |
| `x` | Move across (px) | 0 | 40 |
| `y` | Move down (px) | 0 | 40 |
| `rot` | Rotation (°) | 0 | 90 |
| `opacity` | Opacity (×) | 0.3 | 1 |
| `shadow` | Glow (px) | 0 | 40 |

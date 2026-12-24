<p align="center"><img src="icons/icon.png" width="112" alt=""></p>
<h1 align="center">LCD Studio</h1>
<p align="center">Design your own NZXT Kraken LCD screen, served from your own PC.</p>

![The LCD Studio editor with a dual temperature layout](docs/editor.png)

<p align="center">
  <img src="docs/face-glass.png" width="31%" alt="Frosted glass layout with liquid, CPU and GPU temperature">
  <img src="docs/face-temps.png" width="31%" alt="CPU and GPU temperature rings with a load chart">
  <img src="docs/face-analog.png" width="31%" alt="Analog clock with date and CPU temperature">
</p>

## Features

- **Free-form editor:** drag, resize, rotate, snap, align, group, layer, lock and hide, with undo. The LCD follows live.
- **21 element types:** text, shapes, icons, images, GIFs, sensors, weather, five kinds of gauge and chart, clocks, dates, countdowns, cover art, now playing and audio visualizers.
- **Live data:** CPU, GPU, RAM and liquid temperature from NZXT CAM. Colors can follow any sensor.
- **Effects:** blur, frosted glass, brightness, saturation, hue, glow, entrance and looping animations.
- **Animated borders and fills:** rotating, flowing or blending gradients, moving dashes and dots, running lights, breathing and glow.
- **RGB:** wave, stripes, sweep, rotate, cycle, jump, breathe, heartbeat and flicker on any fill, border, text or background, plus a chase that runs along borders, with the full rainbow or your own colors.
- **Music colors:** RGB can take its colors from the album cover, and get brighter or faster with the sound of any output or input device.
- **Automatic switching:** show another preset while music plays, when a reading gets high, or at a time of day.
- **Liquid glass letters:** see-through text that bends what is behind it.
- **Reactions:** size, position, rotation, opacity and glow driven by a sensor or by sound.
- **Backgrounds:** colors, gradients, local files, direct links and YouTube.
- **Presets:** ten ready-made ones; import and export as one file, uploaded media included.
- **Custom CSS** per element and per preset.

![The Add element menu](docs/elements.png)

## Install (Windows 10/11)

You need an NZXT Kraken with an LCD, and NZXT CAM.

1. Run `LCD Studio_0.2.2_x64-setup.exe` ([build it](#develop) if you don't have it). It is not signed, so SmartScreen may show a warning: **More info**, then **Run anyway**.
2. Right-click the new tray icon and pick **Add to NZXT CAM**. If nothing happens, add `http://127.0.0.1:27880/` in CAM yourself, as a custom Web Integration for the Kraken's LCD.
3. Left-click the tray icon to open the editor.

The tray app starts with Windows. Presets and media live in `%APPDATA%\LCD Studio` and are kept when you uninstall.

> [!NOTE]
> Tested under Wine and in Chromium with simulated CAM data. Not yet confirmed on a real Kraken.

## How it works

| Part | What it does |
| --- | --- |
| `lcd-studio-server` | Tray icon and local server on `127.0.0.1:27880`. Always running, idle while no page is open. |
| `lcd-studio` | The Tauri editor window. Runs only while it is open. |
| `ui/` | The editor, and the LCD page at `/?kraken=1`. Each element type is a field list plus a render function in `elements.js`. |

The LCD page uses NZXT's [Web Integration API](https://github.com/NZXTCorp/web-integrations-types) (`window.nzxt.v1`) and passes CAM's readings on to the editor. Without CAM, the server sends the same data shape with its own CPU, RAM and NVIDIA GPU readings.

Song, cover art and audio come from Windows. If [NowPlaying.WebSocket](https://github.com/mrgogo7/NowPlaying.WebSocket) is running, its data is used instead, with nothing to set up: the pages connect to `ws://localhost:27871` and go back to the built-in readings when you close it. Cover art and Now playing elements say in the inspector which source is in use.

The server only listens on your PC and refuses requests from other websites. Weather comes from Open-Meteo and fonts from Google Fonts, contacted only when a layout uses them or you search for a city.

## Custom CSS

Per element, write declarations and nested rules:

```css
mix-blend-mode: screen;
& text { font-style: italic; }
```

Per preset, write rules:

```css
.el[data-type="clock"] text { letter-spacing: 4px; }
```

CSS applies as you type. To use your own code editor, keep `face.css` next to `face.lcd.json` and run `node skills/lcd-face/face.mjs watch face.lcd.json`: every save shows on the LCD.

CSS can only style its own element or preset. In an imported preset it stays off until you allow it, because CSS can load content from other websites. It needs Chromium 118 or newer.

## Make faces with an AI agent

`skills/lcd-face` is a skill for Claude and other agents. Describe the face you want, and the agent writes an animated layout, pushes it into the running app, looks at the live display and keeps improving it while you watch. It also documents every element, field, sensor and CSS hook: start with [SKILL.md](skills/lcd-face/SKILL.md), or see the full [element reference](skills/lcd-face/references/elements.md).

1. Run `./skills/pack.sh` to get `dist/lcd-face-skill.zip`.
2. Claude Code: unzip it into `~/.claude/skills/` (`%USERPROFILE%\.claude\skills\` on Windows). Claude app: upload the zip as a skill in the settings. Other agents: point them at `SKILL.md`.
3. Ask, for example: *"Make me a Kraken face like a sci-fi reactor that pulses with the bass."*

The agent needs a terminal on the PC that runs LCD Studio, Node 22 or newer, and Edge or Chrome. It can only replace faces made by an agent, and custom CSS stays off until you allow it once per face. In a chat app without a terminal, it gives you a file to import instead.

## Develop

```sh
cargo test              # server
node --test ui/ skills/ # elements, effects, preset import, agent skill
./build-windows.sh      # Windows installer, cross-built from Linux
```

The build script lists the tools it needs. The installer ends up in `target/x86_64-pc-windows-msvc/release/bundle/nsis/`. On Linux, `cargo run --bin lcd-studio-server` serves the editor without the tray icon or audio.

Browser tests overwrite the saved presets, so run them against a throwaway home folder:

```sh
cargo build && (cd tests && npm install && npx playwright-core install chromium-headless-shell)
export T=$(mktemp -d)
HOME=$T target/debug/lcd-studio-server &
STATE=$T/.local/share/lcd-studio/state.json node tests/editor.mjs    # then tests/effects.mjs, tests/agent.mjs, tests/player.mjs, tests/borders.mjs, tests/music.mjs
```

## Credits

[MIT](LICENSE) licensed. Inspired by [NZXT-ESC](https://github.com/mrgogo7/nzxt-esc) by mRGogo; written from scratch, with none of its code or assets. Icons by [Lucide](https://lucide.dev) (ISC). Not affiliated with NZXT or NZXT-ESC.

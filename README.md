# Station Lights

RGB that means something, for Omarchy. Your case fans, CPU cooler, RAM and keyboard show live data through OpenRGB, the keyboard plays animations when things happen (commit, push, build pass or fail), and a strip behind the bar dances to whatever is playing.

This repository is an Omarchy shell plugin (`io.github.thales448.station-lights`) and the engine it talks to:

| Part | What it is |
|---|---|
| **Bar widget** (`shell/BarWidget.qml`) | Current theme in the bar. Click for a live mirror of every light, themes, behaviors, colors, animations and brightness; right click toggles the lights. |
| **Music strip** (`shell/Strip.qml`, a service) | A mirrored spectrum analyzer behind the bar: bars grow out from a dark center, with pixel caps that hang and fall. It only appears while the engine runs and the theme allows it. |
| **Engine** (`src/daemon.ts`) | Runs the active theme at 30 fps, plays animations, captures audio with cava, and serves `127.0.0.1:6743` (this machine only). |

```
OpenRGB server (:6742) ← engine (src/daemon.ts, 30 fps) ← station CLI · bar widget · git reflogs
                               ↑ themes/*.ts   ↑ animations/*.ts   (hot-reload on save)
                               → 127.0.0.1:6743 /audio /strip → music strip
```

## Dependencies

- **Omarchy 4.6 or newer** (the plugin uses the 4.6 plugin facades).
- **bun** to run the engine: `pacman -S bun`.
- **OpenRGB** running as a server, `openrgb --server`, with your devices detected: `pacman -S openrgb`.
- **cava** for the music theme and the strip: `pacman -S cava`.
- **grim** for the cinema theme, which reads the screen (Omarchy ships it).
- Hardware it was built on: an OMEN 30L/40L case controller and a HyperX Alloy Origins Core keyboard. Other OpenRGB devices work once `src/daemon.ts` can find a case and a keyboard. Keyboard key geometry lives in `src/keyboard.ts`.

## Install

```bash
omarchy plugin add https://github.com/Thales448/station-lights.git --enable
~/.config/omarchy/plugins/io.github.thales448.station-lights/install.sh
```

The first line installs the plugin, puts the widget on the bar and turns the strip on. The second installs the engine for your user: the `station` command in `~/.local/bin` and a `station-lights` systemd user service. It needs no root and downloads nothing.

To work on it from a clone instead, run `./install.sh` in the clone, then copy the repository into `~/.config/omarchy/plugins/io.github.thales448.station-lights/` (Quickshell will not load a plugin through a symlink).

## Usage

```bash
station status               # what's running, what each light means, live numbers
station use music            # switch theme (also from the bar menu)
station behavior 1           # a theme's behaviors 1..3 (also Fn+F1 / F2 / F3 once learned)
station learn-fn             # press Fn+F1, Fn+F2, Fn+F3 when asked, so the keyboard can switch behaviors
station palette aurora       # color palette for mood themes
station fire celebrate       # play an animation
station brightness 60
station on | off | toggle
```

### Themes

| Theme | Top fan | Middle fan | Bottom fan | Keyboard |
|---|---|---|---|---|
| **music** | highs | mids | bass | Fn+F1 mirror · Fn+F2 wave · Fn+F3 club; RAM: lows and highs |
| **vitals** | CPU load | memory | CPU temp | F1–F12 per-core load, 1–0 memory gauge |
| **flow** | download | upload | disk I/O | waves: right = download, left = upload |
| **momentum** | ≥6 commits/h | ≥3 commits/h | ≥1 commit/h | 1–0 = commits today |
| **session** | closing countdown | phase progress | market phase | F-row progress bar |
| **typing** | typing speed | streak | time since last key | a ripple from every key |
| **desk**, **calm** | quiet status | | | slow tide |
| **cinema** | top of the picture | middle of the picture | bottom of the picture | Fn+F1 the screen's bottom edge flows down the rows · Fn+F2 window · Fn+F3 glow; RAM, cooler and logo carry the right edge |

### The music strip

Each theme can style the strip with a `strip` block (see `themes/music.ts`, and every field with its range on `StripSettings` in `src/api.ts`): bar count, gap, pixel size, how far the dark center reaches, rise and fall speed, cap hold and gravity, kick push, color spread, pitch lean, brightness, and the dimming over the clock and icons. Saving the theme restyles the strip within two seconds. `strip: { enabled: false }` turns it off for that theme.

### Events

Commits and pushes in any repo under `~/Projects` are detected from git reflogs, so nothing is installed into git. Any script can fire an event:

```bash
station run bun test         # runs the command, then fires success or fail
curl -X POST -H 'x-station: 1' '127.0.0.1:6743/fire?name=notify'
```

### Make your own

```bash
station new theme gpu-heat   # scaffolds themes/gpu-heat.ts
station preview gpu-heat 30  # try it for 30 s; edits hot-reload while it runs
station use gpu-heat
station new anim deploy      # scaffolds animations/deploy.ts
```

The API is in `src/api.ts` and the metrics in `src/metrics.ts`. Fill in a theme's `legend`: that is what the bar tooltip and menu show. The full guide, with a simulator for every theme, is at `127.0.0.1:6743/` while the engine runs.

## Privacy and security

- The engine listens on `127.0.0.1` only, refuses other `Host` headers, and needs an `x-station: 1` header for anything that changes state, so web pages cannot drive it.
- Keypresses are read from the keyboard's own HID nodes for the typing theme. Key names stay in memory for three seconds and are never logged, written to disk or served; `/metrics` carries counts only.
- The plugin runs no shell commands built from outside text: theme and palette names are checked against `^[a-z0-9-]{1,40}$` before they reach `station`.

## Removal

```bash
~/.config/omarchy/plugins/io.github.thales448.station-lights/uninstall.sh
omarchy plugin remove io.github.thales448.station-lights
```

The first removes the engine's service and the `station` command; the second removes the widget and the strip. Your settings stay in `~/.config/station-lights` and `~/.local/state/station-lights`; delete those folders to forget them.

If OmaRGB's "Follow the Omarchy theme" is on, it repaints the lights on a theme change and the engine repaints over it, so you may see a flicker. Turn that option off in OmaRGB.

## License

MIT. See [LICENSE](LICENSE).

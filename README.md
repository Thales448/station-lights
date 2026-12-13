# station-lights

RGB that means something. The case fans, CPU cooler and keyboard on this OMEN 40L show live data, and the keyboard plays animations when things happen (commit, push, build pass/fail).

```
OpenRGB server (:6742)  ←  stationd (src/daemon.ts, 30 fps)  ←  station CLI / top-bar widget / git reflogs
                                 ↑ themes/*.ts      ↑ animations/*.ts   (hot-reload on save)
```

## Lights

| Light | Zone |
|---|---|
| `f.fans.top` / `middle` / `bottom` | the three front fans, top to bottom |
| `f.cpu` | CPU cooler ring |
| `f.logo`, `f.bar` | Omen logo, light bar |
| `f.keys[]`, `f.key("Enter", c)`, `f.eachKey(fn)` | HyperX Alloy Origins Core, 87 keys with x/y geometry |

## Themes

| Theme | Top fan | Middle fan | Bottom fan | Keyboard |
|---|---|---|---|---|
| **vitals** | CPU load | memory | CPU temp | F1–F12 per-core load, 1–0 memory gauge, Esc = critical |
| **flow** | download | upload | disk I/O | waves: right = download, left = upload |
| **momentum** | ≥6 commits/h | ≥3 commits/h | ≥1 commit/h | 1–0 = commits today |
| **session** | closing countdown | phase progress | market phase | F-row progress bar |
| **calm** | amber if mem > 90% | amber if temp > 85 °C | amber if CPU pinned | slow tide |

In every data theme, color shows the level (teal → green → amber → red), and so does pulse speed (slow and shallow when idle, fast when pinned).

## Events

Commits and pushes in any repo under `~/Projects` are detected from git reflogs. Nothing is installed into git, so repos with their own `core.hooksPath` work too.

```bash
station fire push           # or commit, success, fail, notify, celebrate
station run bun test        # runs the command, then fires success or fail
```

Any script can fire an event: `curl -X POST -H 'x-station: 1' '127.0.0.1:6743/fire?name=notify'`.

## The bar menu

Click the widget for a live mirror of the lights: the three front fans, CPU cooler, RAM and every key, with what each light means and its current value. Click a theme to switch, an animation to play it, or **Create theme** to design one.

**Create theme** (`station create [name]`) drafts `themes/<name>.ts`, opens the studio canvas at `127.0.0.1:6743/studio/<name>`, and starts a Claude Code session in this folder with a design brief. Claude edits the file; the canvas reloads on every save. Click any light on the canvas to leave Claude a color note (saved to `themes/<name>.notes.md`), then tell it "check my notes".

**Full guide** (`127.0.0.1:6743/`) is the big version: every theme explained, a simulator with presets, and Use / Preview buttons that drive the real lights.

## Make your own

```bash
station new theme gpu-heat   # scaffolds themes/gpu-heat.ts
station preview gpu-heat 30  # try it for 30 s; edits hot-reload while it runs
station use gpu-heat
station new anim deploy      # scaffolds animations/deploy.ts
station fire deploy
```

The API is in `src/api.ts`, and the metrics are in `src/metrics.ts` (`m.cpu`, `m.cores[]`, `m.mem`, `m.cpuTemp`, `m.gpu`, `m.netRx/netTx`, `m.diskRead/diskWrite`, `m.commitsHour`, `m.commitsToday`, `m.pushesHour`, `m.market`). Fill in a theme's `legend`: that text is what the top-bar tooltip shows.

## Install

```bash
./install.sh   # CLI to ~/.local/bin/station, systemd user service, top-bar widget
```

After editing `bar/ro.station-lights/`, run `./install.sh` again (Quickshell won't load a symlinked plugin from outside its config folder).

If OmaRGB's "Follow the Omarchy theme" is on, it repaints the lights on a theme change. stationd repaints over it on the next frame, so you may see a flicker. Turn that option off in OmaRGB to stop it.

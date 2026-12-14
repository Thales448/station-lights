#!/usr/bin/env bun
// station: control the lights. Talks to stationd on 127.0.0.1:6743.
import { existsSync, writeFileSync } from "fs";
import { join } from "path";

const ROOT = join(import.meta.dir, "..");
const BASE = `http://127.0.0.1:${process.env.STATION_PORT ?? 6743}`;
const [cmd, ...args] = process.argv.slice(2);

async function post(path: string, params: Record<string, string> = {}) {
  const u = new URL(path, BASE);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  try {
    const r = await fetch(u, { method: "POST", headers: { "x-station": "1" }, signal: AbortSignal.timeout(1500) });
    const body = await r.json();
    if (!body.ok) { console.error(body.error ?? "failed"); process.exit(1); }
    return body;
  } catch {
    // Events from git hooks must never slow down or break git, so a missing daemon is silent for `fire`.
    if (cmd !== "fire") console.error("stationd is not running (systemctl --user start station-lights)");
    process.exit(cmd === "fire" ? 0 : 1);
  }
}

async function state() {
  try { return await (await fetch(`${BASE}/state`, { signal: AbortSignal.timeout(1500) })).json(); }
  catch { console.error("stationd is not running (systemctl --user start station-lights)"); process.exit(1); }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");

const THEME_TEMPLATE = (name: string) => `// ${name}: describe what this theme tells you at a glance.
import { defineTheme, hex, mix, scale, breathe, gradient, HEALTH, GROUPS, clamp01 } from "../src/api";

export default defineTheme({
  name: "${name}",
  description: "One line for the bar menu",
  legend: {
    top: "What the top fan means",
    middle: "What the middle fan means",
    bottom: "What the bottom fan means",
    cpu: "What the CPU cooler means",
    keyboard: "What the keyboard shows",
  },
  // Runs ~30 times a second. m has cpu, cores[], mem, cpuTemp, gpu, netRx/netTx, diskRead/diskWrite,
  // commitsHour, commitsToday, pushesHour, eventsHour and market { phase, progress, minutesLeft }.
  render(f, { t, m }) {
    f.fans.top = gradient(HEALTH, m.cpu);
    f.fans.middle = gradient(HEALTH, m.mem);
    f.fans.bottom = gradient(HEALTH, clamp01((m.cpuTemp - 40) / 50));
    f.cpu = scale(hex("#3b82f6"), 0.3 + 0.7 * breathe(t, 4));
    f.fill(hex("#101020"));
    f.eachKey((k) => mix(hex("#101020"), hex("#3b82f6"), 0.5 + 0.5 * Math.sin(k.x - t * 3)));
  },
});
`;

const ANIM_TEMPLATE = (name: string) => `// ${name}: fire it with \`station fire ${name}\`.
import { defineAnimation, hex, mix } from "../src/api";

const C = hex("#ff00aa");

export default defineAnimation({
  name: "${name}",
  description: "One line for the bar menu",
  duration: 1.2, // seconds
  // p goes 0 → 1 over the duration. Paint over the theme with mix(cur, color, amount).
  render(f, { p }) {
    const o = f.getKey("Space")!;
    const r = p * 20;
    f.eachKey((k, cur) => mix(cur, C, Math.exp(-((Math.hypot(k.x - o.x, k.y - o.y) - r) ** 2) / 2) * (1 - p)));
  },
});
`;

const BRIEF = (name: string) => `We're designing a new light theme for my PC together in the station-lights repo (this folder). Read README.md and src/api.ts first, then look at themes/vitals.ts as an example.

The theme lives in themes/${name}.ts (a starter is already there). Keep its file name and its name field as "${name}" while we work, because my design canvas is open at ${BASE}/studio/${name} and reloads every time you save that file, running the real theme code on a drawing of my case, RAM and keyboard. If I want a different name at the end, rename the file and the name field together and tell me the new canvas address.

On that canvas I can click any light and leave you a color note. They land in themes/${name}.notes.md: read it whenever I say "check my notes".

How the hardware works: the three front fans, CPU cooler, logo and light bar each take ONE color at a time (the case controller has no per-LED control), so data has to show through color, brightness and breathing speed. The keyboard has 87 individually lit keys with x/y positions. The two RAM sticks have 12 LEDs each (f.eachRam), but they only light up once OpenRGB can detect them.

The point of every theme is that the lights MEAN something: each light shows one piece of data I can read at a glance. Fill in legend, explain and readout so the bar menu and the canvas can tell me what I'm looking at.

To show it on the real lights, run: station preview ${name} 30. When I'm happy, run: station use ${name}. Don't commit unless I ask.

Start by asking me what I want this theme to tell me at a glance, and suggest two or three ideas based on the metrics available in src/metrics.ts.`;

const HELP = `station: utilitarian RGB for this machine

  station status                 what's running, what each light means, live numbers
  station list                   themes and animations
  station use <theme>            switch theme (remembered)
  station preview <theme> [s]    try a theme for s seconds (default 15), then go back
  station fire <event>           play an animation (push, commit, success, fail, notify, celebrate...)
  station palette [name]         list color palettes, or switch (ocean, ember, aurora, sakura, daylight, mono)
  station behavior <1|2|3>       switch the theme's behavior (the same as Fn+F1 / F2 / F3)
  station learn-fn               teach the daemon your Fn+F1, Fn+F2, Fn+F3 (press them in order within 20 s)
  station brightness <0-100>
  station on | off | toggle
  station new theme <name>       scaffold themes/<name>.ts (hot-reloads on save)
  station new anim <name>        scaffold animations/<name>.ts
  station create [name]          design a theme with Claude: draft file, studio canvas, Claude session
  station run <cmd...>           run a command, fire success or fail on its exit code
`;

switch (cmd) {
  case "status": {
    const s = await state();
    console.log(`theme: ${s.theme}${s.previewing ? " (preview)" : ""}   power: ${s.on ? "on" : "off"}   brightness: ${Math.round(s.brightness * 100)}%   openrgb: ${s.connected ? "connected" : "DISCONNECTED"}`);
    for (const [k, v] of Object.entries(s.legend ?? {})) console.log(`  ${k.padEnd(9)} ${v}`);
    const m = s.metrics;
    console.log(`\ncpu ${m.cpu}%  mem ${m.mem}%  temp ${m.cpuTemp}°C  gpu ${m.gpu ?? "-"}%  commits ${m.commitsHour}/h ${m.commitsToday} today  pushes ${m.pushesHour}/h  market ${m.market}`);
    if (s.error) console.log(`\nlast error: ${s.error}`);
    break;
  }
  case "list": {
    const s = await state();
    console.log("themes:");
    for (const t of s.themes) console.log(`  ${t.name === s.theme ? "●" : " "} ${t.name.padEnd(12)} ${t.description}`);
    console.log("animations:");
    for (const a of s.animations) console.log(`    ${a.name.padEnd(12)} ${a.description}`);
    break;
  }
  case "use": await post("/theme", { name: args[0] ?? "" }); break;
  case "preview": await post("/preview", { name: args[0] ?? "", seconds: args[1] ?? "15" }); break;
  case "fire": await post("/fire", { name: args[0] ?? "" }); break;
  case "palette": {
    if (args[0]) { await post("/palette", { name: args[0] }); break; }
    const s = await state();
    for (const p of s.palettes ?? []) console.log(`  ${p.name === s.palette ? "●" : " "} ${p.name}`);
    break;
  }
  case "behavior": await post("/behavior", { n: args[0] ?? "" }); break;
  case "learn-fn": {
    await post("/learn-fn");
    console.log("Press Fn+F1, then Fn+F2, then Fn+F3 on the keyboard (20 s)...");
    const until = Date.now() + 21000;
    while (Date.now() < until) {
      await Bun.sleep(500);
      const s = await state();
      if (!s.learningFn) {
        console.log(s.fnKeys?.length === 3 ? "Learned. Fn+F1 / F2 / F3 now switch behaviors." : "Nothing arrived from the Fn keys; the keyboard may not report them to the computer.");
        break;
      }
    }
    break;
  }
  case "brightness": await post("/brightness", { value: String(Number(args[0]) / 100) }); break;
  case "on": case "off": await post("/power", { on: String(cmd === "on") }); break;
  case "toggle": await post("/power", { on: "toggle" }); break;
  case "new": {
    const [kind, raw] = args;
    const name = slug(raw ?? "");
    if (!name || !["theme", "anim"].includes(kind)) { console.error("usage: station new theme|anim <name>"); process.exit(1); }
    const file = join(ROOT, kind === "theme" ? "themes" : "animations", `${name}.ts`);
    if (existsSync(file)) { console.error(`${file} already exists`); process.exit(1); }
    writeFileSync(file, kind === "theme" ? THEME_TEMPLATE(name) : ANIM_TEMPLATE(name));
    console.log(file);
    console.log(kind === "theme" ? `station preview ${name}` : `station fire ${name}`);
    break;
  }
  case "create": {
    // Design a theme in conversation: draft file + studio canvas + a Claude Code session with the brief.
    const stamp = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const name = slug(args[0] ?? `draft-${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}`);
    const file = join(ROOT, "themes", `${name}.ts`);
    if (!existsSync(file)) writeFileSync(file, THEME_TEMPLATE(name));
    const url = `${BASE}/studio/${name}`;
    const detach = (cmd: string[]) => { try { Bun.spawn(cmd, { stdio: ["ignore", "ignore", "ignore"] }).unref(); return true; } catch { return false; } };
    detach(["xdg-open", url]);
    const claude = Bun.which("claude") ??
      [join(process.env.HOME ?? "", ".local/state/omarchy/agent-accounts/bin/claude"), join(process.env.HOME ?? "", ".local/bin/claude")].find(existsSync);
    if (!claude) { console.log(`${file}\n${url}\nclaude CLI not found: open a Claude conversation in ${ROOT} yourself.`); break; }
    detach(["xdg-terminal-exec", `--dir=${ROOT}`, claude, BRIEF(name)]);
    console.log(`${file}\n${url}`);
    break;
  }
  case "run": {
    const p = Bun.spawn(args, { stdio: ["inherit", "inherit", "inherit"] });
    const code = await p.exited;
    await post("/fire", { name: code === 0 ? "success" : "fail" });
    process.exit(code);
  }
  default: console.log(HELP);
}

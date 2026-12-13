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
    const r = await fetch(u, { method: "POST", signal: AbortSignal.timeout(1500) });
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

const HELP = `station: utilitarian RGB for this machine

  station status                 what's running, what each light means, live numbers
  station list                   themes and animations
  station use <theme>            switch theme (remembered)
  station preview <theme> [s]    try a theme for s seconds (default 15), then go back
  station fire <event>           play an animation (push, commit, success, fail, notify, celebrate...)
  station brightness <0-100>
  station on | off | toggle
  station new theme <name>       scaffold themes/<name>.ts (hot-reloads on save)
  station new anim <name>        scaffold animations/<name>.ts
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
  case "run": {
    const p = Bun.spawn(args, { stdio: ["inherit", "inherit", "inherit"] });
    const code = await p.exited;
    await post("/fire", { name: code === 0 ? "success" : "fail" });
    process.exit(code);
  }
  default: console.log(HELP);
}

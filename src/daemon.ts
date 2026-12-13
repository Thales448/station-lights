// stationd: owns the lights. Runs the active theme at ~30fps, plays animations over it,
// hot-reloads themes/ and animations/, and takes commands on 127.0.0.1:6743.
import { readdirSync, mkdirSync, writeFileSync, readFileSync, existsSync, watch, renameSync, appendFileSync } from "fs";
import { join, basename } from "path";
import { homedir } from "os";
import { OpenRGB, type Device, type RGB } from "./openrgb";
import { buildLayout, type Key } from "./keyboard";
import { MetricSampler } from "./metrics";
import { Frame, type Theme, type Animation } from "./api";
import { scale } from "./color";
import { watchGit } from "./gitwatch";
import { buildGuide } from "./guide-build";

let guideHtml: Promise<string> | null = null; // rebuilt after any theme or animation change
let version = 0; // bumps on every theme/animation change; the studio reloads when it moves

const ROOT = join(import.meta.dir, "..");
const THEMES = join(ROOT, "themes");
const ANIMS = join(ROOT, "animations");
const CONFIG_DIR = join(homedir(), ".config", "station-lights");
const CONFIG = join(CONFIG_DIR, "config.json");
const STATE_DIR = join(homedir(), ".local", "state", "station-lights");
const STATE = join(STATE_DIR, "state.json");
const PORT = Number(process.env.STATION_PORT ?? 6743);
const FPS = 30;
const CASE_FPS = 15; // the Omen case controller is a slow HID device

mkdirSync(CONFIG_DIR, { recursive: true });
mkdirSync(STATE_DIR, { recursive: true });

interface Config { theme: string; brightness: number; on: boolean }
const config: Config = { theme: "vitals", brightness: 1, on: true, ...(existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, "utf8")) : {}) };
const saveConfig = () => writeFileSync(CONFIG, JSON.stringify(config, null, 2));

// ---------- module loading with hot reload ----------
function loadDir<T extends { name: string }>(dir: string): Map<string, T> {
  const out = new Map<string, T>();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts")).sort()) {
    const p = join(dir, f);
    try {
      delete require.cache[require.resolve(p)];
      const mod = require(p).default as T;
      if (mod?.name) out.set(mod.name, mod);
    } catch (e) {
      console.error(`[load] ${f}: ${(e as Error).message}`);
    }
  }
  return out;
}

let themes = loadDir<Theme>(THEMES);
let anims = loadDir<Animation>(ANIMS);
for (const [dir, reload] of [[THEMES, () => (themes = loadDir<Theme>(THEMES))], [ANIMS, () => (anims = loadDir<Animation>(ANIMS))]] as const) {
  let pending: Timer | null = null;
  watch(dir, (_e, file) => {
    if (file && !String(file).endsWith(".ts")) return; // notes and other files don't reload themes
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => { reload(); guideHtml = null; version++; console.log(`[reload] ${basename(dir)}`); writeState(); }, 150);
  });
}

// ---------- hardware ----------
interface Rig { client: OpenRGB; caseDev: Device; kbDev: Device; ramDevs: Device[]; layout: Key[]; zone: Record<string, number> }
let rig: Rig | null = null;
let lastCase = "";
let lastKb = "";
let lastRam: string[] = [];

/** Resample a bottom-to-top column of colors onto n LEDs. */
function resample(col: RGB[], n: number): RGB[] {
  return Array.from({ length: n }, (_, i) => col[Math.round((i / Math.max(1, n - 1)) * (col.length - 1))]);
}

async function connect(): Promise<Rig> {
  const client = await new OpenRGB().connect();
  const devs = await client.devices();
  const caseDev = devs.find((d) => d.zones.some((z) => /Front Top Fan/i.test(z.name)));
  const kbDev = devs.find((d) => d.zones.some((z) => /keyboard/i.test(z.name)));
  if (!caseDev || !kbDev) throw new Error(`expected an Omen case and a keyboard, found: ${devs.map((d) => d.name).join(", ")}`);
  // OpenRGB device type 1 is DRAM. Sticks appear here once OpenRGB can detect them.
  const ramDevs = devs.filter((d) => d.type === 1 || /dram|fury.*ddr/i.test(d.name)).slice(0, 2);
  for (const d of [caseDev, kbDev, ...ramDevs]) client.setCustomMode(d.index);
  const zone: Record<string, number> = {};
  caseDev.zones.forEach((z, i) => (zone[z.name] = i));
  lastCase = lastKb = "";
  lastRam = [];
  console.log(`[rig] ${caseDev.name} + ${kbDev.name} (${kbDev.leds.length} keys) + ${ramDevs.length} RAM sticks`);
  return { client, caseDev, kbDev, ramDevs, layout: buildLayout(kbDev.leds), zone };
}

function push(f: Frame) {
  if (!rig) return;
  const k = config.on ? config.brightness : 0;
  const c = (x: RGB) => scale(x, k).map((v) => Math.round(Math.max(0, Math.min(255, v)))) as RGB;
  const caseColors: RGB[] = rig.caseDev.zones.map((z) => {
    switch (z.name) {
      case "Front Top Fan": return c(f.fans.top);
      case "Front Middle Fan": case "Front Fan": return c(f.fans.middle);
      case "Front Bottom Fan": return c(f.fans.bottom);
      case "CPU Cooler": return c(f.cpu);
      case "Omen Logo": return c(f.logo);
      case "Light Bar": return c(f.bar);
      default: return [0, 0, 0];
    }
  });
  const kb = f.keys.map(c);
  const now = performance.now();
  const caseKey = caseColors.join();
  if (caseKey !== lastCase && now - lastCaseAt >= 1000 / CASE_FPS) {
    rig.client.updateLeds(rig.caseDev.index, caseColors);
    lastCase = caseKey; lastCaseAt = now;
  }
  const kbKey = kb.join();
  if (kbKey !== lastKb) { rig.client.updateLeds(rig.kbDev.index, kb); lastKb = kbKey; }
  // OpenRGB lists DRAM LEDs top to bottom on most sticks; frames are bottom to top. Flip with STATION_RAM_FLIP=0.
  rig.ramDevs.forEach((d, i) => {
    let col = resample(f.ram[i] ?? f.ram[0], d.leds.length).map(c);
    if (process.env.STATION_RAM_FLIP !== "0") col = col.reverse();
    const key = col.join();
    if (key !== lastRam[i]) { rig!.client.updateLeds(d.index, col); lastRam[i] = key; }
  });
}
let lastCaseAt = 0;

// ---------- render loop ----------
const metrics = new MetricSampler().start();
let themeStart = performance.now();
let preview: { name: string; until: number } | null = null;
const playing: { anim: Animation; start: number }[] = [];
let lastFrame = performance.now();
let lastError = "";

function activeTheme(): Theme | undefined {
  if (preview && performance.now() < preview.until) return themes.get(preview.name);
  preview = null;
  return themes.get(config.theme) ?? themes.values().next().value;
}

function tick() {
  if (!rig) return;
  const now = performance.now();
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  const f = new Frame(rig.layout, rig.kbDev.leds.length);
  const theme = activeTheme();
  try {
    theme?.render(f, { t: (now - themeStart) / 1000, dt, m: metrics.m });
  } catch (e) {
    report(`theme ${theme?.name}: ${(e as Error).message}`);
  }
  for (let i = playing.length - 1; i >= 0; i--) {
    const { anim, start } = playing[i];
    const t = (now - start) / 1000;
    if (t >= anim.duration) { playing.splice(i, 1); continue; }
    try { anim.render(f, { t, dt, m: metrics.m, p: t / anim.duration }); }
    catch (e) { report(`animation ${anim.name}: ${(e as Error).message}`); playing.splice(i, 1); }
  }
  lastOut = f;
  try { push(f); } catch (e) { report(`push: ${(e as Error).message}`); rig = null; }
}
let lastOut: Frame | null = null;

const hx = (c: RGB) => c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** The frame the lights are showing, as compact hex, for the bar menu and the studio. */
function frameJson() {
  const f = lastOut;
  if (!f) return { ok: false };
  const k = config.on ? 1 : 0;
  const o = (c: RGB) => hx(scale(c, k));
  return {
    ok: true, theme: activeTheme()?.name,
    fans: [o(f.fans.top), o(f.fans.middle), o(f.fans.bottom)], cpu: o(f.cpu), logo: o(f.logo),
    ram: f.ram.map((s) => s.map(o)), keys: f.keys.map(o),
  };
}

function report(msg: string) {
  if (msg !== lastError) console.error(`[error] ${msg}`);
  lastError = msg;
}

async function ensureRig() {
  if (rig) return;
  try { rig = await connect(); lastError = ""; } catch (e) { report(`openrgb: ${(e as Error).message}`); }
}
await ensureRig();
setInterval(ensureRig, 5000);
setInterval(tick, 1000 / FPS);

// ---------- state file (the bar widget watches this) ----------
function writeState() {
  const m = metrics.m;
  const theme = activeTheme();
  const state = {
    running: true,
    connected: !!rig,
    on: config.on,
    brightness: config.brightness,
    theme: theme?.name ?? null,
    previewing: preview?.name ?? null,
    legend: theme?.legend ?? {},
    readout: (() => { try { return theme?.readout?.(m) ?? {}; } catch { return {}; } })(),
    ramSticks: rig?.ramDevs.length ?? 0,
    themes: [...themes.values()].map((t) => ({ name: t.name, description: t.description })),
    animations: [...anims.values()].map((a) => ({ name: a.name, description: a.description })),
    lastEvent: metrics.eventLog.at(-1) ?? null,
    error: lastError || null,
    metrics: {
      cpu: Math.round(m.cpu * 100), mem: Math.round(m.mem * 100), cpuTemp: Math.round(m.cpuTemp),
      gpu: m.gpu < 0 ? null : Math.round(m.gpu * 100), commitsHour: m.commitsHour, commitsToday: m.commitsToday,
      pushesHour: m.pushesHour, market: m.market.phase,
    },
  };
  const json = JSON.stringify(state, null, 2);
  if (json === lastState) return;
  lastState = json;
  writeFileSync(STATE + ".tmp", json);
  renameSync(STATE + ".tmp", STATE);
}
let lastState = "";
setInterval(writeState, 3000);
writeState();

// ---------- control API ----------
function fire(name: string): boolean {
  metrics.eventLog.push({ name, at: Date.now() });
  const anim = anims.get(name);
  if (anim) playing.push({ anim, start: performance.now() });
  writeState();
  return !!anim;
}

watchGit((event, repo) => { console.log(`[git] ${event} in ${repo}`); fire(event); });

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch(req) {
    const u = new URL(req.url);
    const q = (k: string) => u.searchParams.get(k) ?? "";
    const ok = (body: unknown = { ok: true }) => { writeState(); return Response.json(body); };
    // Only this machine, by name: blocks DNS-rebinding pages from reading or driving the lights.
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.get("host") ?? "")) return new Response("forbidden", { status: 403 });
    if (u.pathname === "/frame") return Response.json(frameJson());
    if (u.pathname === "/layout") return Response.json(rig ? rig.layout.map((k) => [k.index, k.x, k.y, k.w]) : []);
    if (u.pathname === "/version") return Response.json({ version });
    if (u.pathname === "/state") return new Response(lastState, { headers: { "content-type": "application/json" } });
    if (u.pathname === "/metrics")
      return Response.json({ theme: activeTheme()?.name, on: config.on, connected: !!rig, ramSticks: rig?.ramDevs.length ?? 0, m: metrics.m });
    if (u.pathname === "/" || u.pathname === "/guide" || u.pathname.startsWith("/studio/")) {
      guideHtml ??= buildGuide().catch((e) => `<!DOCTYPE html><meta http-equiv="refresh" content="2"><pre>guide build failed (retrying): ${String(e).replace(/</g, "&lt;")}</pre>`);
      return guideHtml.then((h) => new Response(h, { headers: { "content-type": "text/html; charset=utf-8" } }));
    }
    if (req.method !== "POST") return new Response("POST only", { status: 405 });
    // A custom header forces a CORS preflight, which this server never answers, so other websites can't POST here.
    if (req.headers.get("x-station") !== "1") return new Response("missing x-station header", { status: 403 });
    switch (u.pathname) {
      case "/note": {
        // The studio canvas leaves design notes for the AI conversation building the theme.
        const name = q("theme");
        if (!/^[a-z0-9-]{1,40}$/.test(name) || !existsSync(join(THEMES, `${name}.ts`))) return Response.json({ ok: false, error: "no such theme" }, { status: 404 });
        const part = q("part").replace(/[^a-z]/g, "").slice(0, 12);
        const color = /^#[0-9a-f]{6}$/i.test(q("color")) ? q("color") : "";
        const text = q("text").replace(/[\r\n]+/g, " ").slice(0, 400);
        appendFileSync(join(THEMES, `${name}.notes.md`), `- ${new Date().toLocaleString()} · ${part || "general"}${color ? ` · ${color}` : ""}: ${text}\n`);
        return Response.json({ ok: true });
      }
      case "/theme": {
        if (!themes.has(q("name"))) return Response.json({ ok: false, error: `no theme ${q("name")}` }, { status: 404 });
        config.theme = q("name"); preview = null; themeStart = performance.now(); saveConfig();
        return ok();
      }
      case "/preview": {
        if (!themes.has(q("name"))) return Response.json({ ok: false, error: `no theme ${q("name")}` }, { status: 404 });
        preview = { name: q("name"), until: performance.now() + Number(q("seconds") || 15) * 1000 }; themeStart = performance.now();
        return ok();
      }
      case "/fire": return ok({ ok: true, animated: fire(q("name")) });
      case "/brightness": config.brightness = Math.max(0, Math.min(1, Number(q("value")))); saveConfig(); return ok();
      case "/power": config.on = q("on") === "toggle" ? !config.on : q("on") !== "false"; saveConfig(); return ok();
      case "/reload": themes = loadDir(THEMES); anims = loadDir(ANIMS); guideHtml = null; return ok();
    }
    return new Response("not found", { status: 404 });
  },
});

const shutdown = () => {
  try { writeFileSync(STATE, JSON.stringify({ running: false })); } catch {}
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
console.log(`[stationd] theme=${config.theme} listening on 127.0.0.1:${PORT}`);

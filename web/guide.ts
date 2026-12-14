// The visual guide. Runs the real themes and animations against live numbers (when served by stationd)
// or simulated ones (anywhere else), and paints a drawing of the case, side window and keyboard.
import { Frame, PALETTES, paletteByName, gradient, type Theme, type Animation, type Metrics, type RGB } from "../src/api";
import { buildLayout, DEFAULT_LED_NAMES } from "../src/keyboard";
import { themes, animations } from "./registry.gen";

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const layout = buildLayout(DEFAULT_LED_NAMES);
const css = (c: RGB) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(",")})`;
const lum = (c: RGB) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// ---------- metrics: simulated or live ----------
const PHASE_MIN = { closed: 0, pre: 330, open: 390, after: 240 } as const;
type Sim = { cpu: number; mem: number; temp: number; gpu: number; rx: number; tx: number; rd: number; wr: number;
  ch: number; ct: number; ph: number; phase: keyof typeof PHASE_MIN; prog: number; kpm: number };

const PRESETS: Record<string, Sim> = {
  Idle:        { cpu: 4, mem: 32, temp: 42, gpu: 2, rx: 3.2, tx: 2.8, rd: 3, wr: 3.5, ch: 0, ct: 2, ph: 0, phase: "closed", prog: 0, kpm: 0 },
  Coding:      { cpu: 22, mem: 48, temp: 55, gpu: 12, rx: 4.6, tx: 4, rd: 4.5, wr: 5, ch: 4, ct: 9, ph: 1, phase: "open", prog: 55, kpm: 240 },
  Compiling:   { cpu: 92, mem: 71, temp: 81, gpu: 8, rx: 4, tx: 3.5, rd: 7.4, wr: 7.1, ch: 2, ct: 6, ph: 0, phase: "open", prog: 30, kpm: 30 },
  Gaming:      { cpu: 58, mem: 64, temp: 74, gpu: 97, rx: 5.5, tx: 4.8, rd: 6, wr: 4, ch: 0, ct: 3, ph: 0, phase: "after", prog: 40, kpm: 60 },
  Downloading: { cpu: 14, mem: 40, temp: 52, gpu: 4, rx: 7.9, tx: 5.2, rd: 4, wr: 7.8, ch: 1, ct: 4, ph: 0, phase: "pre", prog: 70, kpm: 0 },
  Overheating: { cpu: 99, mem: 94, temp: 93, gpu: 90, rx: 4, tx: 4, rd: 5, wr: 5, ch: 0, ct: 1, ph: 0, phase: "open", prog: 94, kpm: 0 },
};
let sim: Sim = { ...PRESETS.Coding };

function simMetrics(t: number): Metrics {
  const cpu = sim.cpu / 100;
  const cores = Array.from({ length: 24 }, (_, i) =>
    clamp01(cpu * (0.55 + 0.9 * (0.5 + 0.5 * Math.sin(t * 0.9 + i * 2.1)) * (0.6 + 0.4 * Math.sin(t * 0.37 + i)))));
  const len = PHASE_MIN[sim.phase];
  return {
    cpu, cores, mem: sim.mem / 100, swap: 0, load1: cpu, cpuTemp: sim.temp, gpu: sim.gpu / 100, gpuTemp: 50,
    netRx: 10 ** sim.rx, netTx: 10 ** sim.tx, diskRead: 10 ** sim.rd, diskWrite: 10 ** sim.wr,
    commitsHour: sim.ch, commitsToday: sim.ct, pushesHour: sim.ph, eventsHour: sim.ch + sim.ph,
    market: { phase: sim.phase, progress: sim.phase === "closed" ? 0 : sim.prog / 100, minutesLeft: (1 - sim.prog / 100) * len },
    typing: simTyping(sim.kpm),
  };
}

// A pretend typist. stationd never sends real key names to the page, so the canvas always shows simulated
// presses: at the slider's speed, or at your real speed in live mode. Letters and Space, like ordinary typing.
const TYPED = "ETAOINSHRDLUCMFWYPGBVK".split("").concat(["Space", "Space", "Space", "Backspace", "Enter", "Left Shift", ".", ","]);
const typist = { presses: [] as { key: string; at: number }[], lastAt: 0, streakStart: 0, lastTick: 0 };
function simTyping(kpm: number): Metrics["typing"] {
  const now = Date.now();
  const dt = typist.lastTick ? Math.min(0.2, (now - typist.lastTick) / 1000) : 0;
  typist.lastTick = now;
  // Bursts: type for a while, pause, type again. Poisson presses at kpm while in a burst.
  const bursting = Math.sin(now / 1000 * 0.7) > -0.6;
  if (kpm > 0 && bursting && Math.random() < (kpm / 60) * dt) {
    if (now - typist.lastAt > 3000) typist.streakStart = now;
    typist.lastAt = now;
    typist.presses.push({ key: TYPED[Math.floor(Math.random() * TYPED.length)], at: now });
  }
  while (typist.presses.length && now - typist.presses[0].at > 3000) typist.presses.shift();
  const idle = typist.lastAt ? (now - typist.lastAt) / 1000 : 1e6;
  return { kpm, idle, streak: idle <= 3 ? (now - typist.streakStart) / 1000 : 0, lastAt: typist.lastAt, presses: typist.presses };
}

let live: { theme?: string; ramSticks: number; m: Metrics; connected: boolean; palette?: string } | null = null;
let useLive = false;
const served = location.protocol.startsWith("http") && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);

async function poll() {
  try {
    const r = await fetch("/metrics", { cache: "no-store" });
    if (!r.ok) throw 0;
    const first = !live;
    live = await r.json();
    if (first) { useLive = true; renderMode(); renderActions(); renderRam(); }
    else { renderActions(); }
    // Follow the PC's palette (the bar menu or CLI may change it), unless a click here is still in flight.
    if (live?.palette && live.palette !== palette.name && performance.now() - pickedAt > 1500) { palette = paletteByName(live.palette); renderPalettes(); }
  } catch { if (live) { live = null; useLive = false; renderMode(); } }
}

const post = (path: string) => fetch(path, { method: "POST", headers: { "x-station": "1" } }).catch(() => {});

// ---------- color palette ----------
// Live: the palette the PC is using, and a click changes the real lights. Offline: remembered in this browser.
let palette = paletteByName(localStorage.getItem("station-palette") ?? undefined);
let pickedAt = -1e9;
const toHex = (c: RGB) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
function renderPalettes() {
  const box = $("#palettes");
  box.innerHTML = `<span class="lbl">Colors</span>` + PALETTES.map((p) => {
    const stops = [0, 0.25, 0.5, 0.75, 1].map((v) => toHex(gradient(p.ramp, v))).join(",");
    return `<button data-p="${p.name}" aria-pressed="${p.name === palette.name}"><span class="sw" style="background:linear-gradient(90deg,${stops})"></span>${p.label}</button>`;
  }).join("");
  box.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", () => {
    palette = paletteByName(b.dataset.p);
    pickedAt = performance.now();
    localStorage.setItem("station-palette", palette.name);
    if (useLive && live) post(`/palette?name=${encodeURIComponent(palette.name)}`);
    renderPalettes();
  }));
}
renderPalettes();
if (served) { poll(); setInterval(poll, 500); }

// ---------- theme selection ----------
/** /studio/<name>: the canvas for designing one theme with Claude. */
const studio = served ? (location.pathname.match(/^\/studio\/([a-z0-9-]{1,40})$/)?.[1] ?? null) : null;
let theme: Theme =
  themes.find((t) => t.name === (studio ?? location.hash.slice(1))) ?? themes.find((t) => t.name === "vitals") ?? themes[0];
let themeStart = performance.now();
const playing: { a: Animation; start: number; btn?: HTMLElement }[] = [];

function renderTabs() {
  $("#tabs").innerHTML = themes.map((t) => `<button role="tab" data-t="${t.name}">${t.name}</button>`).join("");
  $$("#tabs button").forEach((b) => b.addEventListener("click", () => select(b.dataset.t!)));
}

function select(name: string) {
  const t = themes.find((x) => x.name === name);
  if (!t) return;
  theme = t;
  themeStart = performance.now();
  if (location.hash.slice(1) !== name) history.replaceState(null, "", "#" + name);
  $$("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.t === name)));
  $("#t-name").textContent = t.name;
  $("#t-explain").textContent = t.explain ?? t.description;
  for (const el of $$("[data-tag]")) {
    const part = el.dataset.tag as keyof typeof t.legend;
    if (part === "logo") continue;
    el.querySelector(".m")!.textContent = t.legend[part] ?? "Not used by this theme";
    el.classList.toggle("dim", !t.legend[part]);
  }
  relay();
  renderActions();
}
window.addEventListener("hashchange", () => select(location.hash.slice(1)));

/** Re-run the keyboard lay-down so a theme switch reads as a fresh start. */
function relay() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.body.classList.add("boot");
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove("boot")));
}

function renderActions() {
  const box = $("#t-actions");
  if (!useLive || !live) { box.innerHTML = ""; return; }
  const running = live.theme === theme.name;
  const key = `${theme.name}:${running}`;
  if (box.dataset.k === key) return;
  box.dataset.k = key;
  box.innerHTML = running
    ? `<span class="on">● Running on your PC</span>`
    : `<button id="try">Preview on my PC</button><button id="use">Use on my PC</button>`;
  $("#try")?.addEventListener("click", () => post(`/preview?name=${encodeURIComponent(theme.name)}&seconds=20`));
  $("#use")?.addEventListener("click", () => post(`/theme?name=${encodeURIComponent(theme.name)}`));
}

function renderMode() {
  const on = useLive && !!live;
  $("#mode").classList.toggle("live", on);
  $("#mode").innerHTML = on ? `<span class="dot"></span><b>Live</b> numbers from this PC` : `<span class="dot"></span>Simulated numbers`;
  $("#sim-title").textContent = on ? "Live numbers (drag a slider to switch to the simulator)" : "Simulator";
  const btn = $<HTMLButtonElement>("#mode-btn");
  btn.hidden = !live;
  btn.textContent = on ? "Use the simulator" : "Use live numbers";
  renderActions();
}
$("#mode-btn").addEventListener("click", () => { useLive = !useLive; renderMode(); });

function renderRam() {
  if (!live) return;
  $("#ram-status").textContent = live.ramSticks
    ? `OpenRGB sees ${live.ramSticks} stick${live.ramSticks > 1 ? "s" : ""}: they are lit by the active theme.`
    : "Not lit yet on this PC: OpenRGB can't see the sticks, because the kernel's spd5118 temperature driver holds the memory's ID chip.";
}

// ---------- drawing ----------
const BLADES = `<svg viewBox="-50 -50 100 100" aria-hidden="true">${Array.from({ length: 7 }, (_, i) =>
  `<path transform="rotate(${(i * 360) / 7})" d="M0 0C8-14 30-20 44-8C34-2 16 6 0 0Z"/>`).join("")}<circle r="12"/></svg>`;
$$(".fan").forEach((f) => (f.innerHTML = BLADES));

const sticks = $$(".stick");
sticks.forEach((s) => (s.innerHTML = Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join("")));
const ramLeds = sticks.map((s) => [...s.querySelectorAll<HTMLElement>("i")]);

const SHORT: Record<string, string> = {
  Escape: "Esc", "Print Screen": "PrtSc", "Scroll Lock": "ScrLk", "Pause/Break": "Pause", Backspace: "Bksp",
  Insert: "Ins", "Page Up": "PgUp", "Page Down": "PgDn", Delete: "Del", "Caps Lock": "Caps", "Left Shift": "Shift",
  "Right Shift": "Shift", "Left Control": "Ctrl", "Left Windows": "Super", "Left Alt": "Alt", "Right Alt": "Alt",
  "Right Fn": "Fn", "Right Control": "Ctrl", "Up Arrow": "↑", "Left Arrow": "←", "Down Arrow": "↓", "Right Arrow": "→",
  "\\ (ANSI)": "\\", Space: "", Tab: "Tab", Enter: "Enter", Menu: "Menu",
};
const W = 18.25, H = 6.25, GAP = 0.08;
$("#kb").innerHTML = layout.map((k, i) =>
  `<div class="key" style="--i:${i};left:${((k.x - k.w / 2 + GAP / 2) / W) * 100}%;top:${((k.y - 0.5 + GAP / 2) / H) * 100}%;width:${((k.w - GAP) / W) * 100}%;height:${((1 - GAP) / H) * 100}%"></div>`).join("");
const keyEls = $$("#kb .key");
layout.forEach((k, i) => (keyEls[i].textContent = SHORT[k.name] ?? k.name));

const part = (p: string) => $$(`[data-part="${p}"]`);
const fans = { top: part("top")[0], middle: part("middle")[0], bottom: part("bottom")[0] };
const cooler = part("cpu")[0];
const logoEls = part("logo");
const tags = Object.fromEntries($$("[data-tag]").map((t) => [t.dataset.tag!, t]));

// Hovering a label marks its light, and the other way round.
for (const [name, tag] of Object.entries(tags)) {
  const els = [tag, ...part(name)];
  for (const el of els) {
    el.addEventListener("mouseenter", () => els.forEach((e) => e.classList.add("focus")));
    el.addEventListener("mouseleave", () => els.forEach((e) => e.classList.remove("focus")));
  }
}

function paint(f: Frame, m: Metrics) {
  for (const k of ["top", "middle", "bottom"] as const) {
    fans[k].style.setProperty("--c", css(f.fans[k]));
    tags[k].style.setProperty("--c", css(f.fans[k]));
  }
  cooler.style.setProperty("--c", css(f.cpu));
  tags.cpu.style.setProperty("--c", css(f.cpu));
  logoEls.forEach((e) => e.style.setProperty("--c", css(f.logo)));
  ramLeds.forEach((leds, s) => leds.forEach((el, i) => el.style.setProperty("--c", css(f.ram[s][i]))));
  tags.ram.style.setProperty("--c", css(f.ram[0][11]));
  layout.forEach((k, i) => {
    const c = f.keys[k.index];
    keyEls[i].style.backgroundColor = css(c);
    keyEls[i].style.color = lum(c) > 0.5 ? "#111" : "#ffffffb0";
  });
  let r: Record<string, string> = {};
  try { r = theme.readout?.(m) ?? {}; } catch {}
  for (const [name, tag] of Object.entries(tags)) {
    const v = tag.querySelector(".v");
    if (v) v.textContent = r[name] ?? "";
  }
}

// ---------- animations ----------
$("#anims").innerHTML = animations.map((a, i) =>
  `<div class="card"><b>${a.name}</b><span>${a.when ?? ""}</span><span>${a.description}</span><button data-a="${i}">Play<i></i></button></div>`).join("");
$$("#anims button").forEach((b) => b.addEventListener("click", () => {
  const a = animations[Number(b.dataset.a)];
  playing.push({ a, start: performance.now(), btn: b.querySelector("i") as HTMLElement });
  if (useLive && live) post(`/fire?name=${encodeURIComponent(a.name)}`);
}));

// ---------- simulator controls ----------
const fmtRate = (x: number) => { const b = 10 ** x; return b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB/s` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : b >= 1e3 ? `${(b / 1e3).toFixed(0)} KB/s` : `${b.toFixed(0)} B/s`; };
const SLIDERS: [keyof Sim, string, number, number, number, (v: number) => string][] = [
  ["cpu", "CPU load", 0, 100, 1, (v) => `${v}%`],
  ["mem", "Memory used", 0, 100, 1, (v) => `${v}%`],
  ["temp", "CPU temperature", 30, 100, 1, (v) => `${v} °C`],
  ["gpu", "GPU load", 0, 100, 1, (v) => `${v}%`],
  ["rx", "Download", 0, 9, 0.1, fmtRate],
  ["tx", "Upload", 0, 9, 0.1, fmtRate],
  ["rd", "Disk read", 0, 9, 0.1, fmtRate],
  ["wr", "Disk write", 0, 9, 0.1, fmtRate],
  ["ch", "Commits this hour", 0, 12, 1, String],
  ["ct", "Commits today", 0, 30, 1, String],
  ["ph", "Pushes this hour", 0, 8, 1, String],
  ["prog", "Through the market phase", 0, 100, 1, (v) => `${v}%`],
  ["kpm", "Typing speed", 0, 500, 10, (v) => `${v} keys/min`],
];
$("#presets").innerHTML = Object.keys(PRESETS).map((p) => `<button data-p="${p}">${p}</button>`).join("");
$("#sliders").innerHTML =
  SLIDERS.map(([k, label, min, max, step]) =>
    `<div class="sl"><label for="s-${k}">${label} <b id="o-${k}"></b></label><input type="range" id="s-${k}" min="${min}" max="${max}" step="${step}"></div>`).join("") +
  `<div class="sl"><label for="s-phase">Market phase <b></b></label><select id="s-phase">
    <option value="closed">Closed</option><option value="pre">Pre-market</option><option value="open">Open</option><option value="after">After-hours</option></select></div>`;

function syncSliders() {
  for (const [k, , , , , fmt] of SLIDERS) {
    ($(`#s-${k}`) as HTMLInputElement).value = String(sim[k]);
    $(`#o-${k}`).textContent = fmt(sim[k] as number);
  }
  ($("#s-phase") as HTMLSelectElement).value = sim.phase;
}
function toSim() { if (useLive) { useLive = false; renderMode(); } }
for (const [k, , , , , fmt] of SLIDERS) {
  $(`#s-${k}`).addEventListener("input", (e) => {
    if (useLive && live) sim = fromLive(live.m);
    toSim();
    (sim as any)[k] = Number((e.target as HTMLInputElement).value);
    $(`#o-${k}`).textContent = fmt(sim[k] as number);
  });
}
$("#s-phase").addEventListener("change", (e) => { toSim(); sim.phase = (e.target as HTMLSelectElement).value as Sim["phase"]; });
$$("#presets button").forEach((b) => b.addEventListener("click", () => { toSim(); sim = { ...PRESETS[b.dataset.p!] }; syncSliders(); }));

/** Live metrics expressed as slider positions, so the simulator starts from where the PC is. */
function fromLive(m: Metrics): Sim {
  const lg = (b: number) => Math.round(Math.log10(Math.max(1, b)) * 10) / 10;
  return { cpu: Math.round(m.cpu * 100), mem: Math.round(m.mem * 100), temp: Math.round(m.cpuTemp), gpu: Math.max(0, Math.round(m.gpu * 100)),
    rx: lg(m.netRx), tx: lg(m.netTx), rd: lg(m.diskRead), wr: lg(m.diskWrite), ch: m.commitsHour, ct: m.commitsToday,
    ph: m.pushesHour, phase: m.market.phase, prog: Math.round(m.market.progress * 100), kpm: Math.round(m.typing?.kpm ?? 0) };
}

$("#copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("#snip").textContent ?? ""); $("#copy").textContent = "Copied"; }
  catch { $("#copy").textContent = "Select the text to copy"; }
});

// ---------- loop ----------
let last = performance.now(), lastPaint = 0, lastSync = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  if (now - lastPaint < 33) return;
  lastPaint = now;
  const dt = (now - last) / 1000;
  last = now;
  const t = (now - themeStart) / 1000;
  const m = useLive && live ? { ...live.m, typing: simTyping(live.m.typing?.kpm ?? 0) } : simMetrics(now / 1000);
  const f = new Frame(layout, layout.length);
  try { theme.render(f, { t, dt, m, palette }); } catch (e) { console.error(e); }
  for (let i = playing.length - 1; i >= 0; i--) {
    const { a, start, btn } = playing[i];
    const at = (now - start) / 1000;
    if (at >= a.duration) { playing.splice(i, 1); if (btn) btn.style.width = "0"; continue; }
    if (btn) btn.style.width = `${(at / a.duration) * 100}%`;
    try { a.render(f, { t: at, dt, m, palette, p: at / a.duration }); } catch (e) { console.error(e); }
  }
  paint(f, m);
  if (useLive && live && now - lastSync > 500) { sim = fromLive(live.m); syncSliders(); lastSync = now; }
}

// ---------- studio ----------
if (studio) {
  document.body.classList.add("studio");
  ($("#studio") as HTMLElement).hidden = false;
  $("#studio-name").textContent = studio;
  if (theme.name !== studio) {
    $("#studio-wait").hidden = false; // the file doesn't load yet (new, or a syntax error): keep waiting for edits
  }
  // Claude edits themes/<name>.ts; every save bumps /version and this page reloads with the new code.
  let seen: number | null = null;
  setInterval(async () => {
    try {
      const { version } = await (await fetch("/version", { cache: "no-store" })).json();
      if (seen !== null && version !== seen) location.reload();
      seen = version;
    } catch {}
  }, 1000);
  // Mirror on the real lights by re-arming a short preview while the toggle is on.
  let mirror: Timer | null = null;
  const mbtn = $<HTMLButtonElement>("#mirror");
  // Only while this tab is on screen: a forgotten canvas in a background tab must not keep taking over the
  // lights (browsers throttle background timers, so it would flicker between this draft and the real theme).
  const visible = () => document.visibilityState === "visible";
  // click=1 marks a real press of the button; the engine ignores canvas re-arms until it has seen one
  // since the last theme change, so a forgotten tab can never take the lights back.
  const arm = (click = false) => { if (visible()) post(`/preview?name=${encodeURIComponent(studio)}&seconds=30${click ? "&click=1" : ""}`); };
  document.addEventListener("visibilitychange", () => {
    if (!mirror) return;
    if (visible()) arm();
    else post(`/unpreview?name=${encodeURIComponent(studio)}`);
  });
  const setMirror = (on: boolean) => {
    if (mirror) clearInterval(mirror);
    mirror = on ? setInterval(() => arm(), 25_000) : null;
    if (!on) post(`/unpreview?name=${encodeURIComponent(studio)}`);
    mbtn.setAttribute("aria-pressed", String(on));
    mbtn.textContent = on ? "Showing on my PC" : "Show on my PC";
    try { sessionStorage.setItem("mirror", on ? "1" : ""); } catch {}
  };
  const toggleMirror = () => {
    const on = !mirror;
    setMirror(on);
    if (on) arm(true);
  };
  mbtn.addEventListener("click", toggleMirror);
  let restore = false;
  try { restore = sessionStorage.getItem("mirror") === "1"; } catch {}
  if (restore) setMirror(true);

  // Click any light to leave a color note for the conversation.
  const PARTS: Record<string, string> = { top: "Top fan", middle: "Middle fan", bottom: "Bottom fan", cpu: "CPU cooler", ram: "RAM sticks", logo: "Logo", keyboard: "Keyboard" };
  const form = $<HTMLFormElement>("#note-form");
  const pick = (p: string, color: string) => {
    form.dataset.part = p;
    $("#note-part").textContent = PARTS[p] ?? p;
    ($("#note-color") as HTMLInputElement).value = color;
    ($("#note-text") as HTMLInputElement).focus();
  };
  const hexOf = (el: HTMLElement) => {
    const m = getComputedStyle(el).getPropertyValue("--c").match(/\d+/g) ?? getComputedStyle(el).backgroundColor.match(/\d+/g);
    return m ? "#" + m.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, "0")).join("") : "#3b82f6";
  };
  for (const p of Object.keys(PARTS)) for (const el of part(p)) {
    el.style.cursor = "crosshair";
    el.addEventListener("click", (e) => {
      const target = (e.target as HTMLElement).closest(".key, .stick i") as HTMLElement | null;
      pick(p, hexOf(target ?? el));
      if (p === "keyboard" && target) ($("#note-text") as HTMLInputElement).placeholder = `${target.textContent || "Space"} key: what should it show?`;
    });
  }
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = ($("#note-text") as HTMLInputElement).value.trim();
    if (!text) return;
    const color = ($("#note-color") as HTMLInputElement).value;
    const p = form.dataset.part ?? "general";
    await post(`/note?theme=${encodeURIComponent(studio)}&part=${encodeURIComponent(p)}&color=${encodeURIComponent(color)}&text=${encodeURIComponent(text)}`);
    const li = document.createElement("li");
    li.textContent = `${PARTS[p] ?? "General"} · ${color}: ${text}`;
    $("#note-list").prepend(li);
    ($("#note-text") as HTMLInputElement).value = "";
  });
}

renderTabs();
syncSliders();
select(theme.name);
renderMode();
requestAnimationFrame(frame);
requestAnimationFrame(() => setTimeout(() => document.body.classList.remove("boot"), 60));

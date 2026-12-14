// typing: the station answers your typing. Every key sends a ripple across the keyboard and a pulse
// up the RAM, the CPU cooler beats with each press, typing speed sets the color, and a long streak fills the RAM.
// Colors come from the palette picked in the bar menu or the guide (ctx.palette).
import { defineTheme, mix, scale, breathe, gradient, clamp01, type Metrics } from "../src/api";

const FAST_KPM = 400;                 // the top of the speed scale
const STREAK_FULL = 600;              // seconds of unbroken typing that fill a RAM stick (10 min)
const SETTLE = 30;                    // seconds idle before everything has settled into the tide
const RIPPLE_SPEED = 10;              // keys per second the ring travels across the keyboard
const RIPPLE_LIFE = 1.4;              // seconds a keyboard ripple lasts
const RAM_RISE = 0.45;                // seconds a pulse takes to climb a RAM stick

const speed = (m: Metrics) => clamp01(m.typing.kpm / FAST_KPM);
const awake = (m: Metrics) => clamp01(1 - m.typing.idle / SETTLE);   // 1 while typing, 0 once settled
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default defineTheme({
  name: "typing",
  description: "Your typing: ripples from every key, pulses inside the case, speed on the fans",
  explain:
    "Every key you press sends a ring of light across the keyboard, a pulse up the RAM and a beat on the CPU cooler. " +
    "The color is your typing speed, from the low end of the palette when slow to its bright end when you're flying. " +
    "Keep typing without a pause and the RAM fills up; stop for half a minute and the whole station settles into a slow tide.",
  legend: {
    top: "Typing speed (color and breathing, 0–400 keys/min)",
    middle: "Current streak, brightening toward 10 minutes",
    bottom: "Time since your last key: bright just now, dark after 30 s",
    cpu: "Beats on every keypress",
    logo: "Typing speed, dimmed",
    ram: "A pulse climbs both sticks on every key; stick 1 fills with your streak, stick 2 with your speed",
    keyboard: "A ripple from every key you press, in your speed color; a slow tide when idle",
  },
  readout: (m) => ({
    top: `${Math.round(m.typing.kpm)} keys/min`,
    middle: m.typing.streak > 0 ? `streak ${mmss(m.typing.streak)}` : "no streak",
    bottom: m.typing.idle < 1e5 ? `last key ${Math.round(m.typing.idle)} s ago` : "no keys yet",
    cpu: m.typing.idle < 1 ? "typing" : "quiet",
    logo: `${Math.round(m.typing.kpm)} keys/min`,
    ram: `streak ${mmss(m.typing.streak)}`,
    keyboard: `${m.typing.presses.length} keys in the last 3 s`,
  }),
  render(f, { t, m, palette: P }) {
    const v = speed(m), a = awake(m);
    const color = gradient(P.ramp, v);
    const now = Date.now();
    const recent = m.typing.presses.map((p) => ({ key: p.key, age: (now - p.at) / 1000 }));

    // Top fan: speed, breathing faster as you type faster (5 s when slow, 0.7 s when flying).
    const period = 5 - 4.3 * v;
    f.fans.top = mix(P.base, scale(color, 1 - (0.15 + 0.45 * v) * breathe(t, period)), a);
    // Middle fan: streak, climbing the palette as it approaches 10 minutes.
    const s = clamp01(m.typing.streak / STREAK_FULL);
    f.fans.middle = m.typing.streak > 0 ? gradient(P.ramp, 0.15 + 0.85 * s) : scale(P.base, 1.4);
    // Bottom fan: how recently you typed.
    f.fans.bottom = mix(P.base, color, a);
    f.logo = f.bar = mix(P.base, scale(color, 0.45), a);

    // CPU cooler: a beat on every keypress. Overlapping presses stack, so fast typing keeps it lit.
    let beat = 0;
    for (const { age } of recent) beat += Math.exp(-age * 8);
    f.cpu = mix(mix(scale(P.base, 1.3), scale(color, 0.5), a), P.flash, clamp01(beat) * 0.95);

    // RAM: a resting level (stick 1 streak, stick 2 speed) with a pulse climbing it for every press.
    const pulses = recent.filter((p) => p.age < RAM_RISE * 1.6);
    f.eachRam((stick, h) => {
      const level = stick === 0 ? s : v;
      const lit = clamp01((level - h) * 12 + 0.5);
      let c = mix(scale(P.base, 0.8), gradient(P.ramp, 0.15 + 0.85 * h), lit * (0.35 + 0.65 * a));
      for (const { age } of pulses) {
        const head = age / RAM_RISE;                          // 0 at the bottom, 1 at the top
        const glow = Math.exp(-(((h - head) / 0.14) ** 2)) * clamp01(1.6 - head);
        c = mix(c, mix(color, P.flash, 0.4), clamp01(glow));
      }
      return c;
    });

    // Keyboard: a slow tide underneath, then a ring from every recent press.
    const rings = recent.map((p) => ({ k: f.getKey(p.key), age: p.age })).filter((p) => p.k && p.age < RIPPLE_LIFE);
    f.eachKey((k) => {
      const tide = 0.55 + 0.45 * Math.sin(k.x * 0.45 + k.y * 0.3 - t * 0.6);
      let c = mix(scale(P.base, 0.7 + 0.6 * tide), scale(color, 0.25), a * 0.6);
      for (const { k: p, age } of rings) {
        const d = Math.hypot(k.x - p!.x, (k.y - p!.y) * 1.1);
        const ring = Math.exp(-(((d - age * RIPPLE_SPEED) / 0.8) ** 2)) * (1 - age / RIPPLE_LIFE) ** 2;
        const hit = k === p ? Math.exp(-age * 5) : 0;
        c = mix(c, color, clamp01(ring * 0.9));
        c = mix(c, P.flash, clamp01(hit));
      }
      return c;
    });
  },
});

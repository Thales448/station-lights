// Machine health at a glance. Color = how loaded (teal → green → amber → red). Pulse speed = how loaded.
import { defineTheme, gradient, HEALTH, breathe, mix, scale, hex, clamp01, GROUPS, pct } from "../src/api";

const BASE = hex("#1a1040");
const tempLevel = (c: number) => clamp01((c - 40) / 50);

/** A fan that is the color of its value and breathes faster as the value climbs. */
function gauge(v: number, t: number) {
  v = clamp01(v);
  const period = 6 - 5.2 * v;          // 6s when idle, 0.8s when pinned
  const depth = 0.15 + 0.55 * v;       // barely moves when idle
  return scale(gradient(HEALTH, v), 1 - depth * breathe(t, period));
}

export default defineTheme({
  name: "vitals",
  description: "CPU, memory and temperature on the fans; per-core load on the F-row",
  explain:
    "Every light is a gauge on one color scale: teal is idle, green is working, amber is busy, red is maxed out. " +
    "The busier a fan is, the faster and deeper it breathes, so a calm machine looks still and a struggling one looks agitated. " +
    "The RAM sticks fill up like a liquid level with the memory you're using.",
  legend: {
    top: "CPU load",
    middle: "Memory used",
    bottom: "CPU temperature (40–90 °C)",
    cpu: "GPU load",
    ram: "Memory used, filling bottom to top",
    keyboard: "F1–F12 = cores, 1–0 = memory gauge, Esc blinks red when something is critical",
  },
  readout: (m) => ({
    top: `CPU ${pct(m.cpu)}`,
    middle: `RAM ${pct(m.mem)}`,
    bottom: `${Math.round(m.cpuTemp)} °C`,
    cpu: m.gpu >= 0 ? `GPU ${pct(m.gpu)}` : `load ${m.load1.toFixed(2)}`,
    ram: `${pct(m.mem)} used`,
    keyboard: `${m.cores.filter((c) => c > 0.5).length} of ${m.cores.length} cores busy`,
  }),
  render(f, { t, m }) {
    f.fans.top = gauge(m.cpu, t);
    f.fans.middle = gauge(m.mem, t);
    f.fans.bottom = gauge(tempLevel(m.cpuTemp), t);
    f.cpu = gauge(m.gpu >= 0 ? m.gpu : m.load1, t);
    f.logo = f.bar = scale(gradient(HEALTH, Math.max(m.cpu, m.mem)), 0.35);

    // RAM: a liquid level with a soft, slowly rippling surface.
    f.eachRam((s, h) => {
      const level = m.mem + 0.02 * Math.sin(t * 2 + s * 1.7);
      const fill = clamp01((level - h) * 12 + 0.5);
      return mix(scale(BASE, 0.6), gradient(HEALTH, h), fill);
    });

    f.fill(BASE);
    // 24 threads onto 12 F-keys: each key shows the busier of its pair.
    const perKey = Math.max(1, Math.ceil(m.cores.length / 12));
    GROUPS.fRow.forEach((k, i) => {
      const v = Math.max(...m.cores.slice(i * perKey, i * perKey + perKey), 0);
      f.key(k, mix(BASE, gradient(HEALTH, v), 0.25 + 0.75 * v));
    });
    GROUPS.numberRow.forEach((k, i) => f.key(k, mix(BASE, gradient(HEALTH, m.mem), clamp01(m.mem * 10 - i))));
    const critical = m.cpuTemp > 85 || m.mem > 0.9 || m.swap > 0.5;
    f.key("Escape", critical ? scale(hex("#ff0030"), breathe(t, 0.6)) : BASE);
  },
});

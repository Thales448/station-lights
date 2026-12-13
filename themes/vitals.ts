// Machine health at a glance. Color = how loaded (teal → green → amber → red). Pulse speed = how loaded.
import { defineTheme, gradient, HEALTH, breathe, mix, scale, hex, clamp01, GROUPS } from "../src/api";

const BASE = hex("#1a1040");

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
  legend: {
    top: "CPU load",
    middle: "Memory used",
    bottom: "CPU temperature (40–90 °C)",
    cpu: "GPU load",
    keyboard: "F1–F12 = cores, 1–0 = memory gauge, Esc blinks red when something is critical",
  },
  render(f, { t, m }) {
    f.fans.top = gauge(m.cpu, t);
    f.fans.middle = gauge(m.mem, t);
    f.fans.bottom = gauge((m.cpuTemp - 40) / 50, t);
    f.cpu = gauge(m.gpu >= 0 ? m.gpu : m.load1, t);
    f.logo = f.bar = scale(gradient(HEALTH, Math.max(m.cpu, m.mem)), 0.35);

    f.fill(BASE);
    // 24 threads onto 12 F-keys: each key shows the busier of its pair.
    const perKey = Math.max(1, Math.ceil(m.cores.length / 12));
    GROUPS.fRow.forEach((k, i) => {
      const v = Math.max(...m.cores.slice(i * perKey, i * perKey + perKey), 0);
      f.key(k, mix(BASE, gradient(HEALTH, v), 0.25 + 0.75 * v));
    });
    // Memory as a 10-key fill gauge with a soft leading edge.
    GROUPS.numberRow.forEach((k, i) => {
      const fill = clamp01(m.mem * 10 - i);
      f.key(k, mix(BASE, gradient(HEALTH, m.mem), fill));
    });
    const critical = m.cpuTemp > 85 || m.mem > 0.9 || m.swap > 0.5;
    f.key("Escape", critical ? scale(hex("#ff0030"), breathe(t, 0.6)) : BASE);
  },
});

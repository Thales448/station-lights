// Slow ocean light that still keeps watch: it only changes when something actually needs you.
import { defineTheme, hex, mix, scale, breathe, KB_WIDTH, pct } from "../src/api";

const DEEP = hex("#031a3a");
const TIDE = hex("#0a6c8f");
const FOAM = hex("#58c7c0");
const ALERT = hex("#ffb000");

export default defineTheme({
  name: "calm",
  description: "Slow 10-second breathing in ocean tones; amber only if the machine needs attention",
  explain:
    "Everything breathes together on a slow 10-second cycle: in for five, out for five. Breathe with the CPU cooler if you like. " +
    "The fans stay ocean blue unless something needs you, and then only that fan turns amber, so a change of color always means something.",
  legend: {
    top: "Calm (amber when memory > 90%)",
    middle: "Calm (amber when CPU temp > 85 °C)",
    bottom: "Calm (amber when the CPU is pinned)",
    cpu: "Breathes on a 10 s cycle: breathe with it",
    ram: "Waves rolling up the sticks",
    keyboard: "A slow tide drifting across the keys",
  },
  readout: (m) => ({
    top: m.mem > 0.9 ? `RAM ${pct(m.mem)}` : "ok",
    middle: m.cpuTemp > 85 ? `${Math.round(m.cpuTemp)} °C` : "ok",
    bottom: m.cpu > 0.9 ? `CPU ${pct(m.cpu)}` : "ok",
  }),
  render(f, { t, m }) {
    const b = (offset: number) => mix(DEEP, TIDE, breathe(t + offset, 10));
    f.fans.top = m.mem > 0.9 ? scale(ALERT, 0.6) : b(0);
    f.fans.middle = m.cpuTemp > 85 ? scale(ALERT, 0.6) : b(1.2);
    f.fans.bottom = m.cpu > 0.9 ? scale(ALERT, 0.6) : b(2.4);
    f.cpu = mix(DEEP, FOAM, breathe(t, 10));
    f.logo = f.bar = scale(TIDE, 0.4);
    f.eachRam((s, h) => mix(DEEP, FOAM, 0.5 * (0.5 + 0.5 * Math.sin(h * 5 - t * 0.6 + s))));
    f.eachKey((k) => {
      const w = 0.5 + 0.5 * Math.sin((k.x / KB_WIDTH) * Math.PI * 2 - t * 0.25 + Math.sin(k.y * 0.7 + t * 0.1));
      return mix(DEEP, TIDE, w * 0.8 + 0.2 * breathe(t, 10));
    });
  },
});

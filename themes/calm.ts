// Slow ocean light that still keeps watch: it only changes when something actually needs you.
import { defineTheme, hex, mix, scale, breathe, KB_WIDTH } from "../src/api";

const DEEP = hex("#031a3a");
const TIDE = hex("#0a6c8f");
const FOAM = hex("#58c7c0");
const ALERT = hex("#ffb000");

export default defineTheme({
  name: "calm",
  description: "Slow 10-second breathing in ocean tones; amber only if the machine needs attention",
  legend: {
    top: "Calm (turns amber when memory > 90%)",
    middle: "Calm (turns amber when CPU temp > 85 °C)",
    bottom: "Calm (turns amber when CPU is pinned for a while)",
    cpu: "Breathes on a 10 s cycle: breathe with it",
    keyboard: "A slow tide drifting across the keys",
  },
  render(f, { t, m }) {
    const b = (offset: number) => mix(DEEP, TIDE, breathe(t + offset, 10));
    f.fans.top = m.mem > 0.9 ? scale(ALERT, 0.6) : b(0);
    f.fans.middle = m.cpuTemp > 85 ? scale(ALERT, 0.6) : b(1.2);
    f.fans.bottom = m.cpu > 0.9 ? scale(ALERT, 0.6) : b(2.4);
    f.cpu = mix(DEEP, FOAM, breathe(t, 10));
    f.logo = f.bar = scale(TIDE, 0.4);
    f.eachKey((k) => {
      const w = 0.5 + 0.5 * Math.sin((k.x / KB_WIDTH) * Math.PI * 2 - t * 0.25 + Math.sin(k.y * 0.7 + t * 0.1));
      return mix(DEEP, TIDE, w * 0.8 + 0.2 * breathe(t, 10));
    });
  },
});

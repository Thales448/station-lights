// git push: a shockwave leaves the Enter key, the fans launch bottom → top and a streak shoots up the RAM.
import { defineAnimation, hex, mix, clamp01 } from "../src/api";

const RING = hex("#7df9ff");
const CORE = hex("#ffffff");

export default defineAnimation({
  name: "push",
  description: "Shockwave from Enter, fans launch bottom to top",
  when: "Every git push in ~/Projects",
  duration: 1.8,
  render(f, { p }) {
    const origin = f.getKey("Enter")!;
    const radius = p * 22;
    f.eachKey((k, cur) => {
      const d = Math.hypot((k.x - origin.x) * 0.8, k.y - origin.y);
      const ring = Math.exp(-((d - radius) ** 2) / 1.6) * (1 - p);
      const wake = d < radius ? 0.25 * (1 - p) : 0;
      return mix(cur, mix(RING, CORE, ring), clamp01(ring + wake));
    });
    const fan = (start: number) => {
      const x = clamp01((p - start) / 0.25);
      return x > 0 && x < 1 ? Math.sin(x * Math.PI) : 0;
    };
    f.fans.bottom = mix(f.fans.bottom, CORE, fan(0));
    f.fans.middle = mix(f.fans.middle, CORE, fan(0.15));
    f.fans.top = mix(f.fans.top, CORE, fan(0.3));
    f.cpu = mix(f.cpu, RING, fan(0.45));
    f.logo = mix(f.logo, RING, fan(0.5));
    // RAM: a bright head with a fading tail, racing up both sticks.
    const head = p * 1.6;
    f.eachRam((_, h, cur) => {
      const d = head - h;
      return mix(cur, CORE, d >= 0 && d < 0.5 ? (1 - d / 0.5) * (1 - p * 0.5) : 0);
    });
  },
});

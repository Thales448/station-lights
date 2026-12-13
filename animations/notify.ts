// Something wants a look: an amber ripple from Escape.
import { defineAnimation, hex, mix } from "../src/api";

const C = hex("#ffb000");

export default defineAnimation({
  name: "notify",
  description: "Amber ripple out of Escape",
  when: "Anything that wants a look: station fire notify",
  duration: 1.2,
  render(f, { p }) {
    const o = f.getKey("Escape")!;
    const r = p * 20;
    f.eachKey((k, cur) => mix(cur, C, Math.exp(-((Math.hypot(k.x - o.x, k.y - o.y) - r) ** 2) / 2) * (1 - p)));
    f.logo = mix(f.logo, C, Math.sin(p * Math.PI));
  },
});

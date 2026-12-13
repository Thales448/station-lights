// A build, test or push failed: two red flashes that collapse inward toward the center of the keyboard.
import { defineAnimation, hex, mix, KB_WIDTH, KB_HEIGHT } from "../src/api";

const C = hex("#ff0030");

export default defineAnimation({
  name: "fail",
  description: "Two red flashes collapsing to the center",
  when: "station run <cmd> fails",
  duration: 1.4,
  render(f, { p }) {
    const flash = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : Math.sin(((p - 0.5) / 0.5) * Math.PI) * 0.7;
    const r = (1 - p) * 12;
    f.eachKey((k, cur) => {
      const d = Math.hypot(k.x - KB_WIDTH / 2, (k.y - KB_HEIGHT / 2) * 1.5);
      return mix(cur, C, flash * (d <= r ? 1 : 0.2));
    });
    f.fans.top = mix(f.fans.top, C, flash);
    f.fans.middle = mix(f.fans.middle, C, flash);
    f.fans.bottom = mix(f.fans.bottom, C, flash);
    f.eachRam((_, __, cur) => mix(cur, C, flash));
  },
});

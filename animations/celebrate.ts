// A big one (merged PR, release, a winning backtest): a rainbow vortex spinning out of the space bar.
import { defineAnimation, hsv, mix, KB_WIDTH } from "../src/api";

export default defineAnimation({
  name: "celebrate",
  description: "Rainbow vortex over everything",
  when: "Merged PR, release, winning backtest",
  duration: 3.5,
  render(f, { t, p }) {
    const a = Math.min(1, p * 6, (1 - p) * 4);
    const cx = KB_WIDTH / 2, cy = 5.5;
    f.eachKey((k, cur) => {
      const ang = Math.atan2(k.y - cy, k.x - cx) * (180 / Math.PI);
      const d = Math.hypot(k.x - cx, k.y - cy);
      return mix(cur, hsv(ang + d * 25 - t * 360), a);
    });
    f.fans.bottom = mix(f.fans.bottom, hsv(t * 360), a);
    f.fans.middle = mix(f.fans.middle, hsv(t * 360 + 120), a);
    f.fans.top = mix(f.fans.top, hsv(t * 360 + 240), a);
    f.cpu = mix(f.cpu, hsv(t * 720), a);
    f.eachRam((s, h, cur) => mix(cur, hsv(h * 300 - t * 540 + s * 60), a));
  },
});

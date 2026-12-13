// git commit: a green scan line sweeps left to right, like a save being written.
import { defineAnimation, hex, mix, KB_WIDTH } from "../src/api";

const C = hex("#00ff9c");

export default defineAnimation({
  name: "commit",
  description: "Green scan line sweeps across the keyboard",
  when: "Every git commit in ~/Projects",
  duration: 1.0,
  render(f, { p }) {
    const x = -2 + p * (KB_WIDTH + 4);
    f.eachKey((k, cur) => mix(cur, C, Math.exp(-((k.x - x + k.y * 0.4) ** 2) / 0.8)));
    f.bar = mix(f.bar, C, Math.sin(p * Math.PI));
  },
});

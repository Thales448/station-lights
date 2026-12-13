// Data moving through the machine. Brighter + faster pulse = more bytes per second (log scale, 1 KB/s to 100 MB/s).
import { defineTheme, hex, scale, mix, breathe, clamp01 } from "../src/api";

const DOWN = hex("#00e5ff");
const UP = hex("#ff2bd6");
const DISK = hex("#ffb000");
const BG = hex("#05060a");

const level = (bytesPerSec: number) => clamp01(Math.log10(Math.max(1, bytesPerSec) / 1e3) / 5); // 1KB→0, 100MB→1

function pulse(c: typeof DOWN, v: number, t: number) {
  if (v < 0.02) return scale(c, 0.06);
  return scale(c, 0.15 + 0.85 * v * (0.6 + 0.4 * breathe(t, 2.2 - 1.9 * v)));
}

// Wave phase is integrated so a change in speed never makes the pattern jump.
let phaseDown = 0, phaseUp = 0;

export default defineTheme({
  name: "flow",
  description: "Network and disk throughput: download, upload and disk I/O",
  legend: {
    top: "Download",
    middle: "Upload",
    bottom: "Disk read + write",
    cpu: "Total traffic",
    keyboard: "Cyan waves run right with download, magenta waves run left with upload",
  },
  render(f, { t, dt, m }) {
    const d = level(m.netRx), u = level(m.netTx), io = level(m.diskRead + m.diskWrite);
    f.fans.top = pulse(DOWN, d, t);
    f.fans.middle = pulse(UP, u, t);
    f.fans.bottom = pulse(DISK, io, t);
    f.cpu = scale(mix(DOWN, UP, u / Math.max(0.01, d + u)), 0.1 + 0.9 * Math.max(d, u));
    f.logo = f.bar = scale(DOWN, 0.15);

    phaseDown += dt * (0.5 + 14 * d);
    phaseUp += dt * (0.5 + 14 * u);
    f.eachKey((k) => {
      const wd = 0.5 + 0.5 * Math.sin((k.x - phaseDown) * 0.9);
      const wu = 0.5 + 0.5 * Math.sin((k.x + phaseUp) * 0.9 + k.y);
      let c = mix(BG, DOWN, wd ** 6 * (0.08 + 0.92 * d));
      c = mix(c, UP, wu ** 6 * (0.08 + 0.92 * u));
      return c;
    });
    // Space bar glows with disk activity.
    f.key("Space", mix(BG, DISK, 0.05 + 0.95 * io));
  },
});

// Data moving through the machine. Brighter + faster pulse = more bytes per second (log scale, 1 KB/s to 100 MB/s).
import { defineTheme, hex, scale, mix, breathe, clamp01, rate } from "../src/api";

const DOWN = hex("#00e5ff");
const UP = hex("#ff2bd6");
const DISK = hex("#ffb000");
const BG = hex("#05060a");

const level = (bytesPerSec: number) => clamp01(Math.log10(Math.max(1, bytesPerSec) / 1e3) / 5); // 1KB→0, 100MB→1

function pulse(c: typeof DOWN, v: number, t: number) {
  if (v < 0.02) return scale(c, 0.06);
  return scale(c, 0.15 + 0.85 * v * (0.6 + 0.4 * breathe(t, 2.2 - 1.9 * v)));
}

// Phases are integrated so a change in speed never makes the pattern jump.
let phaseDown = 0, phaseUp = 0, phaseRead = 0, phaseWrite = 0;

export default defineTheme({
  name: "flow",
  description: "Network and disk throughput: download, upload and disk I/O",
  explain:
    "Each color is one kind of traffic: cyan is download, magenta is upload, gold is the disk. " +
    "Brightness and pulse speed rise with bytes per second on a log scale, so 1 KB/s is a faint glow and 100 MB/s is full blaze. " +
    "On the RAM sticks, gold sparks fall when the disk reads and rise when it writes.",
  legend: {
    top: "Download",
    middle: "Upload",
    bottom: "Disk read + write",
    cpu: "Total traffic, tinted by which way it flows",
    ram: "Disk: sparks fall on reads, rise on writes",
    keyboard: "Cyan waves run right with download, magenta waves run left with upload, Space glows with disk",
  },
  readout: (m) => ({
    top: `↓ ${rate(m.netRx)}`,
    middle: `↑ ${rate(m.netTx)}`,
    bottom: rate(m.diskRead + m.diskWrite),
    cpu: rate(m.netRx + m.netTx),
    ram: `R ${rate(m.diskRead)} · W ${rate(m.diskWrite)}`,
  }),
  render(f, { t, dt, m }) {
    const d = level(m.netRx), u = level(m.netTx), io = level(m.diskRead + m.diskWrite);
    f.fans.top = pulse(DOWN, d, t);
    f.fans.middle = pulse(UP, u, t);
    f.fans.bottom = pulse(DISK, io, t);
    f.cpu = scale(mix(DOWN, UP, u / Math.max(0.01, d + u)), 0.1 + 0.9 * Math.max(d, u));
    f.logo = f.bar = scale(DOWN, 0.15);

    phaseDown += dt * (0.5 + 14 * d);
    phaseUp += dt * (0.5 + 14 * u);
    phaseRead += dt * (0.3 + 4 * level(m.diskRead));
    phaseWrite += dt * (0.3 + 4 * level(m.diskWrite));
    f.eachRam((s, h) => {
      const fall = (0.5 + 0.5 * Math.sin((h + phaseRead) * 9 + s * 2)) ** 8 * level(m.diskRead);
      const rise = (0.5 + 0.5 * Math.sin((h - phaseWrite) * 9 + s * 2)) ** 8 * level(m.diskWrite);
      return mix(scale(DISK, 0.05), DISK, clamp01(fall + rise));
    });
    f.eachKey((k) => {
      const wd = 0.5 + 0.5 * Math.sin((k.x - phaseDown) * 0.9);
      const wu = 0.5 + 0.5 * Math.sin((k.x + phaseUp) * 0.9 + k.y);
      return mix(mix(BG, DOWN, wd ** 6 * (0.08 + 0.92 * d)), UP, wu ** 6 * (0.08 + 0.92 * u));
    });
    f.key("Space", mix(BG, DISK, 0.05 + 0.95 * io));
  },
});

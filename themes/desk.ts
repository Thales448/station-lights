// desk: the trading desk. Where the market day is, and how hard the machine is working on your backtests.
import { defineTheme, hex, mix, scale, breathe, gradient, HEALTH, GROUPS, clamp01, pct } from "../src/api";

const PHASE = { closed: hex("#1b1446"), pre: hex("#ffa000"), open: hex("#00e676"), after: hex("#8e44ff") };
const NAMES = { closed: "Closed", pre: "Pre-market", open: "Open", after: "After-hours" };
const WARN = hex("#ff5a00");
const BASE = hex("#0d0b24");

const tempLevel = (c: number) => clamp01((c - 40) / 50);

/** Color of the value on the health scale, breathing faster and deeper as it climbs. */
function gauge(v: number, t: number) {
  v = clamp01(v);
  return scale(gradient(HEALTH, v), 1 - (0.15 + 0.55 * v) * breathe(t, 6 - 5.2 * v));
}

export default defineTheme({
  name: "desk",
  description: "Trading desk: market phase and closing countdown, plus backtest load on CPU, cores and memory",
  explain:
    "The top fan is the market clock: amber pre-market, green open, violet after-hours, dim indigo closed, and it pulses orange in the last 30 minutes before the close. " +
    "The other fans, the cooler and the RAM show how hard the machine is working on a teal → green → amber → red scale, breathing faster as load climbs. " +
    "On the keyboard the F-row fills through the current market phase, and the letter block is a heatmap of your CPU cores, left to right, so you can see whether a backtest is spread across every core or stuck on one.",
  legend: {
    top: "Market phase: amber pre · green open · violet after · indigo closed; pulses orange in the last 30 min before close",
    middle: "CPU load (is a backtest running?)",
    bottom: "CPU temperature (40–90 °C)",
    cpu: "GPU load",
    logo: "Market phase, dim",
    ram: "Memory used, filling bottom to top",
    keyboard: "F1–F12 = progress through the market phase; letter block = per-core load, left to right; Esc blinks red when something is critical",
  },
  readout: (m) => ({
    top: m.market.phase === "open"
      ? `Open, ${Math.round(m.market.minutesLeft)} min to close`
      : NAMES[m.market.phase],
    middle: `CPU ${pct(m.cpu)}`,
    bottom: `${Math.round(m.cpuTemp)} °C`,
    cpu: m.gpu >= 0 ? `GPU ${pct(m.gpu)}` : `load ${m.load1.toFixed(2)}`,
    logo: NAMES[m.market.phase],
    ram: `${pct(m.mem)} used`,
    keyboard: `${m.market.phase === "closed" ? "market closed" : `${pct(m.market.progress)} through ${NAMES[m.market.phase].toLowerCase()}`} · ${m.cores.filter((c) => c > 0.5).length} of ${m.cores.length} cores busy`,
  }),
  render(f, { t, m }) {
    const { phase, progress, minutesLeft } = m.market;
    const pc = PHASE[phase];
    const closing = phase === "open" && minutesLeft <= 30;

    // Case: market clock on top, machine load below.
    f.fans.top = closing
      ? scale(WARN, 0.25 + 0.75 * breathe(t, minutesLeft <= 10 ? 0.6 : 2))
      : phase === "closed" ? scale(pc, 1.6) : scale(pc, 0.5 + 0.5 * breathe(t, 8));
    f.fans.middle = gauge(m.cpu, t);
    f.fans.bottom = gauge(tempLevel(m.cpuTemp), t);
    f.cpu = gauge(m.gpu >= 0 ? m.gpu : m.load1, t);
    f.logo = f.bar = scale(closing ? WARN : pc, 0.3);

    // RAM: memory as a liquid level.
    f.eachRam((s, h) => {
      const level = m.mem + 0.02 * Math.sin(t * 2 + s * 1.7);
      return mix(scale(BASE, 0.6), gradient(HEALTH, h), clamp01((level - h) * 12 + 0.5));
    });

    f.fill(BASE);

    // Letter block (number row down to Space, main section only): core heatmap by column.
    const n = Math.max(1, m.cores.length);
    f.eachKey((k, cur) => {
      if (k.y < 1 || k.x > 15) return cur;
      const v = m.cores[Math.min(n - 1, Math.floor((k.x / 15) * n))] ?? 0;
      return mix(BASE, gradient(HEALTH, v), 0.1 + 0.6 * v);
    });

    // F-row: progress bar through the current market phase.
    const bar = closing ? WARN : pc;
    GROUPS.fRow.forEach((k, i) => f.key(k, phase === "closed" ? pc : mix(scale(pc, 0.12), bar, clamp01(progress * 12 - i))));

    const critical = m.cpuTemp > 85 || m.mem > 0.9 || m.swap > 0.5;
    f.key("Escape", critical ? scale(hex("#ff0030"), breathe(t, 0.6)) : BASE);
  },
});

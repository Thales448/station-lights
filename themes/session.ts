// The US equities trading day (New York time). Exchange holidays are not modelled.
import { defineTheme, hex, mix, scale, breathe, GROUPS, clamp01, pct } from "../src/api";

const PHASE = { closed: hex("#1b1446"), pre: hex("#ffa000"), open: hex("#00e676"), after: hex("#8e44ff") };
const NAMES = { closed: "Closed", pre: "Pre-market", open: "Open", after: "After-hours" };
const WARN = hex("#ff5a00");

export default defineTheme({
  name: "session",
  description: "Market clock: pre-market, regular session and after-hours with a closing countdown",
  explain:
    "The bottom fan says where the trading day is: amber pre-market, green while the market is open, violet after-hours, dim indigo when closed. " +
    "The middle fan and the F-row brighten as the phase runs on, like a progress bar. " +
    "In the last 30 minutes before the 4:00 PM close the top fan pulses orange, and faster in the final 10.",
  legend: {
    bottom: "Phase: amber pre · green open · violet after · indigo closed",
    middle: "Progress through the phase (brightens as it goes)",
    top: "Last 30 min before the close: pulses orange, faster in the last 10",
    cpu: "Phase color, breathing",
    ram: "Minutes left in the phase drain from the top; a slow indigo breathe while closed",
    keyboard: "F1–F12 = progress bar through the current phase",
  },
  readout: (m) => ({
    bottom: NAMES[m.market.phase],
    middle: m.market.phase === "closed" ? "—" : pct(m.market.progress),
    top: m.market.phase === "open" ? `${Math.round(m.market.minutesLeft)} min to close` : "—",
    ram: m.market.phase === "closed" ? "—" : `${Math.round(m.market.minutesLeft)} min left`,
    keyboard: m.market.phase === "closed" ? "—" : pct(m.market.progress),
  }),
  render(f, { t, m }) {
    const { phase, progress, minutesLeft } = m.market;
    const pc = PHASE[phase];
    f.fans.bottom = pc;
    f.fans.middle = scale(pc, 0.15 + 0.85 * progress);
    const closing = phase === "open" && minutesLeft <= 30;
    f.fans.top = closing ? scale(WARN, 0.2 + 0.8 * breathe(t, minutesLeft <= 10 ? 0.6 : 2)) : scale(pc, 0.12);
    f.cpu = scale(pc, 0.3 + 0.7 * breathe(t, phase === "closed" ? 10 : 4));
    f.logo = f.bar = scale(pc, 0.3);

    // RAM: what's left of the phase, draining from the top like an hourglass.
    // Closed has no phase to drain, so the sticks breathe slowly in indigo instead of going dark.
    if (phase === "closed") {
      f.eachRam((_, h) => scale(hex("#4a3ccf"),0.25 + 0.6 * breathe(t + h * 1.5, 10)));
    } else {
      const left = 1 - progress;
      f.eachRam((_, h) => mix(scale(pc, 0.06), closing ? WARN : pc, clamp01((left - h) * 12 + 0.5)));
    }

    f.fill(scale(pc, 0.08));
    GROUPS.fRow.forEach((k, i) => f.key(k, mix(scale(pc, 0.08), closing ? WARN : pc, clamp01(progress * 12 - i))));
  },
});

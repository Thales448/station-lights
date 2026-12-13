// The US equities trading day (New York time). Exchange holidays are not modelled.
import { defineTheme, hex, mix, scale, breathe, GROUPS, clamp01 } from "../src/api";

const PHASE = { closed: hex("#1b1446"), pre: hex("#ffa000"), open: hex("#00e676"), after: hex("#8e44ff") };
const WARN = hex("#ff5a00");

export default defineTheme({
  name: "session",
  description: "Market clock: pre-market, regular session and after-hours with a closing countdown",
  legend: {
    bottom: "Phase: amber pre · green open · violet after · indigo closed",
    middle: "Progress through the phase (brightens as it goes)",
    top: "Last 30 min before the close: pulses orange, faster in the last 10",
    cpu: "Phase color, breathing",
    keyboard: "F1–F12 = progress bar through the current phase",
  },
  render(f, { t, m }) {
    const { phase, progress, minutesLeft } = m.market;
    const pc = PHASE[phase];
    f.fans.bottom = pc;
    f.fans.middle = scale(pc, 0.15 + 0.85 * progress);
    const closing = phase === "open" && minutesLeft <= 30;
    const speed = minutesLeft <= 10 ? 0.6 : 2;
    f.fans.top = closing ? scale(WARN, 0.2 + 0.8 * breathe(t, speed)) : scale(pc, 0.12);
    f.cpu = scale(pc, 0.3 + 0.7 * breathe(t, phase === "closed" ? 10 : 4));
    f.logo = f.bar = scale(pc, 0.3);

    f.fill(scale(pc, 0.08));
    GROUPS.fRow.forEach((k, i) => f.key(k, mix(scale(pc, 0.08), closing ? WARN : pc, clamp01(progress * 12 - i))));
  },
});

// Work rhythm: commits per hour across ~/Projects. The fans fill from the bottom as the hour gets productive.
// Idle is calm blue, never a nag.
import { defineTheme, hex, mix, scale, breathe, gradient, GROUPS, clamp01 } from "../src/api";

const IDLE = hex("#0b2a6b");
const RAMP = [hex("#00c2ff"), hex("#00ff9c"), hex("#c6ff00"), hex("#ffd400")];
const STEPS = { bottom: 1, middle: 3, top: 6 }; // commits in the last hour to light each fan

function fan(commits: number, need: number, t: number, phase: number) {
  const lit = clamp01(commits / need);
  const c = gradient(RAMP, clamp01(commits / 10));
  return mix(scale(IDLE, 0.5 + 0.2 * breathe(t + phase, 8)), c, lit);
}

export default defineTheme({
  name: "momentum",
  description: "Commits per hour fill the fans bottom to top; today's commits count on the number row",
  legend: {
    bottom: "≥1 commit in the last hour",
    middle: "≥3 commits in the last hour",
    top: "≥6 commits in the last hour (gets warmer up to 10)",
    cpu: "Pulses once per push this hour",
    keyboard: "1–0 = commits today (each lap of ten shifts color)",
  },
  render(f, { t, m }) {
    const c = m.commitsHour;
    f.fans.bottom = fan(c, STEPS.bottom, t, 0);
    f.fans.middle = fan(c, STEPS.middle, t, 1);
    f.fans.top = fan(c, STEPS.top, t, 2);

    // Cooler: n quick pulses then a rest, n = pushes this hour.
    const n = Math.min(m.pushesHour, 8);
    const cycle = t % (n * 0.5 + 2);
    const pulsing = n > 0 && cycle < n * 0.5;
    f.cpu = pulsing ? scale(hex("#ffffff"), breathe(cycle, 0.5)) : scale(IDLE, 0.6);
    f.logo = f.bar = scale(gradient(RAMP, clamp01(c / 10)), c ? 0.5 : 0.15);

    f.fill(scale(IDLE, 0.45));
    const today = m.commitsToday;
    const lap = Math.floor(today / 10);
    GROUPS.numberRow.forEach((k, i) => {
      const done = i < today % 10 || (today > 0 && today % 10 === 0);
      const color = gradient(RAMP, clamp01(lap / 3));
      const prev = lap > 0 ? gradient(RAMP, clamp01((lap - 1) / 3)) : scale(IDLE, 0.45);
      f.key(k, done ? color : prev);
    });
  },
});

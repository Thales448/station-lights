// Work rhythm: commits per hour across ~/Projects. The fans fill from the bottom as the hour gets productive.
// Idle is calm blue, never a nag.
import { defineTheme, hex, mix, scale, breathe, gradient, GROUPS, clamp01 } from "../src/api";

const IDLE = hex("#0b2a6b");
const RAMP = [hex("#00c2ff"), hex("#00ff9c"), hex("#c6ff00"), hex("#ffd400")];
const STEPS = { bottom: 1, middle: 3, top: 6 }; // commits in the last hour to light each fan
const DAY_GOAL = 12; // commits that fill the RAM sticks for the day

function fan(commits: number, need: number, t: number, phase: number) {
  const lit = clamp01(commits / need);
  return mix(scale(IDLE, 0.5 + 0.2 * breathe(t + phase, 8)), gradient(RAMP, clamp01(commits / 10)), lit);
}

export default defineTheme({
  name: "momentum",
  description: "Commits per hour fill the fans bottom to top; today's commits count on the number row",
  explain:
    "The front of the case is a level meter for the last hour of work: one commit lights the bottom fan, three the middle, six the top, and the color warms from cyan to gold as you go. " +
    "Nothing turns red and nothing nags: an idle hour is just calm blue. " +
    "The RAM sticks fill with today's commits, and the CPU cooler blinks once for every push this hour.",
  legend: {
    bottom: "≥1 commit in the last hour",
    middle: "≥3 commits in the last hour",
    top: "≥6 commits in the last hour (warmer up to 10)",
    cpu: "Blinks once per push this hour",
    ram: `Today's commits, ${DAY_GOAL} fills both sticks`,
    keyboard: "1–0 = commits today (each lap of ten shifts color)",
  },
  readout: (m) => ({
    bottom: `${Math.min(m.commitsHour, STEPS.bottom)}/${STEPS.bottom}`,
    middle: `${Math.min(m.commitsHour, STEPS.middle)}/${STEPS.middle}`,
    top: `${m.commitsHour} this hour`,
    cpu: `${m.pushesHour} pushes`,
    ram: `${m.commitsToday} today`,
    keyboard: `${m.commitsToday} commits today`,
  }),
  render(f, { t, m }) {
    const c = m.commitsHour;
    f.fans.bottom = fan(c, STEPS.bottom, t, 0);
    f.fans.middle = fan(c, STEPS.middle, t, 1);
    f.fans.top = fan(c, STEPS.top, t, 2);

    const n = Math.min(m.pushesHour, 8);
    const cycle = t % (n * 0.5 + 2);
    f.cpu = n > 0 && cycle < n * 0.5 ? scale(hex("#ffffff"), breathe(cycle, 0.5)) : scale(IDLE, 0.6);
    f.logo = f.bar = scale(gradient(RAMP, clamp01(c / 10)), c ? 0.5 : 0.15);

    // RAM: stick 0 fills bottom to top, then stick 1. 24 LEDs over DAY_GOAL commits.
    const lit = clamp01(m.commitsToday / DAY_GOAL) * 24;
    f.eachRam((s, h) => (s * 12 + Math.round(h * 11) < lit ? gradient(RAMP, (s + h) / 2) : scale(IDLE, 0.35)));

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

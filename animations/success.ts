// A build or test run passed: one soft green breath over everything.
import { defineAnimation, hex, mix } from "../src/api";

const C = hex("#2bff88");

export default defineAnimation({
  name: "success",
  description: "One green breath over keyboard and case",
  when: "station run <cmd> exits 0 (tests, builds)",
  duration: 0.9,
  render(f, { p }) {
    const a = Math.sin(p * Math.PI) * 0.85;
    f.eachKey((_, cur) => mix(cur, C, a));
    f.cpu = mix(f.cpu, C, a); f.logo = mix(f.logo, C, a); f.bar = mix(f.bar, C, a);
  },
});

// Cinema: the room takes on the film. The station reads the monitor ~12 times a second and spreads the picture
// into the room the way each light sits around the screen:
//   front fans  three ambient lamps for the room: top, middle and bottom thirds of the picture.
//               A sunny day gives yellows, whites and bright blues; a night scene drops them low.
//   keyboard    sits right below the screen, so it continues it: the bottom edge of the picture flows
//               down the rows, and movement near the bottom sparks the keys it passes over.
//   inside      RAM, CPU cooler, logo and light bar sit to the right of the screen, pointing at it:
//               they mirror the right edge of the picture, RAM as two vertical columns of it.
//
// Behaviors (Fn+F1 / F2 / F3):
//   1 extension  the keyboard continues the picture downward, with motion flowing row to row
//   2 window     the keyboard shows the bottom of the picture itself, one key per pixel
//   3 glow       calm: the keyboard is a soft wash of the bottom colors, for dialogue scenes
//
// Letterbox bars are found and skipped, so a 2.39:1 film reads its picture, not the black bars.
import { defineTheme, hsv, mix, KB_WIDTH, BLACK, type RGB, type Screen } from "../src/api";

// ---------- color grading for LEDs ----------
/** RGB 0..255 to h (deg), s, v (0..1). */
function toHsv([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return [h, mx ? d / mx : 0, mx];
}
/**
 * Screens show color through brightness; LEDs throw it on a wall, where pale colors wash to white.
 * Push saturation up (greys stay grey), keep darks dark and lift mid-tones.
 */
function grade(c: RGB, satBoost = 1.45, gain = 1.25, gamma = 0.9): RGB {
  const [h, s, v] = toHsv(c);
  const s2 = Math.min(1, s < 0.08 ? s : s * satBoost + 0.05);
  const v2 = v < 0.035 ? 0 : Math.min(1, Math.pow(v, gamma) * gain);
  return hsv(h, s2, v2);
}
/** A region's color at a brightness picked separately: hue from the vivid pixels, level from how lit the region is. */
function ambient(c: RGB, level: number): RGB {
  const [h, s] = toHsv(c);
  return hsv(h, Math.min(1, s < 0.1 ? s : s * 1.35 + 0.06), level);
}

// ---------- smoothing ----------
const ease = (cur: RGB, to: RGB, k: number, dt: number): RGB => mix(cur, to, 1 - Math.exp(-k * dt));

// ---------- picture box (letterbox / pillarbox detection) ----------
interface Box { x0: number; y0: number; x1: number; y1: number }
function pictureBox(s: Screen): Box {
  const lumRow = (y: number) => {
    let l = 0;
    for (let x = 0; x < s.w; x++) { const i = (y * s.w + x) * 3; l = Math.max(l, s.px[i], s.px[i + 1], s.px[i + 2]); }
    return l;
  };
  const lumCol = (x: number, y0: number, y1: number) => {
    let l = 0;
    for (let y = y0; y < y1; y++) { const i = (y * s.w + x) * 3; l = Math.max(l, s.px[i], s.px[i + 1], s.px[i + 2]); }
    return l;
  };
  const BAR = 14; // brightest pixel in a row below this = letterbox
  let top = 0, bot = s.h;
  while (top < s.h * 0.3 && lumRow(top) < BAR) top++;
  while (bot > s.h * 0.7 && lumRow(bot - 1) < BAR) bot--;
  let left = 0, right = s.w;
  while (left < s.w * 0.3 && lumCol(left, top, bot) < BAR) left++;
  while (right > s.w * 0.7 && lumCol(right - 1, top, bot) < BAR) right--;
  // An all-black frame (fade to black) is not a letterbox: keep the whole screen.
  if (bot - top < s.h * 0.3 || right - left < s.w * 0.3) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  return { x0: left / s.w, y0: top / s.h, x1: right / s.w, y1: bot / s.h };
}
/** Region inside the picture box, in 0..1 picture coordinates. */
const inBox = (b: Box, x0: number, y0: number, x1: number, y1: number): [number, number, number, number] => [
  b.x0 + (b.x1 - b.x0) * x0, b.y0 + (b.y1 - b.y0) * y0, b.x0 + (b.x1 - b.x0) * x1, b.y0 + (b.y1 - b.y0) * y1,
];

// ---------- state ----------
const BINS = 37;                 // half-key columns across the keyboard
const ROW_DELAY = 2;             // render frames (~66 ms) for the picture to travel one key row down
const HISTORY = ROW_DELAY * 6 + 2;
let lastT = Infinity;
let lastFrame = -1;
let box: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };
let fans: RGB[] = [BLACK, BLACK, BLACK];
let cpu: RGB = BLACK, logo: RGB = BLACK;
let ram: RGB[][] = [[], []];
let strip: RGB[] = Array(BINS).fill(BLACK);      // bottom edge of the picture, smoothed
let prevRaw: RGB[] = Array(BINS).fill(BLACK);
let motion: number[] = Array(BINS).fill(0);
let history: { c: RGB[]; m: number[] }[] = [];
let keys = new Map<number, RGB>();
let cut = 0;                     // 1 right after a scene cut, decaying: everything catches up fast
let prevMean: RGB = BLACK;

function reset() {
  lastFrame = -1; fans = [BLACK, BLACK, BLACK]; cpu = logo = BLACK; ram = [[], []];
  strip = Array(BINS).fill(BLACK); prevRaw = Array(BINS).fill(BLACK); motion = Array(BINS).fill(0);
  history = []; keys = new Map(); cut = 0; prevMean = BLACK;
}

const hx = (c: RGB) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

export default defineTheme({
  name: "cinema",
  description: "The room takes on the film: fans light the room, the keyboard continues the screen, the inside mirrors its right edge.",
  explain:
    "The station reads the screen about 12 times a second. The three front fans are room lamps: top, middle and bottom of the picture, so a sunny day fills the room with yellows, whites and blues and a night scene goes dark. " +
    "The keyboard sits under the screen and continues it: the bottom edge of the picture flows down the rows, and movement sparks the keys below it. " +
    "RAM, the cooler, logo and light bar sit to the right of the screen, so they carry the right edge of the picture. Letterbox bars are skipped.",
  behaviors: ["Extension: the picture flows down the keys", "Window: the keys show the bottom of the picture", "Glow: a calm wash for quiet scenes"],
  defaultBehavior: 1,
  screen: true,
  strip: { enabled: false },
  legend: {
    top: "Top of the picture (sky, ceiling): room light",
    middle: "Middle of the picture: room light",
    bottom: "Bottom of the picture: room light",
    cpu: "Right edge of the picture, middle",
    logo: "Right edge of the picture",
    keyboard: "Continues the screen: the bottom edge flows down the rows, motion sparks keys",
    ram: "Right edge of the picture, top to bottom",
  },
  render(f, { t, dt, screen, behavior }) {
    if (t < lastT) reset();
    lastT = t;
    dt = Math.min(0.1, Math.max(0.001, dt));

    if (!screen) {
      // Waiting for the first frame: a dim warm glow, like house lights before the film.
      const g = 0.08 + 0.04 * Math.sin(t * 1.3);
      f.fillCase(hsv(32, 0.8, g));
      f.fill(hsv(32, 0.8, g * 0.6));
      return;
    }

    // ---- once per captured frame: picture box, scene cuts, motion along the bottom edge
    const fresh = screen.frame !== lastFrame;
    if (fresh) {
      lastFrame = screen.frame;
      box = pictureBox(screen);
      const mean = screen.mean(...inBox(box, 0, 0, 1, 1));
      const jump = Math.abs(mean[0] - prevMean[0]) + Math.abs(mean[1] - prevMean[1]) + Math.abs(mean[2] - prevMean[2]);
      if (jump > 60) cut = 1;
      prevMean = mean;
      for (let i = 0; i < BINS; i++) {
        const raw = screen.mean(...inBox(box, i / BINS, 0.8, (i + 1) / BINS, 1));
        const d = (Math.abs(raw[0] - prevRaw[i][0]) + Math.abs(raw[1] - prevRaw[i][1]) + Math.abs(raw[2] - prevRaw[i][2])) / 255;
        motion[i] = Math.max(motion[i] * 0.6, Math.min(1, d * 2.2));
        prevRaw[i] = raw;
      }
    }
    cut = Math.max(0, cut - dt * 1.5);
    const fast = 1 + cut * 6; // a cut snaps everything to the new scene

    // ---- front fans: room lamps from the top, middle and bottom thirds
    const thirds: [number, number][] = [[0, 0.36], [0.32, 0.68], [0.64, 1]];
    const fanTo = thirds.map(([a, b]) => {
      const { c, v } = screen.vivid(...inBox(box, 0, a, 1, b));
      const level = v < 0.02 ? 0 : Math.min(1, Math.pow(v * 2.3, 0.8));
      return ambient(c, level);
    });
    fans = fans.map((c, i) => ease(c, fanTo[i], 4 * fast, dt));
    f.fans.top = fans[0]; f.fans.middle = fans[1]; f.fans.bottom = fans[2];

    // ---- inside: the right edge of the picture
    const cpuTo = (() => { const { c, v } = screen.vivid(...inBox(box, 0.8, 0.3, 1, 0.75)); return ambient(c, Math.min(1, Math.pow(v * 2.4, 0.8))); })();
    const logoTo = (() => { const { c, v } = screen.vivid(...inBox(box, 0.75, 0, 1, 1)); return ambient(c, Math.min(1, Math.pow(v * 2.2, 0.8))); })();
    cpu = ease(cpu, cpuTo, 6 * fast, dt);
    logo = ease(logo, logoTo, 4 * fast, dt);
    f.cpu = cpu; f.logo = logo; f.bar = logo;
    const RAM_COLS: [number, number][] = [[0.84, 0.92], [0.92, 1]];
    f.eachRam((s, h) => {
      const [a, b] = RAM_COLS[s % 2];
      const y = 1 - h; // LED 0 is the bottom of the stick, the bottom of the picture
      const to = grade(screen.mean(...inBox(box, a, Math.max(0, y - 0.09), b, Math.min(1, y + 0.09))));
      const row = ram[s % 2];
      const i = Math.round(h * 11);
      row[i] = ease(row[i] ?? BLACK, to, 9 * fast, dt);
      return row[i];
    });

    // ---- keyboard: the bottom edge of the picture, continued
    const stripTo = prevRaw.map((c) => grade(c));
    strip = strip.map((c, i) => ease(c, stripTo[i], 14 * fast, dt));
    history.unshift({ c: strip.slice(), m: motion.slice() });
    if (history.length > HISTORY) history.length = HISTORY;
    const mode = behavior ?? 1;
    const binOf = (x: number) => Math.max(0, Math.min(BINS - 1, Math.floor((x / KB_WIDTH) * BINS)));

    f.eachKey((k) => {
      const row = Math.max(0, Math.min(5, Math.floor(k.y - 0.5)));
      const bin = binOf(k.x);
      const span = Math.max(1, Math.round((k.w / KB_WIDTH) * BINS)); // wide keys (Space, Shift) average what they cover
      let to: RGB;
      if (mode === 2) {
        // Window: the bottom 40% of the picture, one key per pixel. Row 0 is the higher line, row 5 the bottom edge.
        const v0 = 0.6 + row * (0.4 / 6);
        const u0 = Math.max(0, (k.x - k.w / 2) / KB_WIDTH), u1 = Math.min(1, (k.x + k.w / 2) / KB_WIDTH);
        to = grade(screen.mean(...inBox(box, u0, v0, u1, v0 + 0.4 / 6)));
      } else if (mode === 3) {
        // Glow: a soft wash, wide blur, no motion.
        let acc: RGB = [0, 0, 0];
        let n = 0;
        for (let d = -4; d <= 4; d++) { const c = strip[Math.max(0, Math.min(BINS - 1, bin + d))]; acc = [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]]; n++; }
        to = [acc[0] / n * 0.75, acc[1] / n * 0.75, acc[2] / n * 0.75];
      } else {
        // Extension: each row down shows the edge a moment later, a little softer, as if light pours off the screen.
        const h = history[Math.min(history.length - 1, row * ROW_DELAY)];
        const blur = Math.floor(row / 2) + Math.floor((span - 1) / 2);
        let acc: RGB = [0, 0, 0], mo = 0, n = 0;
        for (let d = -blur; d <= blur; d++) {
          const j = Math.max(0, Math.min(BINS - 1, bin + d));
          const c = h.c[j];
          acc = [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]]; mo = Math.max(mo, h.m[j]); n++;
        }
        const fall = Math.pow(0.9, row);
        const spark = 1 + mo * 1.4;   // action near the bottom of the screen sparks the keys below it
        to = [acc[0] / n * fall * spark, acc[1] / n * fall * spark, acc[2] / n * fall * spark];
        to = to.map((v) => Math.min(255, v)) as RGB;
      }
      const cur = keys.get(k.index) ?? BLACK;
      const next = mode === 3 ? ease(cur, to, 3 * fast, dt) : ease(cur, to, 18, dt);
      keys.set(k.index, next);
      return next;
    });
  },
  readout() {
    return { top: hx(fans[0]), middle: hx(fans[1]), bottom: hx(fans[2]), cpu: hx(cpu), logo: hx(logo) };
  },
});

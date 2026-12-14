// The keyboard follows the music. Neon only: cyan, blue, violet, magenta, green.
// Yellow and white are left out so nothing washes out: every color is full saturation,
// so even a full hit is a color, never a white.
//
// Three behaviors, switched with Fn+F1 / Fn+F2 / Fn+F3:
//   1 mirror  the bar strip on the keys: the song is born in the middle and travels outward in rows
//   2 wave    the original: bass on the left, highs on the right, a drifting wave
//   3 club    chaos: keys re-roll in rapid succession, kicks fire strobes and bursts
import { defineTheme, hsv, scale, KB_WIDTH, KB_HEIGHT, BLACK, type Audio, type RGB } from "../src/api";

const HUES = [168, 196, 228, 262, 292, 322, 148];
const QUIET: Audio = { bands: [], loudness: 0, silent: true };

function hueAt(t: number) {
  const x = (((t % 1) + 1) % 1) * (HUES.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const a = HUES[i];
  const b = HUES[Math.min(HUES.length - 1, i + 1)];
  return a + (b - a) * f;
}

function sample(bands: number[], t: number) {
  if (bands.length < 2) return bands[0] ?? 0;
  const x = (((t % 1) + 1) % 1) * (bands.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  return bands[i] * (1 - f) + bands[Math.min(bands.length - 1, i + 1)] * f;
}

/** Mean of a slice of the bands, by fraction of the spectrum. */
function group(bands: number[], a: number, b: number) {
  if (!bands.length) return 0;
  const i0 = Math.floor(a * bands.length), i1 = Math.max(i0 + 1, Math.floor(b * bands.length));
  let s = 0;
  for (let i = i0; i < i1; i++) s += bands[i] ?? 0;
  return s / (i1 - i0);
}

/** Saturated neon at value v (0..1). */
const neon = (t: number, v: number): RGB => hsv(hueAt(t), 1, Math.max(0, Math.min(1, v)));

/** Pushes contrast: small levels drop to black, loud ones reach full. */
const punch = (v: number, gamma = 1.8) => (v < 0.06 ? 0 : Math.pow(Math.min(1, v), gamma));

const CX = KB_WIDTH / 2;
const CY = 3.1;            // the keyboard's vertical middle, in key units
const PER_UNIT = 3;        // history frames per key unit of distance from the middle
const DEPTH = Math.ceil(CX * PER_UNIT) + 2;

// Behavior 1 keeps a short history: index 0 is the newest column, born at the middle.
interface Col { lv: [number, number, number]; hue: number; kick: number }
const history: Col[] = [];

// Behavior 3 keeps each key's current flash.
const club = new Map<number, { c: RGB; until: number }>();
let lastBeats = -1;
let strobeUntil = 0;
let strobeHue = 0;
let burst: { x: number; y: number; r: number; hue: number; until: number } | null = null;

export default defineTheme({
  name: "music",
  description: "Keyboard and fans follow the music in neon. Fn+F1 mirror, Fn+F2 wave, Fn+F3 club.",
  explain:
    "Fn+F1 mirrors the bar: the song is born in the middle of the keyboard and travels outward in rows, bass in the middle rows and highs on the top and bottom. " +
    "Fn+F2 is the drifting wave, bass on the left and highs on the right. Fn+F3 is a club: keys flicker in rapid succession and every kick fires a strobe. " +
    "The front fans are bass, mids and highs, black when the part is quiet and full color on a hit. No white, no yellow.",
  behaviors: ["Mirror: the bar's rows, outward from the middle", "Wave: bass left, highs right", "Club: chaos and strobes"],
  defaultBehavior: 2,
  // The top-bar strip while this theme is on. Save to restyle the bar live (within 2 s).
  // Every field and its range is documented on StripSettings in src/api.ts.
  strip: {
    bars: 4,            // bass in the middle, treble at the top
    gap: 1,             // px between bars
    cell: 2,            // pixel size along the bars
    centerFade: 0.3,    // dark center: the first 30% of each half fades up from black
    attack: 28,         // rise speed
    release: 7,         // fall speed
    capHold: 0.35,      // seconds a cap hangs at its peak
    capGravity: 1.6,    // how hard a cap falls after that
    capWidth: 3,        // cells
    kickPush: 0.25,     // how far a kick shoves the bass bars out
    hueSpread: 0.6,     // color travelled from center to edges
    pitchLean: 0.55,    // how much the song's pitch shifts the colors
    lightness: 0.42,    // bars (0.5 = purest color, never above or it goes white)
    capLightness: 0.5,  // caps
    glassMiddle: 0.5,   // dimming over the clock and weather
    glassRight: 0.45,   // dimming over the status icons
  },
  legend: {
    top: "Bass, flashes on every kick",
    middle: "Mids",
    bottom: "Highs",
    cpu: "Strobes on the kick",
    keyboard: "Fn+F1 mirror · Fn+F2 wave · Fn+F3 club. No white or yellow.",
    ram: "Bass climbing up the sticks",
  },
  render(f, { t, audio, behavior }) {
    const heard = audio ?? QUIET;
    const bands = heard.bands;
    const bass = heard.bass ?? group(bands, 0, 0.125);
    const mids = heard.mids ?? group(bands, 0.125, 0.5);
    const highs = heard.highs ?? group(bands, 0.5, 1);
    const beat = heard.beat ?? 0;
    const beats = heard.beats ?? 0;
    const pitch = heard.pitch ?? 0.4;
    const kick = beats !== lastBeats && lastBeats >= 0;
    lastBeats = beats;
    const drift = t * 0.07;
    const mode = behavior ?? 2;

    // ---- fans: drastic. Black when a part is quiet, full color on a hit, and the hue jumps on each kick.
    const idle = heard.silent ? 0.06 + 0.06 * Math.sin(t * 1.2) : 0;
    const step = beats * 0.17;
    f.fans.top = neon(0.05 + step, Math.max(idle, punch(bass), beat));
    f.fans.middle = neon(0.4 + step + pitch * 0.3, Math.max(idle, punch(mids, 1.6)));
    f.fans.bottom = neon(0.75 + step, Math.max(idle, punch(highs, 1.4)));
    f.cpu = beat > 0.5 ? neon(0.55 + step, 1) : neon(0.25 + drift, punch(heard.loudness) * 0.4);
    f.logo = f.bar = neon(0.5 + step, Math.max(idle, beat * 0.8));
    // Bass climbs the stick. Unlit LEDs keep a faint glow so the stick never reads as dead,
    // and in silence the whole stick breathes slowly with the fans.
    f.eachRam((s, h) =>
      heard.silent ? neon(h * 0.6 + drift + s * 0.1, 0.18 + 0.12 * Math.sin(t * 1.2 - h * 2))
      : h <= bass ? neon(h * 0.6 + drift + s * 0.1, 0.5 + 0.5 * beat)
      : neon(h * 0.6 + drift + s * 0.1, 0.12));

    if (mode === 1) {
      // ---- mirror: push the newest column at the middle; kicks push it out faster.
      const col: Col = {
        lv: [punch(bass, 1.4), punch(mids, 1.5), punch(highs, 1.3)],
        hue: 0.1 + pitch * 0.7 + drift,
        kick: beat,
      };
      const pushes = 1 + (beat > 0.6 ? 2 : 0);
      for (let i = 0; i < pushes; i++) history.unshift(col);
      history.length = Math.min(history.length, DEPTH);
      f.eachKey((k) => {
        const age = Math.floor(Math.abs(k.x - CX) * PER_UNIT);
        const c = history[age];
        if (!c) return BLACK;
        // Middle rows carry the bass, the outer rows the highs.
        const d = Math.abs(k.y - CY) / (KB_HEIGHT / 2);
        const g = d < 0.38 ? 0 : d < 0.75 ? 1 : 2;
        const fade = 1 - 0.35 * (age / DEPTH);
        return neon(c.hue + g * 0.18, (c.lv[g] + c.kick * 0.25) * fade);
      });
      return;
    }

    if (mode === 3) {
      // ---- club: keys re-roll fast, kicks strobe the whole board and drop a burst somewhere.
      const now = t;
      if (kick) {
        strobeUntil = now + 0.07;
        strobeHue = (strobeHue + 0.37) % 1;
        burst = { x: Math.random() * KB_WIDTH, y: Math.random() * KB_HEIGHT, r: 2 + 5 * bass, hue: Math.random(), until: now + 0.25 };
      }
      if (now < strobeUntil) {
        const c = neon(strobeHue, 1);
        f.eachKey(() => c);
        return;
      }
      const reroll = 0.06 + 0.45 * highs + 0.2 * mids;
      f.eachKey((k) => {
        let s = club.get(k.index);
        if (!s || now > s.until || Math.random() < reroll * 0.5) {
          const lit = Math.random() < 0.25 + 0.6 * heard.loudness;
          s = { c: lit ? neon(Math.random(), 0.35 + 0.65 * Math.random() * (0.4 + 0.6 * mids)) : BLACK, until: now + 0.05 + Math.random() * 0.25 };
          club.set(k.index, s);
        }
        if (burst && now < burst.until) {
          const dist = Math.hypot(k.x - burst.x, (k.y - burst.y) * 1.3);
          if (dist < burst.r) return neon(burst.hue + dist * 0.05, 1 - (now - (burst.until - 0.25)) * 2);
        }
        return heard.silent ? scale(s.c, 0.15) : s.c;
      });
      return;
    }

    // ---- wave (the original), with deeper blacks between notes.
    f.eachKey((k) => {
      const x = k.x / KB_WIDTH;
      const level = sample(bands, x * 0.85 + drift);
      const travel = 0.6 + 0.4 * Math.sin(x * 6 - t * 1.6);
      return neon(x + drift, 0.08 + 0.92 * Math.max(0.25, punch(level, 1.3)) * travel + beat * 0.15);
    });
  },
});

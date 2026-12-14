// The surface every theme and animation is written against. Browser-safe: the visual guide runs this same code.
import type { RGB } from "./color";
import type { Key } from "./keyboard";
import type { Metrics } from "./metrics";
import type { Palette } from "./palettes";
import type { Screen } from "./screen";
import { BLACK } from "./color";

/** LEDs per RAM stick (Kingston FURY Beast DDR5 RGB has 12). Real device counts are resampled to this. */
export const RAM_LEDS = 12;

/** One frame of light for the whole station. Themes paint it; animations paint over it. */
export class Frame {
  fans = { top: BLACK as RGB, middle: BLACK as RGB, bottom: BLACK as RGB };
  cpu: RGB = BLACK;
  logo: RGB = BLACK;
  bar: RGB = BLACK;
  /** RAM sticks, each a column of LEDs listed bottom to top. Reaches hardware once OpenRGB can see the sticks. */
  ram: RGB[][] = [Array(RAM_LEDS).fill(BLACK), Array(RAM_LEDS).fill(BLACK)];
  keys: RGB[];
  constructor(public layout: Key[], keyCount: number) { this.keys = Array(keyCount).fill(BLACK); }

  private byName = new Map<string, Key>();
  private index() { if (!this.byName.size) this.layout.forEach((k) => this.byName.set(k.name, k)); }
  /** Set one key by its name ("Enter", "F5", "Space", "W"...). */
  key(name: string, c: RGB) {
    this.index();
    const k = this.byName.get(name);
    if (k) this.keys[k.index] = c;
  }
  getKey(name: string): Key | undefined { this.index(); return this.byName.get(name); }
  /** Paint every key from a function of its geometry (x 0..18, y 0..6 in key units). */
  eachKey(fn: (k: Key, current: RGB) => RGB) { for (const k of this.layout) this.keys[k.index] = fn(k, this.keys[k.index]); }
  fill(c: RGB) { this.keys.fill(c); }
  /** Fans, cooler, logo and light bar at once. */
  fillCase(c: RGB) { this.fans = { top: c, middle: c, bottom: c }; this.cpu = c; this.logo = c; this.bar = c; }
  /** Paint every RAM LED from its stick (0 or 1) and height (0 bottom .. 1 top). */
  eachRam(fn: (stick: number, h: number, current: RGB) => RGB) {
    this.ram = this.ram.map((leds, s) => leds.map((c, i) => fn(s, i / (leds.length - 1), c)));
  }
}

/** What the music is doing right now. Absent in the visual guide, which has no capture. */
export interface Audio {
  /** 0..1, low frequencies first. Mono: the louder of the two channels. */
  bands: number[];
  /** Loudest band, 0..1. */
  loudness: number;
  silent: boolean;
  /** Low, middle and high groups, each 0..1 and normalised to the song's own recent peak. */
  bass?: number;
  mids?: number;
  highs?: number;
  /** 1 on a kick, decaying toward 0 within ~150 ms. */
  beat?: number;
  /** Counts kicks, so a reader that polls can tell a new one arrived. */
  beats?: number;
  /** Spectral centroid: 0 = bass-heavy, 1 = treble-heavy. */
  pitch?: number;
}

export interface Ctx {
  /** seconds since this theme (or animation) started */
  t: number;
  /** seconds since the last frame */
  dt: number;
  m: Metrics;
  /** The color palette the user picked (bar menu, guide, `station palette`). Mood themes should color from it. */
  palette: Palette;
  /** Live music levels. Missing when nothing is capturing audio. */
  audio?: Audio;
  /** Which of the theme's three behaviors is on (Fn+F1 / F2 / F3). Absent means the theme's default. */
  behavior?: 1 | 2 | 3;
  /** What the monitor shows, as a small color grid. Only present for themes with `screen: true`. */
  screen?: Screen;
}

/**
 * How the top-bar strip (shell/Strip.qml, the plugin's service) draws the music while this theme is on.
 * The daemon serves the active theme's values at /strip; the strip re-reads them every 2 s, so
 * saving the theme restyles the bar live. Every field is optional and falls back to STRIP_DEFAULTS.
 */
export interface StripSettings {
  /** Show the strip at all while this theme is on. Off leaves the bar exactly as Omarchy draws it. */
  enabled?: boolean;
  /** Number of bars, 2..8. Bass sits in the middle slot, higher parts alternate outward. */
  bars?: number;
  /** Dark line between bars, screen px. */
  gap?: number;
  /** Pixel size along the bars, screen px (bigger = chunkier pixels). */
  cell?: number;
  /** Share of each half (0..1) that fades from black at the center up to full color. */
  centerFade?: number;
  /** How fast a bar rises toward a louder level, and sinks back when it quiets (per second). */
  attack?: number;
  release?: number;
  /** Seconds a cap hangs at its peak before falling, how hard it then falls, and its width in cells. */
  capHold?: number;
  capGravity?: number;
  capWidth?: number;
  /** How far a kick shoves the two lowest bars out (0..1 of the half width). */
  kickPush?: number;
  /** Hue travelled from the center to the edges (0..1 of the neon palette), and how much pitch moves it. */
  hueSpread?: number;
  pitchLean?: number;
  /** HSL lightness of the bars and the caps. 0.5 is the purest color; above it heads to white. */
  lightness?: number;
  capLightness?: number;
  /** Darkness of the glass over the clock (middle) and the status icons (right), 0..1. */
  glassMiddle?: number;
  glassRight?: number;
}

export const STRIP_DEFAULTS: Required<StripSettings> = {
  enabled: true, bars: 4, gap: 1, cell: 2, centerFade: 0.3, attack: 28, release: 7,
  capHold: 0.35, capGravity: 1.6, capWidth: 3, kickPush: 0.25,
  hueSpread: 0.6, pitchLean: 0.55, lightness: 0.42, capLightness: 0.5,
  glassMiddle: 0.5, glassRight: 0.45,
};

/** What each light means. Shown in the top-bar tooltip and the visual guide. */
export interface Legend {
  top?: string; middle?: string; bottom?: string; cpu?: string; keyboard?: string; logo?: string; ram?: string;
}

/** Live values next to each light, e.g. { top: "CPU 42%" }. */
export type Readout = Partial<Record<keyof Legend, string>>;

export interface Theme {
  name: string;
  description: string;
  legend: Legend;
  /** Two or three plain sentences: how to read this theme at a glance. Shown in the visual guide. */
  explain?: string;
  /** Current value behind each light, shown beside it in the guide. */
  readout?(m: Metrics): Readout;
  /** Names for behaviors 1..3, switched with Fn+F1 / F2 / F3. Themes without this ignore ctx.behavior. */
  behaviors?: [string, string, string];
  /** How the top-bar strip draws while this theme is on. */
  strip?: StripSettings;
  /** Behavior used until the user picks one. Defaults to 1. */
  defaultBehavior?: 1 | 2 | 3;
  /** Capture the monitor while this theme is on (ctx.screen). Costs a little CPU, so only themes that use it. */
  screen?: boolean;
  /** Called every frame (~30fps). The frame starts black each time. */
  render(f: Frame, ctx: Ctx): void;
}

export interface Animation {
  name: string;
  description: string;
  /** What should trigger it, in a few words ("every git push"). Shown in the guide. */
  when?: string;
  /** seconds */
  duration: number;
  /** Paints over the theme's frame. p is progress 0..1. */
  render(f: Frame, ctx: Ctx & { p: number }): void;
}

export const defineTheme = (t: Theme) => t;
export const defineAnimation = (a: Animation) => a;

/** Formatting helpers for readouts. */
export const pct = (v: number) => `${Math.round(v * 100)}%`;
export function rate(bytesPerSec: number) {
  const u = ["B/s", "KB/s", "MB/s", "GB/s"];
  let i = 0;
  while (bytesPerSec >= 1000 && i < u.length - 1) { bytesPerSec /= 1000; i++; }
  return `${bytesPerSec < 10 && i ? bytesPerSec.toFixed(1) : Math.round(bytesPerSec)} ${u[i]}`;
}

export * from "./color";
export { GROUPS, KB_WIDTH, KB_HEIGHT } from "./keyboard";
export type { Key } from "./keyboard";
export type { Screen } from "./screen";
export type { Metrics, Typing } from "./metrics";
export { PALETTES, DEFAULT_PALETTE, paletteByName, type Palette } from "./palettes";
